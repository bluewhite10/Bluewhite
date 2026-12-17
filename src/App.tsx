import React, { useState, useEffect, useCallback } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Volume2,
  VolumeX,
  Contrast,
  Type,
  LogIn,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import {
  COURSE_PLANS,
  INITIAL_TALENT_POOL,
} from './data/curriculum';
import {
  auth,
  checkIsB2BPartnerOrAdmin,
  createJobMatchInFirestore,
  deleteStudentDataFromFirestore,
  issueCertificateInFirestore,
  listAssessmentsFromFirestore,
  listJobMatchesForStudent,
  listTalentPoolFromFirestore,
  listTodayAlertLogsFromFirestore,
  loadStudentFromFirestore,
  logOutFirebase,
  recordIdempotentAlertInFirestore,
  registerB2BPartnerInFirestore,
  saveAssessmentToFirestore,
  saveStudentToFirestore,
  signInWithGoogle,
  verifyCertificateInFirestore,
} from './lib/firebase';
import { speakWithNeuralVoice, stopSpeaking } from './lib/audio';
import { EnrollmentScene } from './components/EnrollmentScene';
import { ClassroomScene } from './components/ClassroomScene';
import { RoutineScene } from './components/RoutineScene';
import { CertificationAndJobsScene } from './components/CertificationAndJobsScene';
import type {
  AlertType,
  AssessmentRecord,
  FontScale,
  IndustryPartner,
  JobMatchAlert,
  PublicCertificate,
  SceneKey,
  StudentProfile,
  TalentCandidate,
} from './types';

const STORAGE_KEY_PROFILE = 'bluewhite_school_profile_v1';
const STORAGE_KEY_ASSESSMENTS = 'bluewhite_school_assessments_v1';
const STORAGE_KEY_CERTS = 'bluewhite_school_certs_v1';
const STORAGE_KEY_JOBS = 'bluewhite_school_jobs_v1';

const DEFAULT_PROFILE: StudentProfile = {
  uid: 'guest-student',
  fullName: 'António José Mabjaia',
  birthDate: '1965-05-14',
  age: 61,
  phone: '+258 84 412 8900',
  email: '',
  consentAccepted: false,
  lat: -25.9692,
  lng: 32.5732,
  bairro: 'Polana Cimento',
  distrito: 'KaMpfumo',
  provincia: 'Maputo Cidade',
  docType: 'BI',
  docNumber: '110104829104B',
  ocrVerified: false,
  ocrNotes: '',
  hasSchoolCert: false,
  planId: 'tecnico',
  planName: 'Técnico Médio em Industrialização',
  monthlyFeeLabel: '2.250 MT/mês',
  paymentMethod: 'mpesa',
  paymentStatus: 'PENDENTE',
  paymentPaidUpToDate: false,
  attendanceRate: 72,
  examAverage: 74,
  completedLessonsCount: 1,
};

