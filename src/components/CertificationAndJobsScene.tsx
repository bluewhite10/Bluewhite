import React, { useState, useMemo } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Factory,
  MapPin,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Map as GoogleMap, AdvancedMarker, InfoWindow, Pin } from '@vis.gl/react-google-maps';
import {
  COURSE_PLANS,
  INDUSTRY_PARTNERS,
  haversineDistanceKm,
} from '../data/curriculum';
import type {
  IndustryPartner,
  JobMatchAlert,
  PlanId,
  PublicCertificate,
  StudentProfile,
  TalentCandidate,
} from '../types';

interface CertificationAndJobsSceneProps {
  activeTab: 'certificado' | 'empregos';
  profile: StudentProfile;
  highContrast: boolean;
  isSignedIn: boolean;
  isB2BPartner: boolean;
  talentPool: TalentCandidate[];
  jobMatches: JobMatchAlert[];
  verifiedLookup: PublicCertificate | null;
  onIssueCertificate: () => Promise<{ certificate: PublicCertificate | null; error?: string }>;
  onVerifyCertificate: (code: string) => Promise<PublicCertificate | null>;
  onSimulateCompletion: () => Promise<void>;
  onActivateB2BPartner: (companyName: string) => Promise<void>;
  onDispatchJobMatch: (partner: IndustryPartner, candidate: TalentCandidate, distanceKm: number) => Promise<void>;
  onSpeak: (text: string) => void;
}

