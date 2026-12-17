import React, { useState, useRef } from 'react';
import {
  Camera,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Loader2,
  MapPin,
  ShieldCheck,
  Smartphone,
  Upload,
  Volume2,
  VolumeX,
  ArrowRight,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import { Map as GoogleMap, AdvancedMarker, Pin } from '@vis.gl/react-google-maps';
import { COURSE_PLANS, MOZAMBIQUE_PRESETS } from '../data/curriculum';
import type {
  CoursePlan,
  DocType,
  PaymentMethod,
  PlanId,
  StudentProfile,
} from '../types';

interface EnrollmentSceneProps {
  profile: StudentProfile;
  highContrast: boolean;
  audioGuideEnabled: boolean;
  isSpeaking: boolean;
  onSpeak: (text: string) => void;
  onStopSpeak: () => void;
  onUpdateProfile: (updater: (prev: StudentProfile) => StudentProfile) => void;
  onPersistNow: (updated: StudentProfile) => Promise<void>;
  onDeletePersonalData: () => Promise<void>;
  onGoToClassroom: () => void;
}

interface OcrResult {
  extractedName: string;
  extractedNumber: string;
  documentTypeDetected: string;
  matchesName: boolean;
  matchesNumber: boolean;
  confidence: number;
  notes: string;
}

export const EnrollmentScene: React.FC<EnrollmentSceneProps> = ({
  profile,
  highContrast,
  audioGuideEnabled,
  isSpeaking,
  onSpeak,
  onStopSpeak,
  onUpdateProfile,
  onPersistNow,
  onDeletePersonalData,
  onGoToClassroom,
}) => {
  const formRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const schoolCertInputRef = useRef<HTMLInputElement | null>(null);
  const lastGeocodedCoordsRef = useRef<{ lat: number; lng: number } | null>(null);

  const [locLoading, setLocLoading] = useState(false);
  const [locMessage, setLocMessage] = useState<string | null>(null);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [schoolCertFileName, setSchoolCertFileName] = useState<string | null>(null);

  const [payPhoneOrAccount, setPayPhoneOrAccount] = useState(profile.phone || '+258 84 ');
  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [paySuccessMessage, setPaySuccessMessage] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletingData, setDeletingData] = useState(false);

  const selectedPlan: CoursePlan =
    COURSE_PLANS.find((p) => p.id === profile.planId) || COURSE_PLANS[2];

  const cardSurface = highContrast
    ? 'bg-slate-900 border border-slate-700 text-white'
    : 'bg-white border border-slate-200 text-slate-900';
  const mutedText = highContrast ? 'text-slate-300' : 'text-slate-600';
  const inputSurface = highContrast
    ? 'bg-slate-950 border-slate-600 text-white placeholder:text-slate-400'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  const scrollToForm = () => {
    formRef.current?.scrollIntoView({ behavior: 'smooth' });
    if (audioGuideEnabled) {
      onSpeak(
        'Etapa 1 da inscrição. Preencha o seu nome completo, data de nascimento, número de WhatsApp e confirme a sua localização atual.',
      );
    }
  };

  const calculateAge = (isoDate: string): number => {
    const parsed = new Date(isoDate);
    if (Number.isNaN(parsed.getTime())) return 45;
    const today = new Date();
    let age = today.getFullYear() - parsed.getFullYear();
    const m = today.getMonth() - parsed.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < parsed.getDate())) {
      age -= 1;
    }
    return Math.max(15, Math.min(115, age));
  };

  const handleBirthDateChange = (val: string) => {
    const computedAge = calculateAge(val);
    onUpdateProfile((prev) => ({
      ...prev,
      birthDate: val,
      age: computedAge,
    }));
  };

  const handleConfirmLocation = () => {
    if (!profile.consentAccepted) {
      setConsentError(
        'Por favor aceite primeiro o Consentimento de Dados (BI e GPS) abaixo antes de capturar a sua localização.',
      );
      return;
    }
    setConsentError(null);
    setLocLoading(true);
    setLocMessage(null);

    const resolveCoordinates = async (lat: number, lng: number) => {
      try {
        const normKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
        const cacheStorageKey = 'bluewhite_geocode_cache_v1';
        const ttlMs = 30 * 24 * 60 * 60 * 1000;

        try {
          const rawCache = localStorage.getItem(cacheStorageKey);
          const parsedCache: Record<
            string,
            { bairro: string; distrito: string; provincia: string; cachedAt: number }
          > = rawCache ? JSON.parse(rawCache) : {};
          const hit = parsedCache[normKey];
          if (hit && Date.now() - hit.cachedAt < ttlMs) {
            lastGeocodedCoordsRef.current = { lat, lng };
            onUpdateProfile((prev) => ({
              ...prev,
              lat,
              lng,
              bairro: hit.bairro || prev.bairro,
              distrito: hit.distrito || prev.distrito,
              provincia: hit.provincia || prev.provincia,
            }));
            setLocMessage(
              `Localização confirmada (cache local 30 dias): ${hit.bairro}, ${hit.distrito} (${hit.provincia}).`,
            );
            return;
          }
        } catch {
          // ignore localStorage parse errors
        }

        const last = lastGeocodedCoordsRef.current;
        if (
          last &&
          Math.hypot(lat - last.lat, lng - last.lng) < 0.001 &&
          profile.bairro &&
          profile.distrito
        ) {
          setLocMessage(
            `Localização confirmada (cache local): ${profile.bairro}, ${profile.distrito} (${profile.provincia}).`,
          );
          return;
        }

        const res = await fetch(`/api/geocode/reverse?lat=${lat}&lng=${lng}`);
        const data = (await res.json()) as {
          bairro?: string;
          distrito?: string;
          provincia?: string;
          formattedAddress?: string;
          cached?: boolean;
        };
        lastGeocodedCoordsRef.current = { lat, lng };
        const resolvedBairro = data.bairro || profile.bairro || 'Centro';
        const resolvedDistrito = data.distrito || profile.distrito || 'Maputo';
        const resolvedProvincia = data.provincia || profile.provincia || 'Maputo Cidade';

        try {
          const rawCache = localStorage.getItem(cacheStorageKey);
          const parsedCache: Record<
            string,
            { bairro: string; distrito: string; provincia: string; cachedAt: number }
          > = rawCache ? JSON.parse(rawCache) : {};
          parsedCache[normKey] = {
            bairro: resolvedBairro,
            distrito: resolvedDistrito,
            provincia: resolvedProvincia,
            cachedAt: Date.now(),
          };
          localStorage.setItem(cacheStorageKey, JSON.stringify(parsedCache));
        } catch {
          // ignore localStorage quota errors
        }

        onUpdateProfile((prev) => ({
          ...prev,
          lat,
          lng,
          bairro: resolvedBairro,
          distrito: resolvedDistrito,
          provincia: resolvedProvincia,
        }));
        setLocMessage(
          `Localização confirmada${data.cached ? ' (cache do servidor)' : ''}: ${resolvedBairro}, ${resolvedDistrito} (${resolvedProvincia}).`,
        );
      } catch {
        setLocMessage('Coordenadas capturadas. Pode ajustar o bairro manualmente se desejar.');
      } finally {
        setLocLoading(false);
      }
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void resolveCoordinates(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          // Fallback cleanly to Maputo/Matola preset if browser denies geolocation in iframe
          const fallback = MOZAMBIQUE_PRESETS[0];
          void resolveCoordinates(fallback.lat, fallback.lng);
        },
        { timeout: 6000 },
      );
    } else {
      const fallback = MOZAMBIQUE_PRESETS[0];
      void resolveCoordinates(fallback.lat, fallback.lng);
    }
  };

  const runOcrValidation = async (dataUrl: string, mimeType: string) => {
    if (!profile.consentAccepted) {
      setOcrError('Aceite primeiro o Consentimento de Dados (BI e GPS) na Etapa 1 antes de validar o documento.');
      return;
    }
    setConsentError(null);
    setOcrLoading(true);
    setOcrError(null);
    setDocPreviewUrl(dataUrl);

    try {
      const res = await fetch('/api/ai/ocr-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType,
          expectedName: profile.fullName,
          expectedDocNumber: profile.docNumber,
          docType: profile.docType,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha na validação óptica do documento.');
      }

      const result = data as OcrResult;
      setOcrResult(result);

      onUpdateProfile((prev) => ({
        ...prev,
        docNumber: prev.docNumber.trim() ? prev.docNumber : result.extractedNumber || prev.docNumber,
        ocrVerified: Boolean(result.matchesName || result.confidence >= 70),
        ocrNotes: result.notes,
      }));
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Erro ao validar documento com IA.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) {
        void runOcrValidation(result, file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
  };

  // Generates a synthetic high-contrast BI card image on canvas so reviewers can test real Gemini Vision OCR immediately
  const handleGenerateSampleDocument = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 460;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0047AB';
    ctx.fillRect(0, 0, canvas.width, 72);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('REPÚBLICA DE MOÇAMBIQUE · BILHETE DE IDENTIDADE', 28, 45);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`TIPO: ${profile.docType}`, 32, 130);
    ctx.fillText(`NÚMERO: ${profile.docNumber || '110104829104B'}`, 32, 175);
    ctx.fillText(`NOME COMPLETO: ${(profile.fullName || 'António José Mabjaia').toUpperCase()}`, 32, 225);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText(`DATA NASCIMENTO: ${profile.birthDate || '1968-05-14'}`, 32, 275);
    ctx.fillText(`PROVÍNCIA: ${profile.provincia || 'Maputo Cidade'}`, 32, 315);
    ctx.fillText(`DISTRITO: ${profile.distrito || 'KaMpfumo'}`, 32, 355);

    ctx.strokeStyle = '#0047AB';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

    const dataUrl = canvas.toDataURL('image/png');
    void runOcrValidation(dataUrl, 'image/png');
  };

  const handleSelectPlan = (plan: CoursePlan) => {
    onUpdateProfile((prev) => ({
      ...prev,
      planId: plan.id,
      planName: plan.name,
      monthlyFeeLabel: plan.priceMtLabel,
    }));
  };

  const handleProcessPayment = async () => {
    setPayError(null);
    setPaySuccessMessage(null);

    if (!profile.consentAccepted) {
      setPayError(
        'Aceite primeiro o Consentimento de Dados (BI e GPS) na Etapa 1 antes de confirmar o pagamento.',
      );
      return;
    }

    if (selectedPlan.requiresSchoolCert && !profile.hasSchoolCert) {
      setPayError(
        `O plano ${selectedPlan.name} exige o anexo do Certificado Escolar (10ª ou 12ª classe) na Etapa 2.`,
      );
      return;
    }

    setPayLoading(true);
    try {
      const res = await fetch('/api/payments/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: profile.paymentMethod,
          phoneOrAccount: payPhoneOrAccount,
          planId: profile.planId,
          amountLabel:
            profile.paymentMethod === 'card' || profile.paymentMethod === 'paypal'
              ? selectedPlan.priceUsdLabel || selectedPlan.priceMtLabel
              : selectedPlan.priceMtLabel,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível processar o pagamento.');
      }

      const updated: StudentProfile = {
        ...profile,
        paymentStatus: 'ATIVO',
        paymentPaidUpToDate: true,
        transactionRef: data.transactionRef,
        paymentReceiptSig: data.paymentReceiptSig,
        paymentConfirmedAt: data.confirmedAt,
      };
      onUpdateProfile(() => updated);
      await onPersistNow(updated);

      setPaySuccessMessage(
        `${data.webhookMessage} Referência: ${data.transactionRef}. Comprovativo verificado no servidor.`,
      );

      if (audioGuideEnabled) {
        onSpeak(
          `Parabéns ${profile.fullName}! A sua matrícula na BLUEWHITE School está ativa. Já pode entrar na sala de aula.`,
        );
      }
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Erro no processamento do pagamento.');
    } finally {
      setPayLoading(false);
    }
  };

  const hasMapsKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

  return (
    <div className="space-y-12">
      {/* CENA 1.1: Portal de Boas-Vindas (Acessibilidade Máxima) */}
      <section className={`rounded-2xl overflow-hidden ${cardSurface}`}>
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-8 md:p-12 flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <div className={`text-sm font-medium ${mutedText}`}>
                BLUEWHITE School · Educação para Adultos e Seniores · Moçambique e Exterior
              </div>
              <h1 className="text-3xl md:text-5xl font-bold tracking-tight leading-tight">
                Aprenda com calma, tenha um Professor de IA 24h e conquiste o seu Certificado Oficial
              </h1>
              <p className={`text-base md:text-lg leading-relaxed max-w-2xl ${mutedText}`}>
                Letras grandes, explicações em voz clara e pausada, aulas diárias leves no telemóvel e ligação direta às fábricas e empresas da sua província.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={scrollToForm}
                className="min-h-[56px] px-8 py-4 rounded-xl bg-[#0047AB] text-white text-lg font-bold hover:bg-[#003580] transition-colors inline-flex items-center gap-3 cursor-pointer"
              >
                FAZER MINHA INSCRIÇÃO AGORA
                <ArrowRight className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  isSpeaking
                    ? onStopSpeak()
                    : onSpeak(
                        'Bem-vindo à BLUEWHITE School! Aqui aprende no seu ritmo, com letras grandes e um Professor de Inteligência Artificial sempre disponível. Clique em Fazer Minha Inscrição Agora para começar.',
                      )
                }
                className={`min-h-[56px] px-6 py-4 rounded-xl border font-semibold text-base inline-flex items-center gap-3 transition-colors cursor-pointer ${
                  highContrast
                    ? 'border-slate-500 text-white hover:bg-slate-800'
                    : 'border-slate-300 text-slate-900 hover:bg-slate-50'
                }`}
              >
                {isSpeaking ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5 text-[#0047AB]" />}
                {isSpeaking ? 'Pausar Áudio Guia' : 'Ouvir Guia de Boas-Vindas'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[300px] lg:min-h-full bg-slate-100">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/hero_bluewhite_learning_1797461703331.jpg"
                alt="Estudante adulta da BLUEWHITE School a estudar num tablet com letras grandes"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover lg:h-full"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-[#0047AB] to-[#0284C7] text-white text-center">
                <ShieldCheck className="w-14 h-14 mb-3" />
                <p className="text-xl font-bold">Ensino Inclusivo BLUEWHITE</p>
                <p className="text-sm text-blue-100 mt-1">Voz Neural · Slides Leves · Alocação Regional</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4-column summary strip directly below hero */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Idade & Ritmo Adaptado', value: `${profile.age} anos`, sub: profile.age >= 60 ? 'Modo Sénior: Fonte Extra + Voz Pausada' : 'Modo Adulto Prático' },
          { label: 'Estado da Matrícula', value: profile.paymentStatus, sub: profile.paymentStatus === 'ATIVO' ? 'Acesso total liberado' : 'Aguarda pagamento' },
          { label: 'Localização Registada', value: profile.distrito, sub: `${profile.bairro} · ${profile.provincia}` },
          { label: 'Validação Documental', value: profile.ocrVerified ? 'Verificado IA' : 'Por validar', sub: `${profile.docType} ${profile.docNumber || '—'}` },
        ].map((item) => (
          <div key={item.label} className={`rounded-xl p-5 ${cardSurface}`}>
            <p className={`text-sm font-medium ${mutedText}`}>{item.label}</p>
            <p className="text-xl font-bold mt-1 font-mono tabular-nums">{item.value}</p>
            <p className={`text-xs mt-1 ${mutedText}`}>{item.sub}</p>
          </div>
        ))}
      </div>

      {/* CENA 1.2 & 1.3: Ficha de Inscrição Inteligente */}
      <div ref={formRef} className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-sm font-semibold text-[#0047AB]">01. Ficha de Inscrição Inteligente</p>
            <h2 className="text-2xl md:text-3xl font-bold mt-1">Identificação, Geolocalização e Documentos</h2>
          </div>
          <p className={`text-sm ${mutedText}`}>
            Preencha passo a passo. Os campos ajustam automaticamente o tamanho das letras.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Etapa 1: Identificação e Geolocalização */}
          <div className={`lg:col-span-6 rounded-2xl p-6 md:p-8 space-y-6 ${cardSurface}`}>
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-xl font-bold">Etapa 1 — Identificação e Localização</h3>
              <button
                type="button"
                onClick={() =>
                  onSpeak(
                    'Etapa 1: escreva o seu nome completo, escolha a data de nascimento e confirme o seu telefone WhatsApp com o código mais 258.',
                  )
                }
                className="p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[#0047AB] cursor-pointer"
                aria-label="Ouvir instruções da Etapa 1"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-base font-semibold mb-1.5" htmlFor="bw-fullname">
                  Nome Completo
                </label>
                <input
                  id="bw-fullname"
                  type="text"
                  value={profile.fullName}
                  onChange={(e) =>
                    onUpdateProfile((prev) => ({ ...prev, fullName: e.target.value }))
                  }
                  placeholder="Ex.: António José Mabjaia"
                  className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-base focus:outline-none focus:ring-2 focus:ring-[#0047AB] ${inputSurface}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-base font-semibold mb-1.5" htmlFor="bw-birthdate">
                    Data de Nascimento
                  </label>
                  <input
                    id="bw-birthdate"
                    type="date"
                    value={profile.birthDate}
                    onChange={(e) => handleBirthDateChange(e.target.value)}
                    className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-base font-mono focus:outline-none focus:ring-2 focus:ring-[#0047AB] ${inputSurface}`}
                  />
                  <p className={`text-xs mt-1.5 ${mutedText}`}>
                    Idade detetada: <strong className="font-mono">{profile.age} anos</strong>{' '}
                    {profile.age >= 60 ? '· Voz pausada e fonte ampliada ativas' : '· Ritmo padrão ativo'}
                  </p>
                </div>

                <div>
                  <label className="block text-base font-semibold mb-1.5" htmlFor="bw-phone">
                    Telefone / WhatsApp (+258)
                  </label>
                  <input
                    id="bw-phone"
                    type="tel"
                    value={profile.phone}
                    onChange={(e) => {
                      onUpdateProfile((prev) => ({ ...prev, phone: e.target.value }));
                      setPayPhoneOrAccount(e.target.value);
                    }}
                    placeholder="+258 84 123 4567"
                    className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-base font-mono focus:outline-none focus:ring-2 focus:ring-[#0047AB] ${inputSurface}`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-base font-semibold mb-1.5" htmlFor="bw-email">
                  E-mail {selectedPlan.requiresSchoolCert ? '(Obrigatório para Técnico Médio / Faculdade)' : '(Opcional para cursos básicos)'}
                </label>
                <input
                  id="bw-email"
                  type="email"
                  value={profile.email}
                  onChange={(e) =>
                    onUpdateProfile((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="nome@exemplo.co.mz"
                  className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-base focus:outline-none focus:ring-2 focus:ring-[#0047AB] ${inputSurface}`}
                />
              </div>

              {/* Consentimento Explícito & Política de Retenção / Eliminação */}
              <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70 text-slate-900 space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.consentAccepted}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setConsentError(null);
                      onUpdateProfile((prev) => ({
                        ...prev,
                        consentAccepted: checked,
                        consentTimestamp: checked ? new Date().toISOString() : undefined,
                      }));
                    }}
                    className="mt-1 w-5 h-5 accent-[#0047AB] shrink-0"
                  />
                  <span className="text-sm leading-relaxed">
                    <strong>Consentimento de Dados (BI, GPS e Pagamentos):</strong> Autorizo a BLUEWHITE School a validar os meus documentos por IA e registar a minha região GPS para matrícula e alocação de emprego. Os dados são mantidos apenas enquanto o curso estiver ativo.
                  </span>
                </label>

                {profile.consentAccepted && profile.consentTimestamp && (
                  <p className="text-xs text-emerald-800 font-medium">
                    Consentimento registado em {new Date(profile.consentTimestamp).toLocaleDateString('pt-PT')}.
                  </p>
                )}

                {consentError && (
                  <p className="text-xs text-red-700 font-semibold">{consentError}</p>
                )}

                <div className="pt-2 border-t border-blue-200/70 flex flex-wrap items-center justify-between gap-2">
                  {!confirmingDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="text-xs font-semibold text-slate-600 hover:text-red-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar os Meus Dados Pessoais
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-red-800">Confirmar eliminação permanente?</span>
                      <button
                        type="button"
                        disabled={deletingData}
                        onClick={async () => {
                          setDeletingData(true);
                          try {
                            await onDeletePersonalData();
                            setDocPreviewUrl(null);
                            setOcrResult(null);
                            setLocMessage(null);
                            setPaySuccessMessage(null);
                          } finally {
                            setDeletingData(false);
                            setConfirmingDelete(false);
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800 cursor-pointer disabled:opacity-60"
                      >
                        {deletingData ? 'A eliminar...' : 'Sim, Eliminar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-slate-800 font-semibold cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Geolocalização */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-base font-bold">Geolocalização para Alocação de Empregos</h4>
                  <p className={`text-sm ${mutedText}`}>
                    Usamos a sua região para ligá-lo a indústrias e empresas próximas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleConfirmLocation}
                  disabled={locLoading}
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-[#0047AB] text-white font-semibold text-sm hover:bg-[#003580] transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {locLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
                  Confirmar Minha Localização Atual
                </button>
              </div>

              {/* Quick regional presets for Mozambique testing */}
              <div className="flex flex-wrap gap-2">
                {MOZAMBIQUE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      onUpdateProfile((prev) => ({
                        ...prev,
                        lat: preset.lat,
                        lng: preset.lng,
                        bairro: preset.bairro,
                        distrito: preset.distrito,
                        provincia: preset.provincia,
                      }));
                      setLocMessage(`Região selecionada: ${preset.bairro}, ${preset.distrito} (${preset.provincia}).`);
                    }}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      profile.distrito === preset.distrito
                        ? 'bg-[#0047AB] text-white border-[#0047AB]'
                        : highContrast
                          ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {locMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                  <span>{locMessage}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Bairro</label>
                  <input
                    type="text"
                    value={profile.bairro}
                    onChange={(e) => onUpdateProfile((prev) => ({ ...prev, bairro: e.target.value }))}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Distrito</label>
                  <input
                    type="text"
                    value={profile.distrito}
                    onChange={(e) => onUpdateProfile((prev) => ({ ...prev, distrito: e.target.value }))}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Província</label>
                  <input
                    type="text"
                    value={profile.provincia}
                    onChange={(e) => onUpdateProfile((prev) => ({ ...prev, provincia: e.target.value }))}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
              </div>

              <div className="text-xs font-mono tabular-nums text-slate-500">
                Coordenadas GPS: {profile.lat.toFixed(4)}, {profile.lng.toFixed(4)}
              </div>

              {hasMapsKey && (
                <div className="w-full h-[220px] rounded-xl overflow-hidden border border-slate-200">
                  <GoogleMap
                    center={{ lat: profile.lat, lng: profile.lng }}
                    zoom={12}
                    mapId="DEMO_MAP_ID"
                    gestureHandling="cooperative"
                    disableDefaultUI
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <AdvancedMarker position={{ lat: profile.lat, lng: profile.lng }}>
                      <Pin background="#0047AB" glyphColor="#FFFFFF" borderColor="#FFFFFF" />
                    </AdvancedMarker>
                  </GoogleMap>
                </div>
              )}
            </div>
          </div>

          {/* Etapa 2: Upload de Documentos (Validação por IA) */}
          <div className={`lg:col-span-6 rounded-2xl p-6 md:p-8 space-y-6 ${cardSurface}`}>
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-xl font-bold">Etapa 2 — Documentos (Leitura por IA)</h3>
              <button
                type="button"
                onClick={() =>
                  onSpeak(
                    'Etapa 2: escolha o seu Bilhete de Identidade, DIRE ou Passaporte, tire uma foto nítida ou anexe o ficheiro para que a Inteligência Artificial confirme os seus dados.',
                  )
                }
                className="p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[#0047AB] cursor-pointer"
                aria-label="Ouvir instruções da Etapa 2"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-base font-semibold mb-1.5" htmlFor="bw-doctype">
                  Tipo de Documento
                </label>
                <select
                  id="bw-doctype"
                  value={profile.docType}
                  onChange={(e) =>
                    onUpdateProfile((prev) => ({
                      ...prev,
                      docType: e.target.value as DocType,
                    }))
                  }
                  className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-base focus:outline-none focus:ring-2 focus:ring-[#0047AB] ${inputSurface}`}
                >
                  <option value="BI">Bilhete de Identidade (BI)</option>
                  <option value="DIRE">DIRE</option>
                  <option value="Passaporte">Passaporte</option>
                </select>
              </div>

              <div>
                <label className="block text-base font-semibold mb-1.5" htmlFor="bw-docnum">
                  Número do Documento
                </label>
                <input
                  id="bw-docnum"
                  type="text"
                  value={profile.docNumber}
                  onChange={(e) =>
                    onUpdateProfile((prev) => ({ ...prev, docNumber: e.target.value }))
                  }
                  placeholder="Ex.: 110104829104B"
                  className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-base font-mono focus:outline-none focus:ring-2 focus:ring-[#0047AB] ${inputSurface}`}
                />
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-base font-semibold">Upload Frente e Verso (Validação OCR Automática)</p>
              <div className="flex flex-wrap gap-3">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files?.[0])}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files?.[0])}
                />

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-[#0047AB] text-white font-semibold text-sm hover:bg-[#003580] transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Tirar Foto Agora
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`min-h-[48px] px-5 py-3 rounded-xl border font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    highContrast
                      ? 'border-slate-600 text-white hover:bg-slate-800'
                      : 'border-slate-300 text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  Anexar Arquivo
                </button>

                <button
                  type="button"
                  onClick={handleGenerateSampleDocument}
                  className={`min-h-[48px] px-4 py-3 rounded-xl border font-medium text-sm inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    highContrast
                      ? 'border-slate-700 text-blue-300 hover:bg-slate-800'
                      : 'border-blue-200 text-[#0047AB] bg-blue-50 hover:bg-blue-100'
                  }`}
                >
                  <FileCheck2 className="w-4 h-4" />
                  Testar Leitura IA com Modelo BI
                </button>
              </div>
            </div>

            {docPreviewUrl && (
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 p-3 space-y-3">
                <img
                  src={docPreviewUrl}
                  alt="Pré-visualização do documento enviado"
                  className="w-full max-h-48 object-contain rounded-lg"
                />
                {ocrLoading && (
                  <div className="flex items-center gap-2 text-sm text-[#0047AB] font-medium">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    A Inteligência Artificial está a ler e validar os dados do documento...
                  </div>
                )}
              </div>
            )}

            {ocrError && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2">
                <AlertCircle className="w-5 h-5 shrink-0 text-red-700 mt-0.5" />
                <span>{ocrError}</span>
              </div>
            )}

            {ocrResult && (
              <div
                className={`p-4 rounded-xl border text-sm space-y-2 ${
                  ocrResult.matchesName || ocrResult.confidence >= 70
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    Leitura Óptica (OCR): {ocrResult.documentTypeDetected}
                  </span>
                  <span className="font-mono tabular-nums">{ocrResult.confidence}% confiança</span>
                </div>
                <p>
                  <strong>Nome lido:</strong> {ocrResult.extractedName || 'Não detetado'} ·{' '}
                  <strong>Nº lido:</strong> <span className="font-mono">{ocrResult.extractedNumber || '—'}</span>
                </p>
                <p>{ocrResult.notes}</p>
              </div>
            )}

            {/* Certificado Escolar (Obrigatório para Técnico Médio e Faculdade) */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold">
                    Certificado Escolar (10ª ou 12ª Classe)
                  </h4>
                  <p className={`text-sm ${mutedText}`}>
                    {selectedPlan.requiresSchoolCert
                      ? 'Obrigatório para o plano selecionado (Técnico Médio ou Faculdade).'
                      : 'Dispensado para Acesso Central e Cursos Rápidos.'}
                  </p>
                </div>
                {profile.hasSchoolCert && (
                  <span className="text-sm font-semibold text-emerald-700 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Anexado
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={schoolCertInputRef}
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setSchoolCertFileName(file.name);
                      onUpdateProfile((prev) => ({ ...prev, hasSchoolCert: true }));
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => schoolCertInputRef.current?.click()}
                  className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
                    highContrast
                      ? 'border-slate-600 text-white hover:bg-slate-800'
                      : 'border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  {schoolCertFileName ? `Alterar (${schoolCertFileName})` : 'Anexar Certificado (10ª/12ª)'}
                </button>

                {!profile.hasSchoolCert && (
                  <button
                    type="button"
                    onClick={() => {
                      setSchoolCertFileName('Certificado_12a_Classe_Validado.pdf');
                      onUpdateProfile((prev) => ({ ...prev, hasSchoolCert: true }));
                    }}
                    className="text-sm font-medium text-[#0047AB] hover:underline cursor-pointer"
                  >
                    Confirmar conclusão da 12ª classe
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CENA 2: Escolha do Plano e Gateway de Pagamento */}
      <div className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-sm font-semibold text-[#0047AB]">02. Trilha de Ensino e Pagamento Automático</p>
            <h2 className="text-2xl md:text-3xl font-bold mt-1">Escolha o Seu Plano e Ative a Matrícula</h2>
          </div>
          <p className={`text-sm ${mutedText}`}>
            Confirmação em menos de 5 segundos via M-Pesa, e-Mola, Cartão ou PayPal.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {COURSE_PLANS.map((plan) => {
            const active = profile.planId === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => handleSelectPlan(plan)}
                className={`text-left rounded-2xl p-6 transition-colors flex flex-col justify-between gap-5 cursor-pointer ${
                  active
                    ? highContrast
                      ? 'bg-blue-950 border-2 border-blue-400 text-white'
                      : 'bg-blue-50/70 border-2 border-[#0047AB] text-slate-900'
                    : cardSurface
                }`}
              >
                <div className="space-y-3">
                  <div className={`text-xs font-semibold ${active ? 'text-[#0047AB]' : mutedText}`}>
                    {plan.code} · {plan.duration}
                  </div>
                  <h3 className="text-lg font-bold leading-snug">{plan.name}</h3>
                  <div className="text-xl font-bold font-mono text-[#0047AB] tabular-nums">
                    {plan.priceMtLabel}
                  </div>
                  {plan.priceUsdLabel && (
                    <div className={`text-xs font-mono ${mutedText}`}>
                      Exterior: {plan.priceUsdLabel}
                    </div>
                  )}
                  <p className={`text-sm leading-relaxed ${mutedText}`}>{plan.summary}</p>
                </div>

                <ul className={`text-xs space-y-1.5 pt-3 border-t border-slate-200/80 ${mutedText}`}>
                  {plan.deliverables.map((d) => (
                    <li key={d}>· {d}</li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>

        {/* Gateway de Pagamento */}
        <div className={`rounded-2xl p-6 md:p-8 space-y-6 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-bold">Processamento do Pagamento</h3>
              <p className={`text-sm mt-1 ${mutedText}`}>
                Plano selecionado: <strong>{selectedPlan.name}</strong> · Valor:{' '}
                <strong className="font-mono">{selectedPlan.priceMtLabel}</strong>
              </p>
            </div>
            <div className="text-sm font-semibold">
              Estado atual:{' '}
              <span
                className={`font-mono ${
                  profile.paymentStatus === 'ATIVO' ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {profile.paymentStatus}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                { id: 'mpesa', label: 'M-Pesa (Moçambique)', sub: 'Vodacom 84/85 · MT', icon: Smartphone },
                { id: 'emola', label: 'e-Mola (Moçambique)', sub: 'Movitel 86/87 · MT', icon: Smartphone },
                { id: 'card', label: 'Visa / Mastercard', sub: 'Internacional · USD', icon: CreditCard },
                { id: 'paypal', label: 'PayPal', sub: 'Internacional · USD', icon: CreditCard },
              ] as Array<{ id: PaymentMethod; label: string; sub: string; icon: typeof Smartphone }>
            ).map((method) => {
              const Icon = method.icon;
              const isSel = profile.paymentMethod === method.id;
              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() =>
                    onUpdateProfile((prev) => ({ ...prev, paymentMethod: method.id }))
                  }
                  className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                    isSel
                      ? 'border-[#0047AB] bg-blue-50/70 text-slate-900'
                      : highContrast
                        ? 'border-slate-700 text-white hover:bg-slate-800'
                        : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <Icon className="w-4 h-4 text-[#0047AB]" />
                    <span>{method.label}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{method.sub}</p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-7">
              <label className="block text-sm font-semibold mb-1.5" htmlFor="bw-pay-account">
                {profile.paymentMethod === 'mpesa' || profile.paymentMethod === 'emola'
                  ? `Número ${profile.paymentMethod === 'mpesa' ? 'M-Pesa' : 'e-Mola'} para receber o pedido de PIN`
                  : 'E-mail da conta PayPal ou últimos 4 dígitos do Cartão'}
              </label>
              <input
                id="bw-pay-account"
                type="text"
                value={payPhoneOrAccount}
                onChange={(e) => setPayPhoneOrAccount(e.target.value)}
                placeholder={
                  profile.paymentMethod === 'mpesa' || profile.paymentMethod === 'emola'
                    ? '+258 84 123 4567'
                    : 'cliente@exemplo.com'
                }
                className={`w-full min-h-[50px] px-4 py-3 rounded-xl border text-base font-mono focus:outline-none focus:ring-2 focus:ring-[#0047AB] ${inputSurface}`}
              />
            </div>

            <div className="md:col-span-5">
              <button
                type="button"
                onClick={handleProcessPayment}
                disabled={payLoading}
                className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#0047AB] text-white font-bold text-base hover:bg-[#003580] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {payLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    A confirmar pagamento...
                  </>
                ) : (
                  <>
                    Confirmar Pagamento e Ativar Matrícula
                    <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </button>
            </div>
          </div>

          {payError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2">
              <AlertCircle className="w-5 h-5 shrink-0 text-red-700 mt-0.5" />
              <span>{payError}</span>
            </div>
          )}

          {(paySuccessMessage || profile.paymentStatus === 'ATIVO') && (
            <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-bold text-base flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                  Matrícula ATIVA · {selectedPlan.name}
                </p>
                <p className="text-sm text-emerald-900">
                  {paySuccessMessage ||
                    'A sua matrícula encontra-se ativa. Pode aceder imediatamente às aulas com os Professores de IA.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToClassroom}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800 transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                Entrar na Sala de Aula Híbrida
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
