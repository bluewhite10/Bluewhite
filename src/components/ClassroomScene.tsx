import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorPlay,
  Pause,
  Play,
  Send,
  Volume2,
  VolumeX,
  ArrowRight,
  MousePointer2,
} from 'lucide-react';
import { CLASSROOM_SLIDES, SCREEN_DEMO_STEPS } from '../data/curriculum';
import type { StudentProfile } from '../types';

interface ClassroomSceneProps {
  profile: StudentProfile;
  highContrast: boolean;
  isSpeaking: boolean;
  onSpeak: (text: string) => void;
  onStopSpeak: () => void;
  onCompleteLesson: (lessonNumber: number) => void;
  onGoToRoutine: () => void;
}

interface ChatMessage {
  id: string;
  role: 'professor' | 'user';
  text: string;
}

export const ClassroomScene: React.FC<ClassroomSceneProps> = ({
  profile,
  highContrast,
  isSpeaking,
  onSpeak,
  onStopSpeak,
  onCompleteLesson,
  onGoToRoutine,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [demoIndex, setDemoIndex] = useState(0);
  const [demoPlaying, setDemoPlaying] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-msg',
      role: 'professor',
      text: `Olá ${profile.fullName || 'Estudante'}, bem-vindo à BLUEWHITE School! A sua matrícula está ${profile.paymentStatus === 'ATIVO' ? 'ativa' : 'em preparação'}. Eu sou o seu Professor de IA. Pode fazer qualquer pergunta por voz ou texto a qualquer hora.`,
    },
  ]);
  const [questionInput, setQuestionInput] = useState('');
  const [tutorLoading, setTutorLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [tutorError, setTutorError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const currentSlide = CLASSROOM_SLIDES[slideIndex];
  const currentDemo = SCREEN_DEMO_STEPS[demoIndex];

  const cardSurface = highContrast
    ? 'bg-slate-900 border border-slate-700 text-white'
    : 'bg-white border border-slate-200 text-slate-900';
  const mutedText = highContrast ? 'text-slate-300' : 'text-slate-600';
  const inputSurface = highContrast
    ? 'bg-slate-950 border-slate-600 text-white placeholder:text-slate-400'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  useEffect(() => {
    if (!demoPlaying) return;
    const timer = window.setInterval(() => {
      setDemoIndex((prev) => (prev + 1) % SCREEN_DEMO_STEPS.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [demoPlaying]);

  const welcomeMessage = `Olá ${profile.fullName || 'Estudante'}, bem-vindo à BLUEWHITE School! A sua matrícula está ativa. Eu sou o seu Professor de IA. As suas aulas acontecem todos os dias. Clique abaixo para abrir o seu primeiro módulo.`;

  const sendQuestionToTutor = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || tutorLoading) return;
    setTutorError(null);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setQuestionInput('');
    setTutorLoading(true);

    try {
      const res = await fetch('/api/ai/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          studentName: profile.fullName,
          studentAge: profile.age,
          lessonTitle: currentSlide.title,
          history: nextHistory.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', text: m.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao consultar o Professor de IA.');
      }

      const replyText = String(data.reply || '');
      const profMsg: ChatMessage = {
        id: `p-${Date.now()}`,
        role: 'professor',
        text: replyText,
      };
      setMessages((prev) => [...prev, profMsg]);
      onSpeak(replyText);
    } catch (err) {
      setTutorError(err instanceof Error ? err.message : 'Falha na ligação com o Professor de IA.');
    } finally {
      setTutorLoading(false);
    }
  };

  const handleToggleMic = async () => {
    setTutorError(null);

    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setTutorError('O microfone não está disponível neste navegador. Escreva a sua dúvida abaixo.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;

        setTranscribing(true);
        try {
          const reader = new FileReader();
          const base64: string = await new Promise((resolve, reject) => {
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Falha ao ler áudio gravado.'));
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64, mimeType: blob.type || 'audio/webm' }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Não foi possível transcrever a sua voz.');
          }
          if (data.transcript) {
            await sendQuestionToTutor(data.transcript);
          }
        } catch (err) {
          setTutorError(err instanceof Error ? err.message : 'Erro ao processar áudio.');
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setTutorError('Permissão do microfone negada. Pode escrever a pergunta ou clicar numa sugestão rápida.');
    }
  };

  return (
    <div className="space-y-10">
      {/* CENA 3.1: Boas-Vindas Imediatas (WhatsApp + App) */}
      <section className={`rounded-2xl p-6 md:p-8 ${cardSurface}`}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-2 flex justify-center">
            <img
              src="/src/assets/images/professor_ai_avatar_1797461705259.jpg"
              alt="Professor de IA da BLUEWHITE School"
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-full object-cover border-2 border-[#0047AB]"
            />
          </div>
          <div className="lg:col-span-7 space-y-2">
            <p className="text-xs font-semibold text-[#0047AB]">
              Automação WhatsApp ({profile.phone}) · Professor de IA
            </p>
            <h2 className="text-2xl font-bold">Sala de Aula Híbrida BLUEWHITE</h2>
            <p className={`text-base italic leading-relaxed ${mutedText}`}>
              “{welcomeMessage}”
            </p>
          </div>
          <div className="lg:col-span-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => (isSpeaking ? onStopSpeak() : onSpeak(welcomeMessage))}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-[#0047AB] text-white font-semibold text-sm hover:bg-[#003580] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {isSpeaking ? 'Parar Áudio' : 'Ouvir Boas-Vindas'}
            </button>
            <button
              type="button"
              onClick={onGoToRoutine}
              className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer ${
                highContrast ? 'border-slate-600 text-white hover:bg-slate-800' : 'border-slate-300 text-slate-800 hover:bg-slate-50'
              }`}
            >
              Ir para Tarefa Diária
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* CENA 3.2A: Aulas em Slides Interativos (Leves para 3G/4G) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className={`lg:col-span-7 rounded-2xl overflow-hidden ${cardSurface}`}>
          <div className="p-6 md:p-8 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#0047AB]">
                Aulas em Slides Interativos · Otimizado para 3G/4G
              </p>
              <h3 className="text-xl font-bold mt-1">
                Slide {currentSlide.stepNumber} de {CLASSROOM_SLIDES.length}: {currentSlide.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => (isSpeaking ? onStopSpeak() : onSpeak(currentSlide.narrationScript))}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0047AB] text-white text-sm font-semibold hover:bg-[#003580] transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              Ouvir Explicação do Professor
            </button>
          </div>

          {currentSlide.imageUrl && (
            <div className="w-full h-64 bg-slate-100 overflow-hidden">
              <img
                src={currentSlide.imageUrl}
                alt={currentSlide.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="p-6 md:p-8 space-y-5">
            <p className="text-lg leading-relaxed font-medium">{currentSlide.summary}</p>
            <ul className={`space-y-3 text-base leading-relaxed ${mutedText}`}>
              {currentSlide.keyPoints.map((pt) => (
                <li key={pt} className="p-3 rounded-xl bg-slate-50/80 text-slate-900 border border-slate-200/80">
                  {pt}
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                  disabled={slideIndex === 0}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                    highContrast ? 'border-slate-600 text-white' : 'border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <ChevronLeft className="w-4 h-4" /> Anterior
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSlideIndex((i) => Math.min(CLASSROOM_SLIDES.length - 1, i + 1))
                  }
                  disabled={slideIndex === CLASSROOM_SLIDES.length - 1}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                    highContrast ? 'border-slate-600 text-white' : 'border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  Próximo <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onCompleteLesson(currentSlide.stepNumber);
                  onSpeak(`Módulo ${currentSlide.stepNumber} registado como concluído na sua frequência!`);
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Marcar Aula como Concluída ({profile.completedLessonsCount} feitas)
              </button>
            </div>
          </div>
        </div>

        {/* CENA 3.2C: Tutoria 24h por Voz ou Texto */}
        <div className={`lg:col-span-5 rounded-2xl p-6 md:p-8 flex flex-col gap-5 ${cardSurface}`}>
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              <MessageSquare className="w-5 h-5 text-[#0047AB]" />
              <div>
                <h3 className="text-lg font-bold">Tutoria 24h por Voz ou Texto</h3>
                <p className={`text-xs ${mutedText}`}>
                  Fala pausada adaptada para {profile.age} anos
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-4 rounded-xl text-sm md:text-base leading-relaxed ${
                  m.role === 'professor'
                    ? 'bg-blue-50 text-slate-900 border border-blue-200'
                    : 'bg-[#0047AB] text-white ml-6'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1 text-xs font-semibold opacity-80">
                  <span>{m.role === 'professor' ? 'Professor de IA' : profile.fullName || 'Você'}</span>
                  {m.role === 'professor' && (
                    <button
                      type="button"
                      onClick={() => onSpeak(m.text)}
                      className="inline-flex items-center gap-1 text-[#0047AB] hover:underline cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" /> Ouvir
                    </button>
                  )}
                </div>
                <p>{m.text}</p>
              </div>
            ))}
            {(tutorLoading || transcribing) && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-[#0047AB] flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                {transcribing ? 'A transcrever a sua voz...' : 'O Professor de IA está a preparar a explicação...'}
              </div>
            )}
          </div>

          {tutorError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs">
              {tutorError}
            </div>
          )}

          {/* Quick prompts for older adults */}
          <div className="flex flex-wrap gap-2">
            {[
              'Explique devagar o passo do multímetro',
              'Como faço a soma automática na folha?',
              'O que fazer se o botão ficar vermelho?',
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendQuestionToTutor(q)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  highContrast
                    ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleToggleMic}
              className={`min-h-[48px] min-w-[48px] px-3 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                recording
                  ? 'bg-red-600 text-white'
                  : 'bg-blue-50 text-[#0047AB] border border-blue-200 hover:bg-blue-100'
              }`}
              aria-label={recording ? 'Parar gravação de voz' : 'Perguntar falando ao microfone'}
            >
              {recording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span className="hidden sm:inline">{recording ? 'Enviar Voz' : 'Falar'}</span>
            </button>

            <input
              type="text"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void sendQuestionToTutor(questionInput);
              }}
              placeholder="Escreva ou toque em Falar..."
              className={`flex-1 min-h-[48px] px-4 py-2.5 rounded-xl border text-base focus:outline-none focus:ring-2 focus:ring-[#0047AB] ${inputSurface}`}
            />

            <button
              type="button"
              onClick={() => void sendQuestionToTutor(questionInput)}
              disabled={tutorLoading || !questionInput.trim()}
              className="min-h-[48px] px-4 rounded-xl bg-[#0047AB] text-white font-semibold hover:bg-[#003580] transition-colors inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              aria-label="Enviar pergunta"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* CENA 3.2B: Aulas em Vídeo (Screen Shot / Gravação de Tela Passo a Passo) */}
      <section className={`rounded-2xl p-6 md:p-8 space-y-6 ${cardSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <MonitorPlay className="w-6 h-6 text-[#0047AB]" />
            <div>
              <p className="text-xs font-semibold text-[#0047AB]">
                Aulas em Vídeo · Gravação de Tela Passo a Passo (3 a 7 min)
              </p>
              <h3 className="text-xl font-bold">
                Demonstração Prática: Painel Elétrico Industrial e Planilha de Turno
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDemoPlaying((p) => !p);
                if (!demoPlaying) onSpeak(currentDemo.instruction);
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0047AB] text-white text-sm font-semibold hover:bg-[#003580] transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              {demoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {demoPlaying ? 'Pausar Demonstração' : 'Reproduzir Passo a Passo'}
            </button>
            <button
              type="button"
              onClick={() => onSpeak(`${currentDemo.title}. ${currentDemo.instruction}`)}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
                highContrast ? 'border-slate-600 text-white' : 'border-slate-300 text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Volume2 className="w-4 h-4 text-[#0047AB]" />
              Narrar Passo
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Interactive simulated industrial & software screen */}
          <div className="lg:col-span-8 relative rounded-xl bg-slate-950 text-white p-6 min-h-[300px] border border-slate-800 overflow-hidden flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400 border-b border-slate-800 pb-3">
              <span>SIMULADOR DE TELA · BLUEWHITE INDUSTRIAL OS</span>
              <span>{currentDemo.timeLabel}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-6">
              <div
                className={`p-4 rounded-xl border ${
                  demoIndex === 0 ? 'border-sky-400 bg-slate-900' : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <p className="text-xs text-slate-400">Multímetro Digital</p>
                <p className="text-2xl font-mono font-bold text-sky-400 mt-1 tabular-nums">
                  {currentDemo.panelReading}
                </p>
                <p className="text-xs text-slate-400 mt-2">Escala: 600V AC · Segurança LOTO</p>
              </div>

              <div
                className={`p-4 rounded-xl border ${
                  demoIndex === 1 ? 'border-emerald-400 bg-slate-900' : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <p className="text-xs text-slate-400">Módulo PLC · Linha B</p>
                <p className="text-lg font-bold text-emerald-400 mt-1">
                  ESTADO: OPERACIONAL
                </p>
                <p className="text-xs text-slate-400 mt-2">Relé Térmico: Armado · 380V Trifásico</p>
              </div>
            </div>

            <div
              className={`p-4 rounded-xl border flex items-center justify-between ${
                demoIndex === 2 ? 'border-amber-400 bg-slate-900' : 'border-slate-800 bg-slate-900/60'
              }`}
            >
              <div>
                <p className="text-xs text-slate-400">Planilha de Turno · Coluna B</p>
                <p className="text-sm font-mono mt-1">Leitura: 230.4 V · Operador: {profile.fullName || 'Aluno'}</p>
              </div>
              <span className="px-3 py-1.5 rounded-lg bg-[#0047AB] text-xs font-semibold">
                Gravar Registo do Dia
              </span>
            </div>

            {/* Animated Instructional Pointer Arrow */}
            <div
              className="absolute pointer-events-none transition-all duration-700 ease-out flex items-center gap-1.5 bg-amber-400 text-slate-950 px-3 py-1.5 rounded-lg text-xs font-bold shadow-lg"
              style={{
                left: `${currentDemo.cursorX}%`,
                top: `${currentDemo.cursorY}%`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <MousePointer2 className="w-4 h-4" />
              <span>{currentDemo.highlightLabel}</span>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-3">
            {SCREEN_DEMO_STEPS.map((step, idx) => {
              const active = idx === demoIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    setDemoIndex(idx);
                    setDemoPlaying(false);
                    onSpeak(`${step.title}. ${step.instruction}`);
                  }}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0047AB] bg-blue-50 text-slate-900'
                      : highContrast
                        ? 'border-slate-700 text-white hover:bg-slate-800'
                        : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-mono text-[#0047AB] font-semibold">
                    {step.timeLabel}
                  </div>
                  <div className="font-bold text-sm mt-1">{step.title}</div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{step.instruction}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