export const CertificationAndJobsScene: React.FC<CertificationAndJobsSceneProps> = ({
  activeTab,
  profile,
  highContrast,
  isSignedIn,
  isB2BPartner,
  talentPool,
  jobMatches,
  verifiedLookup,
  onIssueCertificate,
  onVerifyCertificate,
  onSimulateCompletion,
  onActivateB2BPartner,
  onDispatchJobMatch,
  onSpeak,
}) => {
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [verifyCodeInput, setVerifyCodeInput] = useState(profile.certificateCode || '');
  const [verifying, setVerifying] = useState(false);
  const [verifyChecked, setVerifyChecked] = useState(false);

  const [selectedIndustryId, setSelectedIndustryId] = useState(INDUSTRY_PARTNERS[0].id);
  const [radiusKm, setRadiusKm] = useState<number>(15);
  const [filterPlanId, setFilterPlanId] = useState<PlanId | 'all'>('tecnico');
  const [selectedPinUid, setSelectedPinUid] = useState<string | null>(null);
  const [dispatchingUid, setDispatchingUid] = useState<string | null>(null);
  const [activatingB2B, setActivatingB2B] = useState(false);
  const [b2bError, setB2BError] = useState<string | null>(null);

  const currentPlan = COURSE_PLANS.find((p) => p.id === profile.planId) || COURSE_PLANS[2];
  const attendanceOk = profile.attendanceRate >= 75;
  const averageOk = profile.examAverage >= 60;
  const paymentOk = profile.paymentPaidUpToDate && profile.paymentStatus === 'ATIVO';
  const eligibleForCertificate = attendanceOk && averageOk && paymentOk;

  const selectedIndustry =
    INDUSTRY_PARTNERS.find((ind) => ind.id === selectedIndustryId) || INDUSTRY_PARTNERS[0];

  const cardSurface = highContrast
    ? 'bg-slate-900 border border-slate-700 text-white'
    : 'bg-white border border-slate-200 text-slate-900';
  const mutedText = highContrast ? 'text-slate-300' : 'text-slate-600';

  const docMasked = profile.docNumber
    ? `***${profile.docNumber.slice(-5)}`
    : '***9104B';

  const certUrl = `${window.location.origin}/?verify=${encodeURIComponent(
    profile.certificateCode || 'BW-2026-PENDENTE',
  )}`;

  const handleIssue = async () => {
    setIssuing(true);
    setIssueError(null);
    try {
      const { certificate, error } = await onIssueCertificate();
      if (error) {
        setIssueError(error);
        return;
      }
      if (certificate) {
        setVerifyCodeInput(certificate.certificateCode);
        onSpeak(
          `Parabéns ${profile.fullName}! O seu Certificado Digital Verificável da BLUEWHITE School foi emitido com o código ${certificate.certificateCode}.`,
        );
      }
    } finally {
      setIssuing(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyChecked(true);
    try {
      await onVerifyCertificate(verifyCodeInput);
    } finally {
      setVerifying(false);
    }
  };

  // Combine current student (if eligible/certified) with talentPool candidates
  const combinedCandidates = useMemo(() => {
    const others = talentPool.filter((c) => c.uid !== profile.uid);
    const selfCandidate: TalentCandidate = {
      uid: profile.uid,
      displayName: profile.fullName || 'Candidato Atual',
      planId: profile.planId,
      specialty: currentPlan.specialty,
      bairro: profile.bairro,
      distrito: profile.distrito,
      provincia: profile.provincia,
      lat: profile.lat,
      lng: profile.lng,
      examAverage: profile.examAverage,
      attendanceRate: profile.attendanceRate,
      certified: Boolean(profile.certificateCode && eligibleForCertificate),
      certificateCode: profile.certificateCode,
    };
    return [selfCandidate, ...others];
  }, [talentPool, profile, currentPlan.specialty, eligibleForCertificate]);

  const matchedCandidates = useMemo(() => {
    return combinedCandidates
      .map((cand) => ({
        candidate: cand,
        distanceKm: haversineDistanceKm(
          selectedIndustry.lat,
          selectedIndustry.lng,
          cand.lat,
          cand.lng,
        ),
      }))
      .filter(({ candidate, distanceKm }) => {
        const planMatches = filterPlanId === 'all' || candidate.planId === filterPlanId;
        const withinRadius = radiusKm >= 9999 || distanceKm <= radiusKm;
        return planMatches && withinRadius;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [combinedCandidates, selectedIndustry, filterPlanId, radiusKm]);

  const hasMapsKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

  return (
    <div className="space-y-12">
      {/* CENA 5.1 & 5.2: Certificação */}
      {activeTab === 'certificado' && (
        <div className="space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p className="text-sm font-semibold text-[#0047AB]">05. Certificação Oficial Verificável</p>
              <h2 className="text-2xl md:text-3xl font-bold mt-1">
                Regra de Aprovação e Certificado Digital com QR Code
              </h2>
            </div>
            {!eligibleForCertificate && (
              <button
                type="button"
                disabled={simulating}
                onClick={async () => {
                  setSimulating(true);
                  setIssueError(null);
                  try {
                    await onSimulateCompletion();
                  } finally {
                    setSimulating(false);
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#0047AB] text-[#0047AB] text-sm font-semibold hover:bg-blue-50 transition-colors cursor-pointer disabled:opacity-60"
              >
                {simulating ? 'A validar critérios no servidor...' : 'Simular Conclusão Académica (Demonstração)'}
              </button>
            )}
          </div>

          {/* 5.1 Regra de Aprovação no Banco de Dados */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                title: 'Frequência Diária >= 75%',
                value: `${profile.attendanceRate}%`,
                ok: attendanceOk,
                desc: attendanceOk ? 'Requisito cumprido' : 'Conclua mais aulas e tarefas diárias',
              },
              {
                title: 'Média das Provas >= 60% (12 val.)',
                value: `${profile.examAverage}% (${(profile.examAverage / 5).toFixed(1)} val.)`,
                ok: averageOk,
                desc: averageOk ? 'Nota de aprovação alcançada' : 'Realize a tarefa/prova na Rotina Diária',
              },
              {
                title: 'Mensalidades em Dia',
                value: paymentOk ? 'ATIVO / EM DIA' : 'PENDENTE',
                ok: paymentOk,
                desc: paymentOk ? 'Confirmado no gateway de pagamento' : 'Ative a matrícula na etapa de pagamento',
              },
            ].map((rule) => (
              <div key={rule.title} className={`rounded-2xl p-6 space-y-2 ${cardSurface}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-semibold ${mutedText}`}>{rule.title}</span>
                  {rule.ok ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  )}
                </div>
                <p className="text-2xl font-bold font-mono tabular-nums">{rule.value}</p>
                <p className={`text-xs ${rule.ok ? 'text-emerald-700 font-medium' : mutedText}`}>
                  {rule.desc}
                </p>
              </div>
            ))}
          </div>

          {/* 5.2 Emissão e Pré-visualização do Certificado PDF / Impressão */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-4">
              {!profile.certificateCode && (
                <div className={`rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 ${cardSurface}`}>
                  <div>
                    <h3 className="text-lg font-bold">Emissão Automática do Certificado</h3>
                    <p className={`text-sm ${mutedText}`}>
                      {eligibleForCertificate
                        ? 'Todos os critérios foram cumpridos. Pode gerar o seu Certificado Oficial agora.'
                        : 'Cumpra os 3 requisitos acima (ou clique em Simular Conclusão Académica) para emitir.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!eligibleForCertificate || issuing}
                    onClick={handleIssue}
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#0047AB] text-white font-bold text-sm hover:bg-[#003580] transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {issuing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />}
                    Gerar Certificado Oficial
                  </button>
                </div>
              )}

              {issueError && (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2 no-print">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
                  <span>{issueError}</span>
                </div>
              )}

              {/* High-Resolution Printable Certificate Frame */}
              <div className="bg-white text-slate-900 rounded-2xl border-4 border-[#0047AB] p-8 md:p-12 shadow-sm space-y-8">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-[#0047AB]">
                      REPÚBLICA DE MOÇAMBIQUE · FORMAÇÃO PROFISSIONAL E SUPERIOR
                    </p>
                    <h3 className="text-3xl font-bold text-slate-900 mt-1">BLUEWHITE School</h3>
                    <p className="text-sm text-slate-600">Certificado Digital de Conclusão Verificável</p>
                  </div>
                  <div className="text-right font-mono text-xs text-slate-500">
                    <div>CÓDIGO DE AUTENTICIDADE</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {profile.certificateCode || 'PRÉ-VISUALIZAÇÃO'}
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-base text-slate-600">Certifica-se para os devidos efeitos que</p>
                  <p className="text-3xl md:text-4xl font-bold text-[#0047AB]">
                    {profile.fullName || 'António José Mabjaia'}
                  </p>
                  <p className="text-base text-slate-700 leading-relaxed">
                    portador do {profile.docType} terminando em{' '}
                    <span className="font-mono font-semibold">{docMasked}</span>, residente em{' '}
                    <strong>{profile.bairro}, {profile.distrito} ({profile.provincia})</strong>, concluiu com aproveitamento o curso de{' '}
                    <strong>{profile.planName}</strong> ({currentPlan.specialty}), com carga horária de{' '}
                    <strong className="font-mono">{currentPlan.workloadHours} horas</strong>.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200">
                  <div>
                    <p className="text-xs text-slate-500">Nota Final</p>
                    <p className="text-xl font-bold font-mono tabular-nums">
                      {(profile.examAverage / 5).toFixed(1)} valores ({profile.examAverage}%)
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Frequência Diária</p>
                    <p className="text-xl font-bold font-mono tabular-nums">{profile.attendanceRate}%</p>
                  </div>
                  <div className="flex sm:justify-end items-center gap-3">
                    <div className="text-right text-xs text-slate-500">
                      <p className="font-semibold text-slate-800">Validação por QR Code</p>
                      <p>Aponte a câmara para conferir</p>
                    </div>
                    <div className="p-2 bg-white border border-slate-200 rounded-lg">
                      <QRCodeSVG value={certUrl} size={76} level="M" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-slate-900 text-white font-semibold text-sm hover:bg-slate-800 transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Imprimir / Guardar PDF em Alta Resolução
                </button>
              </div>
            </div>

            {/* Validador Público de Autenticidade (QR Code) */}
            <div className={`lg:col-span-4 rounded-2xl p-6 space-y-5 no-print ${cardSurface}`}>
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#0047AB]" />
                <h3 className="text-lg font-bold">Validador para Empresas</h3>
              </div>
              <p className={`text-sm ${mutedText}`}>
                Qualquer fábrica ou empregador pode inserir o código do QR Code para confirmar a autenticidade do certificado.
              </p>
              <div className="space-y-3">
                <input
                  type="text"
                  value={verifyCodeInput}
                  onChange={(e) => setVerifyCodeInput(e.target.value)}
                  placeholder="Ex.: BW-2026-..."
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 bg-white"
                />
                <button
                  type="button"
                  onClick={handleVerify}
                  disabled={verifying || !verifyCodeInput.trim()}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0047AB] text-white font-semibold text-sm hover:bg-[#003580] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Validar Autenticidade
                </button>
              </div>

              {verifyChecked && verifiedLookup && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-sm space-y-1.5">
                  <p className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    Certificado Autêntico
                  </p>
                  <p><strong>Titular:</strong> {verifiedLookup.studentName}</p>
                  <p><strong>Documento:</strong> {verifiedLookup.docMasked}</p>
                  <p><strong>Curso:</strong> {verifiedLookup.courseName}</p>
                  <p><strong>Nota Final:</strong> {verifiedLookup.finalScore}% · Freq: {verifiedLookup.attendanceRate}%</p>
                </div>
              )}

              {verifyChecked && !verifying && !verifiedLookup && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm">
                  Nenhum certificado encontrado com esse código. Gere primeiro o certificado ao lado para registá-lo.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CENA 5.3: Alocação Automática de Emprego (Banco de Talentos B2B) */}
      {activeTab === 'empregos' && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p className="text-sm font-semibold text-[#0047AB]">05. Banco de Talentos e Painel B2B das Indústrias</p>
              <h2 className="text-2xl md:text-3xl font-bold mt-1">
                Alocação Automática de Emprego (Match por GPS + Curso)
              </h2>
            </div>
            <p className={`text-sm ${mutedText}`}>
              Privacidade RBAC: apenas alunos certificados sem exposição de BI, telefone ou e-mail.
            </p>
          </div>

          {isSignedIn && !isB2BPartner && (
            <div className="p-4 rounded-2xl border border-blue-200 bg-blue-50 text-slate-900 flex flex-wrap items-center justify-between gap-4">
              <div className="text-sm">
                <strong>Acesso B2B (Indústria Parceira):</strong> O seu utilizador tem perfil de aluno. Ative o perfil de Recrutador B2B para consultar todos os talentos certificados na nuvem e enviar convites oficiais.
              </div>
              <button
                type="button"
                disabled={activatingB2B}
                onClick={async () => {
                  setActivatingB2B(true);
                  setB2BError(null);
                  try {
                    await onActivateB2BPartner(selectedIndustry.name);
                  } catch (err) {
                    setB2BError(err instanceof Error ? err.message : 'Erro ao ativar perfil B2B.');
                  } finally {
                    setActivatingB2B(false);
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0047AB] text-white text-xs font-bold hover:bg-[#003580] cursor-pointer disabled:opacity-60"
              >
                {activatingB2B ? 'A ativar perfil B2B...' : 'Ativar Acesso Recrutador B2B'}
              </button>
            </div>
          )}

          {b2bError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
              <span>{b2bError}</span>
            </div>
          )}

          {/* Student Received Job Alerts */}
          {jobMatches.length > 0 && (
            <div className="space-y-3">
              {jobMatches.map((m) => (
                <div
                  key={m.id}
                  className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <p className="font-bold text-base flex items-center gap-2">
                      <Briefcase className="w-5 h-5 text-emerald-700" />
                      Alerta de Emprego enviado ao Aluno ({profile.phone})
                    </p>
                    <p className="text-sm">
                      “Parabéns, {profile.fullName}! Uma indústria na sua região ({m.companyName}, a{' '}
                      <strong className="font-mono">{m.distanceKm} km</strong>) solicitou profissionais de{' '}
                      <strong>{m.roleTitle}</strong>. O seu currículo já foi enviado e a entrevista está pré-agendada para{' '}
                      <strong>{m.interviewDate}</strong>!”
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-emerald-800">
                    ESTADO: {m.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* B2B Filter Controls */}
          <div className={`rounded-2xl p-6 grid grid-cols-1 md:grid-cols-3 gap-4 ${cardSurface}`}>
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${mutedText}`}>
                Indústria / Fábrica Contratante
              </label>
              <select
                value={selectedIndustryId}
                onChange={(e) => {
                  const next = INDUSTRY_PARTNERS.find((p) => p.id === e.target.value);
                  setSelectedIndustryId(e.target.value);
                  if (next) setFilterPlanId(next.targetPlanId);
                }}
                className="w-full min-h-[46px] px-3 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white"
              >
                {INDUSTRY_PARTNERS.map((ind) => (
                  <option key={ind.id} value={ind.id}>
                    {ind.name} ({ind.distrito})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${mutedText}`}>
                Trilha / Especialidade Procurada
              </label>
              <select
                value={filterPlanId}
                onChange={(e) => setFilterPlanId(e.target.value as PlanId | 'all')}
                className="w-full min-h-[46px] px-3 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white"
              >
                <option value="all">Todas as Especialidades</option>
                {COURSE_PLANS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.specialty}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${mutedText}`}>
                Raio Geográfico (GPS)
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {[5, 15, 30, 50, 9999].map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => setRadiusKm(km)}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      radiusKm === km
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {km >= 9999 ? 'País' : `${km} km`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Google Map + Candidate Match List */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className={`lg:col-span-6 rounded-2xl overflow-hidden ${cardSurface}`}>
              <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Factory className="w-5 h-5 text-[#0047AB]" />
                  <div>
                    <h3 className="text-base font-bold">{selectedIndustry.name}</h3>
                    <p className={`text-xs ${mutedText}`}>
                      Vaga: {selectedIndustry.roleNeeded} · {selectedIndustry.bairro}, {selectedIndustry.distrito}
                    </p>
                  </div>
                </div>
              </div>

              {hasMapsKey ? (
                <div className="w-full h-[380px]">
                  <GoogleMap
                    center={{ lat: selectedIndustry.lat, lng: selectedIndustry.lng }}
                    zoom={radiusKm <= 15 ? 11 : radiusKm <= 50 ? 10 : 6}
                    mapId="DEMO_MAP_ID"
                    gestureHandling="cooperative"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    style={{ width: '100%', height: '100%' }}
                  >
                    {/* Industry Marker */}
                    <AdvancedMarker
                      position={{ lat: selectedIndustry.lat, lng: selectedIndustry.lng }}
                      onClick={() => setSelectedPinUid(selectedIndustry.id)}
                    >
                      <Pin background="#0F172A" glyphColor="#FFFFFF" borderColor="#FFFFFF" />
                    </AdvancedMarker>

                    {/* Candidate Markers */}
                    {matchedCandidates.map(({ candidate, distanceKm }) => (
                      <React.Fragment key={candidate.uid}>
                        <AdvancedMarker
                          position={{ lat: candidate.lat, lng: candidate.lng }}
                          onClick={() => setSelectedPinUid(candidate.uid)}
                        >
                          <Pin background="#0047AB" glyphColor="#FFFFFF" borderColor="#FFFFFF" />
                        </AdvancedMarker>
                        {selectedPinUid === candidate.uid && (
                          <InfoWindow
                            position={{ lat: candidate.lat, lng: candidate.lng }}
                            onCloseClick={() => setSelectedPinUid(null)}
                          >
                            <div className="text-slate-900 p-1 text-xs space-y-1">
                              <p className="font-bold text-sm">{candidate.displayName}</p>
                              <p>{candidate.specialty}</p>
                              <p className="font-mono">
                                Distância: {distanceKm} km · Nota: {candidate.examAverage}%
                              </p>
                            </div>
                          </InfoWindow>
                        )}
                      </React.Fragment>
                    ))}
                  </GoogleMap>
                </div>
              ) : (
                <div className="p-8 text-center text-sm text-slate-600">
                  Mapa interativo indisponível sem chave configurada. Os cálculos de distância GPS continuam ativos ao lado.
                </div>
              )}
            </div>

            <div className={`lg:col-span-6 rounded-2xl p-6 space-y-4 ${cardSurface}`}>
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-lg font-bold">
                  Profissionais Compatíveis ({matchedCandidates.length})
                </h3>
                <span className={`text-xs font-mono ${mutedText}`}>
                  Raio: {radiusKm >= 9999 ? 'Moçambique' : `${radiusKm} km`}
                </span>
              </div>

              {matchedCandidates.length === 0 ? (
                <div className={`p-6 rounded-xl border border-dashed border-slate-300 text-sm ${mutedText}`}>
                  Nenhum candidato encontrado neste raio exato. Aumente o raio para 30 km, 50 km ou selecione “País” para visualizar candidatos de outras províncias.
                </div>
              ) : (
                <div className="space-y-3">
                  {matchedCandidates.map(({ candidate, distanceKm }) => (
                    <div
                      key={candidate.uid}
                      className="p-4 rounded-xl border border-slate-200 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-base">
                            {candidate.displayName}{' '}
                            {candidate.uid === profile.uid && (
                              <span className="text-xs font-semibold text-[#0047AB]">(Seu Perfil)</span>
                            )}
                          </p>
                          <p className={`text-sm ${mutedText}`}>{candidate.specialty}</p>
                        </div>
                        <div className="text-right font-mono text-xs tabular-nums">
                          <div className="font-bold text-[#0047AB] flex items-center justify-end gap-1">
                            <MapPin className="w-3.5 h-3.5" /> {distanceKm} km
                          </div>
                          <div className={mutedText}>
                            Nota: {candidate.examAverage}% · Freq: {candidate.attendanceRate}%
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                        <span className={`text-xs ${mutedText}`}>
                          {candidate.bairro}, {candidate.distrito} · {candidate.provincia}
                        </span>
                        <button
                          type="button"
                          disabled={dispatchingUid === candidate.uid}
                          onClick={async () => {
                            setB2BError(null);
                            if (isSignedIn && !isB2BPartner) {
                              setB2BError(
                                'Ative primeiro o Acesso Recrutador B2B acima para enviar convites oficiais pela segurança RBAC.',
                              );
                              return;
                            }
                            setDispatchingUid(candidate.uid);
                            try {
                              await onDispatchJobMatch(selectedIndustry, candidate, distanceKm);
                              onSpeak(
                                `Convite enviado para ${candidate.displayName}! Entrevista pré-agendada com ${selectedIndustry.name}.`,
                              );
                            } catch (err) {
                              setB2BError(
                                err instanceof Error ? err.message : 'Erro ao enviar convite de emprego.',
                              );
                            } finally {
                              setDispatchingUid(null);
                            }
                          }}
                          className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0047AB] text-white text-xs font-bold hover:bg-[#003580] transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {dispatchingUid === candidate.uid ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Briefcase className="w-3.5 h-3.5" />
                          )}
                          Enviar Convite e Pré-Agendar Entrevista
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