function readInitialProfile(): StudentProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROFILE);
    if (!raw) return DEFAULT_PROFILE;
    return { ...DEFAULT_PROFILE, ...(JSON.parse(raw) as Partial<StudentProfile>) };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export default function App() {
  const [scene, setScene] = useState<SceneKey>('inscricao');
  const [profile, setProfile] = useState<StudentProfile>(readInitialProfile);
  const [fontScale, setFontScale] = useState<FontScale>(() =>
    readInitialProfile().age >= 60 ? 'senior' : 'comfort',
  );
  const [manualFontChosen, setManualFontChosen] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [audioGuideEnabled, setAudioGuideEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [isB2BPartner, setIsB2BPartner] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [sentAlertTypesToday, setSentAlertTypesToday] = useState<AlertType[]>([]);

  const [assessments, setAssessments] = useState<AssessmentRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_ASSESSMENTS);
      return raw ? (JSON.parse(raw) as AssessmentRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [talentPool, setTalentPool] = useState<TalentCandidate[]>(INITIAL_TALENT_POOL);
  const [jobMatches, setJobMatches] = useState<JobMatchAlert[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_JOBS);
      return raw ? (JSON.parse(raw) as JobMatchAlert[]) : [];
    } catch {
      return [];
    }
  });
  const [verifiedLookup, setVerifiedLookup] = useState<PublicCertificate | null>(null);

  // Listen for Google Maps Demo Key quota exceeded event
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Apply age-adapted font scale on documentElement
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('bw-scale-comfort', 'bw-scale-senior');
    if (fontScale === 'comfort') html.classList.add('bw-scale-comfort');
    if (fontScale === 'senior') html.classList.add('bw-scale-senior');
  }, [fontScale]);

  // Auto-adjust scale when birthDate/age updates unless manually overridden
  useEffect(() => {
    if (manualFontChosen) return;
    if (profile.age >= 60) setFontScale('senior');
    else if (profile.age >= 45) setFontScale('comfort');
    else setFontScale('standard');
  }, [profile.age, manualFontChosen]);

  // Save draft to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(profile));
    } catch {
      // ignore storage quota errors
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ASSESSMENTS, JSON.stringify(assessments));
    } catch {
      // ignore
    }
  }, [assessments]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_JOBS, JSON.stringify(jobMatches));
    } catch {
      // ignore
    }
  }, [jobMatches]);

  // Check QR verification URL parameter (?verify=CODE)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyCode = params.get('verify');
    if (verifyCode) {
      setScene('certificado');
      void verifyCertificateInFirestore(verifyCode).then((res) => {
        if (res) setVerifiedLookup(res);
      });
    }
  }, []);

  // Firebase Auth listener & Firestore data sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);

      if (fbUser) {
        try {
          const remoteStudent = await loadStudentFromFirestore(fbUser.uid);
          if (remoteStudent) {
            setProfile(remoteStudent);
          } else {
            const merged: StudentProfile = {
              ...profile,
              uid: fbUser.uid,
              fullName: profile.fullName || fbUser.displayName || 'Estudante BLUEWHITE',
              email: profile.email || fbUser.email || '',
            };
            setProfile(merged);
            const plan = COURSE_PLANS.find((p) => p.id === merged.planId) || COURSE_PLANS[2];
            await saveStudentToFirestore(fbUser, merged, plan.specialty);
          }

          const todayKey = new Date().toISOString().slice(0, 10);
          const b2bRole = await checkIsB2BPartnerOrAdmin(fbUser);
          setIsB2BPartner(b2bRole);

          const [remoteAssessments, remoteTalent, remoteMatches, todayLogs] = await Promise.all([
            listAssessmentsFromFirestore(fbUser.uid),
            listTalentPoolFromFirestore(fbUser.uid, b2bRole),
            listJobMatchesForStudent(fbUser.uid),
            listTodayAlertLogsFromFirestore(fbUser.uid, todayKey),
          ]);

          if (remoteAssessments.length > 0) setAssessments(remoteAssessments);
          if (remoteTalent.length > 0) {
            setTalentPool(() => {
              const ids = new Set(remoteTalent.map((t) => t.uid));
              return [...remoteTalent, ...INITIAL_TALENT_POOL.filter((t) => !ids.has(t.uid))];
            });
          }
          if (remoteMatches.length > 0) setJobMatches(remoteMatches);
          if (todayLogs.length > 0) {
            setSentAlertTypesToday(todayLogs.map((l) => l.alertType));
          }
          setSyncMessage('Conta sincronizada com a nuvem BLUEWHITE.');
        } catch (err) {
          console.error('Erro ao sincronizar dados do aluno:', err);
        }
      } else {
        setIsB2BPartner(false);
        setSentAlertTypesToday([]);
      }
    });

    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSpeak = useCallback(
    (text: string) => {
      void speakWithNeuralVoice(text, {
        slowForSeniors: profile.age >= 60,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
      });
    },
    [profile.age],
  );

  const handleStopSpeak = useCallback(() => {
    stopSpeaking();
    setIsSpeaking(false);
  }, []);

  const persistProfile = useCallback(
    async (updated: StudentProfile) => {
      if (!user) return;
      const plan = COURSE_PLANS.find((p) => p.id === updated.planId) || COURSE_PLANS[2];
      await saveStudentToFirestore(user, updated, plan.specialty);
      setSyncMessage('Registo guardado com segurança.');
    },
    [user],
  );

  const handleAuthAction = async () => {
    setAuthBusy(true);
    try {
      if (user) {
        await logOutFirebase();
        setSyncMessage('Sessão terminada. Os seus dados continuam guardados localmente.');
      } else {
        await signInWithGoogle();
      }
    } catch (err) {
      console.error('Auth error:', err);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCompleteLesson = () => {
    setProfile((prev) => {
      const updated: StudentProfile = {
        ...prev,
        completedLessonsCount: prev.completedLessonsCount + 1,
        attendanceRate: Math.min(100, prev.attendanceRate + 6),
      };
      void persistProfile(updated);
      return updated;
    });
  };

  const handleAssessmentGraded = (
    record: AssessmentRecord,
    newAverage: number,
    attendanceBoost: number,
  ) => {
    setAssessments((prev) => [...prev, record]);
    setProfile((prev) => {
      const updated: StudentProfile = {
        ...prev,
        examAverage: newAverage,
        attendanceRate: Math.min(100, prev.attendanceRate + attendanceBoost),
      };
      void persistProfile(updated);
      if (user) {
        void saveAssessmentToFirestore(user.uid, record);
      }
      return updated;
    });
  };

  const handleDeletePersonalData = async () => {
    if (user) {
      await deleteStudentDataFromFirestore(user.uid);
    }
    try {
      localStorage.removeItem(STORAGE_KEY_PROFILE);
      localStorage.removeItem(STORAGE_KEY_ASSESSMENTS);
      localStorage.removeItem(STORAGE_KEY_CERTS);
      localStorage.removeItem(STORAGE_KEY_JOBS);
    } catch {
      // ignore
    }
    setProfile({
      ...DEFAULT_PROFILE,
      uid: user?.uid || 'guest-student',
      fullName: user?.displayName || DEFAULT_PROFILE.fullName,
      email: user?.email || '',
    });
    setAssessments([]);
    setJobMatches([]);
    setSentAlertTypesToday([]);
    setVerifiedLookup(null);
    setSyncMessage('Os seus dados pessoais foram eliminados com segurança.');
  };

  const handleDispatchAlert = async (
    alertType: AlertType,
    message: string,
  ): Promise<{ dispatched: boolean; alreadySentToday: boolean; notice: string }> => {
    const todayKey = new Date().toISOString().slice(0, 10);
    if (sentAlertTypesToday.includes(alertType)) {
      return {
        dispatched: false,
        alreadySentToday: true,
        notice: 'Alerta já enviado hoje — duplicação bloqueada por idempotência.',
      };
    }

    const res = await fetch('/api/alerts/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentUid: user?.uid || profile.uid,
        alertType,
        dateKey: todayKey,
        message,
      }),
    });
    const data = (await res.json()) as {
      dispatched?: boolean;
      alreadySentToday?: boolean;
      notice?: string;
    };

    setSentAlertTypesToday((prev) =>
      prev.includes(alertType) ? prev : [...prev, alertType],
    );

    if (user && data.dispatched) {
      await recordIdempotentAlertInFirestore(user.uid, alertType, todayKey);
    }

    return {
      dispatched: Boolean(data.dispatched),
      alreadySentToday: Boolean(data.alreadySentToday),
      notice: data.notice || 'Notificação processada.',
    };
  };

  const handleSimulateCompletion = async () => {
    const plan = COURSE_PLANS.find((p) => p.id === profile.planId) || COURSE_PLANS[2];
    const payRes = await fetch('/api/payments/process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        method: profile.paymentMethod,
        phoneOrAccount: profile.phone || '+258 84 412 8900',
        planId: profile.planId,
        amountLabel: plan.priceMtLabel,
      }),
    });
    const payData = await payRes.json();

    const updated: StudentProfile = {
      ...profile,
      paymentStatus: 'ATIVO',
      paymentPaidUpToDate: true,
      transactionRef: payData.transactionRef || profile.transactionRef,
      paymentReceiptSig: payData.paymentReceiptSig || profile.paymentReceiptSig,
      paymentConfirmedAt: payData.confirmedAt || profile.paymentConfirmedAt,
      attendanceRate: Math.max(88, profile.attendanceRate),
      examAverage: Math.max(84, profile.examAverage),
      completedLessonsCount: Math.max(6, profile.completedLessonsCount),
    };
    setProfile(updated);
    await persistProfile(updated);
  };

  const handleIssueCertificate = async (): Promise<{
    certificate: PublicCertificate | null;
    error?: string;
  }> => {
    const plan = COURSE_PLANS.find((p) => p.id === profile.planId) || COURSE_PLANS[2];

    const serverRes = await fetch('/api/certificates/issue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planId: profile.planId,
        attendanceRate: profile.attendanceRate,
        examAverage: profile.examAverage,
        paymentStatus: profile.paymentStatus,
        paymentPaidUpToDate: profile.paymentPaidUpToDate,
        transactionRef: profile.transactionRef,
        paymentReceiptSig: profile.paymentReceiptSig,
        paymentConfirmedAt: profile.paymentConfirmedAt,
      }),
    });

    const serverData = await serverRes.json();
    if (!serverRes.ok) {
      return {
        certificate: null,
        error:
          serverData.error ||
          'Não foi possível validar os critérios de certificação no servidor.',
      };
    }

    const code = profile.certificateCode || serverData.certificateCode;

    const cert: PublicCertificate = {
      certificateCode: code,
      studentUid: user?.uid || profile.uid,
      studentName: profile.fullName || 'Estudante BLUEWHITE',
      docMasked: profile.docNumber ? `***${profile.docNumber.slice(-5)}` : '***9104B',
      courseName: plan.name,
      workloadHours: plan.workloadHours,
      finalScore: profile.examAverage,
      attendanceRate: profile.attendanceRate,
      provincia: profile.provincia,
      distrito: profile.distrito,
      bairro: profile.bairro,
      issuedAt: serverData.issuedAt || new Date().toISOString(),
    };

    try {
      const existingRaw = localStorage.getItem(STORAGE_KEY_CERTS);
      const map: Record<string, PublicCertificate> = existingRaw ? JSON.parse(existingRaw) : {};
      map[code] = cert;
      localStorage.setItem(STORAGE_KEY_CERTS, JSON.stringify(map));
    } catch {
      // ignore
    }

    const updated: StudentProfile = {
      ...profile,
      certificateCode: code,
    };
    setProfile(updated);

    if (user) {
      await issueCertificateInFirestore(cert);
      await persistProfile(updated);
    }

    setVerifiedLookup(cert);
    return { certificate: cert };
  };

  const handleActivateB2BPartner = async (companyName: string) => {
    if (!user) return;
    await registerB2BPartnerInFirestore(user.uid, companyName);
    setIsB2BPartner(true);
    const remoteTalent = await listTalentPoolFromFirestore(user.uid, true);
    if (remoteTalent.length > 0) {
      setTalentPool(() => {
        const ids = new Set(remoteTalent.map((t) => t.uid));
        return [...remoteTalent, ...INITIAL_TALENT_POOL.filter((t) => !ids.has(t.uid))];
      });
    }
    setSyncMessage('Perfil de Recrutador B2B ativado com sucesso.');
  };

  const handleVerifyCertificate = async (code: string): Promise<PublicCertificate | null> => {
    const clean = code.trim();
    if (!clean) return null;

    try {
      const remote = await verifyCertificateInFirestore(clean);
      if (remote) {
        setVerifiedLookup(remote);
        return remote;
      }
    } catch {
      // fallback to local issued cache when unauthenticated
    }

    try {
      const existingRaw = localStorage.getItem(STORAGE_KEY_CERTS);
      const map: Record<string, PublicCertificate> = existingRaw ? JSON.parse(existingRaw) : {};
      const found = map[clean] || null;
      setVerifiedLookup(found);
      return found;
    } catch {
      setVerifiedLookup(null);
      return null;
    }
  };

  const handleDispatchJobMatch = async (
    partner: IndustryPartner,
    candidate: TalentCandidate,
    distanceKm: number,
  ) => {
    const match: JobMatchAlert = {
      id: `match-${Date.now()}`,
      studentUid: candidate.uid,
      companyName: partner.name,
      roleTitle: partner.roleNeeded,
      distanceKm,
      interviewDate: 'Próxima Segunda-feira às 09:00',
      status: 'AGENDADA',
      bairro: partner.bairro,
      createdAt: new Date().toISOString(),
    };

    setJobMatches((prev) => [match, ...prev]);

    if (user) {
      await createJobMatchInFirestore(user.uid, match);
    }
  };

  const navItems: Array<{ key: SceneKey; label: string }> = [
    { key: 'inscricao', label: 'Inscrição' },
    { key: 'sala', label: 'Sala de Aula' },
    { key: 'rotina', label: 'Rotina Diária' },
    { key: 'certificado', label: 'Certificado' },
    { key: 'empregos', label: 'Empregos B2B' },
  ];

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <APIProvider apiKey={mapsApiKey} language="pt" region="MZ">
      <div
        className={`min-h-screen transition-colors ${
          highContrast ? 'bg-slate-950 text-white' : 'bg-[#F8FAFC] text-slate-900'
        }`}
      >
        {/* Google Maps Demo Quota Notice Banner */}
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm no-print">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Strict 3-Zone Top Bar Contract */}
        <header
          className={`border-b no-print ${
            highContrast ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-4 flex items-center justify-between gap-8">
            {/* Zone 1: Single-element Brand Wordmark */}
            <button
              type="button"
              onClick={() => setScene('inscricao')}
              className="text-xl font-display font-bold tracking-tight text-[#0047AB] whitespace-nowrap shrink-0 cursor-pointer"
            >
              BLUEWHITE School
            </button>

            {/* Zone 2: 5 single-line text navigation links */}
            <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold">
              {navItems.map((item) => {
                const active = scene === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setScene(item.key)}
                    className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                      active
                        ? 'border-[#0047AB] text-[#0047AB]'
                        : highContrast
                          ? 'border-transparent text-slate-300 hover:text-white'
                          : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: 1 Primary Action */}
            <div className="flex items-center shrink-0">
              <button
                type="button"
                disabled={!authReady || authBusy}
                onClick={handleAuthAction}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#0047AB] text-white hover:bg-[#003580] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {user ? (
                  <>
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sair ({user.displayName?.split(' ')[0] || 'Conta'})</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Entrar com Google</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Mobile Single-Line Scrollable Nav Row */}
          <div className="lg:hidden border-t border-slate-200/70 px-4 py-2 flex items-center gap-4 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setScene(item.key)}
                className={`py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                  scene === item.key
                    ? 'border-[#0047AB] text-[#0047AB]'
                    : 'border-transparent text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        {/* Accessibility & Workspace Controls Bar (Below Header) */}
        <div
          className={`border-b no-print ${
            highContrast ? 'bg-slate-900/60 border-slate-800' : 'bg-white/80 border-slate-200'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-3 flex flex-wrap items-center justify-between gap-4 text-xs md:text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 font-semibold">
                <Type className="w-4 h-4 text-[#0047AB]" />
                <span>Tamanho das Letras:</span>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-slate-900">
                {(
                  [
                    { id: 'standard', label: 'Padrão' },
                    { id: 'comfort', label: 'Grande' },
                    { id: 'senior', label: 'Sénior Extra' },
                  ] as Array<{ id: FontScale; label: string }>
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setManualFontChosen(true);
                      setFontScale(s.id);
                    }}
                    className={`px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      fontScale === s.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setHighContrast((c) => !c)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  highContrast
                    ? 'bg-white text-slate-950 border-white'
                    : 'border-slate-300 text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Contrast className="w-3.5 h-3.5" />
                Alto Contraste
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !audioGuideEnabled;
                  setAudioGuideEnabled(next);
                  if (!next) handleStopSpeak();
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  audioGuideEnabled
                    ? 'bg-blue-50 text-[#0047AB] border-blue-200'
                    : 'border-slate-300 text-slate-600'
                }`}
              >
                {audioGuideEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                Áudio Guia: {audioGuideEnabled ? 'Ativo' : 'Desligado'}
              </button>
            </div>

            {syncMessage && (
              <div className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{syncMessage}</span>
              </div>
            )}
          </div>
        </div>

        {/* Main Viewport */}
        <main className="max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-10">
          {scene === 'inscricao' && (
            <EnrollmentScene
              profile={profile}
              highContrast={highContrast}
              audioGuideEnabled={audioGuideEnabled}
              isSpeaking={isSpeaking}
              onSpeak={handleSpeak}
              onStopSpeak={handleStopSpeak}
              onUpdateProfile={(updater) => setProfile(updater)}
              onPersistNow={persistProfile}
              onDeletePersonalData={handleDeletePersonalData}
              onGoToClassroom={() => setScene('sala')}
            />
          )}

          {scene === 'sala' && (
            <ClassroomScene
              profile={profile}
              highContrast={highContrast}
              isSpeaking={isSpeaking}
              onSpeak={handleSpeak}
              onStopSpeak={handleStopSpeak}
              onCompleteLesson={handleCompleteLesson}
              onGoToRoutine={() => setScene('rotina')}
            />
          )}

          {scene === 'rotina' && (
            <RoutineScene
              profile={profile}
              highContrast={highContrast}
              assessments={assessments}
              sentAlertTypesToday={sentAlertTypesToday}
              onDispatchAlert={handleDispatchAlert}
              onSpeak={handleSpeak}
              onAssessmentGraded={handleAssessmentGraded}
              onGoToCertificate={() => setScene('certificado')}
            />
          )}

          {(scene === 'certificado' || scene === 'empregos') && (
            <CertificationAndJobsScene
              activeTab={scene}
              profile={profile}
              highContrast={highContrast}
              isSignedIn={Boolean(user)}
              isB2BPartner={isB2BPartner}
              talentPool={talentPool}
              jobMatches={jobMatches}
              verifiedLookup={verifiedLookup}
              onIssueCertificate={handleIssueCertificate}
              onVerifyCertificate={handleVerifyCertificate}
              onSimulateCompletion={handleSimulateCompletion}
              onActivateB2BPartner={handleActivateB2BPartner}
              onDispatchJobMatch={handleDispatchJobMatch}
              onSpeak={handleSpeak}
            />
          )}
        </main>

        {/* Clean Institutional Footer */}
        <footer
          className={`border-t mt-12 no-print ${
            highContrast ? 'bg-slate-900 border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-xs">
            <span>© 2026 BLUEWHITE School · Formação Profissional, Técnica e Superior</span>
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setScene('inscricao')}
                className="hover:underline cursor-pointer"
              >
                Inscrição
              </button>
              <button
                type="button"
                onClick={() => setScene('certificado')}
                className="hover:underline cursor-pointer"
              >
                Validar Certificado
              </button>
              <button
                type="button"
                onClick={() => setScene('empregos')}
                className="hover:underline cursor-pointer"
              >
                Portal de Indústrias B2B
              </button>
            </div>
          </div>
        </footer>
      </div>
    </APIProvider>
  );
}
