import React, { useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Volume2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { DAILY_QUIZ_QUESTIONS, WEEKLY_EXAM_QUESTIONS } from '../data/curriculum';
import type { AlertType, AssessmentRecord, GradedFeedback, StudentProfile } from '../types';

interface RoutineSceneProps {
  profile: StudentProfile;
  highContrast: boolean;
  assessments: AssessmentRecord[];
  sentAlertTypesToday: AlertType[];
  onDispatchAlert: (
    alertType: AlertType,
    message: string,
  ) => Promise<{ dispatched: boolean; alreadySentToday: boolean; notice: string }>;
  onSpeak: (text: string) => void;
  onAssessmentGraded: (record: AssessmentRecord, newAverage: number, attendanceBoost: number) => void;
  onGoToCertificate: () => void;
}

export const RoutineScene: React.FC<RoutineSceneProps> = ({
  profile,
  highContrast,
  assessments,
  sentAlertTypesToday,
  onDispatchAlert,
  onSpeak,
  onAssessmentGraded,
  onGoToCertificate,
}) => {
  const [mode, setMode] = useState<'daily' | 'weekly_exam'>('daily');
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [grading, setGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [latestFeedback, setLatestFeedback] = useState<GradedFeedback | null>(null);
  const [previewedAlert, setPreviewedAlert] = useState<string | null>(null);
  const [dispatchingAlert, setDispatchingAlert] = useState<AlertType | null>(null);

  const questions = mode === 'daily' ? DAILY_QUIZ_QUESTIONS : WEEKLY_EXAM_QUESTIONS;

  const cardSurface = highContrast
    ? 'bg-slate-900 border border-slate-700 text-white'
    : 'bg-white border border-slate-200 text-slate-900';
  const mutedText = highContrast ? 'text-slate-300' : 'text-slate-600';

  const schedule: Array<{
    alertType: AlertType;
    time: string;
    label: string;
    trigger: string;
    msg: string;
  }> = [
    {
      alertType: 'morning_0730',
      time: '07:30',
      label: 'Alerta Matinal (Push + WhatsApp)',
      trigger: 'Disparo automático para alunos ativos',
      msg: `Bom dia, ${profile.fullName || 'Aluno'}! Sua aula de hoje já está liberada. Duração: 15 minutos. Estude agora e mantenha sua frequência!`,
    },
    {
      alertType: 'followup_1400',
      time: '14:00',
      label: 'Alerta de Acompanhamento',
      trigger: 'Enviado se ainda não abriu a aula do dia',
      msg: `Olá ${profile.fullName || 'Aluno'}, vimos que você ainda não acessou a aula de hoje. Preparamos o resumo em slides para você ler rápido no celular.`,
    },
    {
      alertType: 'daily_quiz_1900',
      time: '19:00',
      label: 'Tarefa e Teste Diário (até 22:00)',
      trigger: '3 questões práticas de fixação',
      msg: `Hora da avaliação diária! Responda às 3 questões práticas de hoje até às 22:00 para somar pontos no seu Certificado.`,
    },
    {
      alertType: 'weekly_exam_fri',
      time: 'Sexta · 18:00',
      label: 'Prova Semanal / Prática',
      trigger: 'Corrigida automaticamente pela IA com feedback individual',
      msg: `A Prova Prática Semanal da BLUEWHITE School está aberta! Responda com calma e receba a correção detalhada do seu Professor de IA.`,
    },
  ];

  const handleSubmitAssessment = async () => {
    setGradeError(null);
    const unanswered = questions.some((q) => selectedAnswers[q.id] === undefined);
    if (unanswered) {
      setGradeError('Por favor responda a todas as questões antes de enviar para correção.');
      return;
    }

    setGrading(true);
    try {
      const items = questions.map((q, index) => {
        const chosenIdx = selectedAnswers[q.id];
        return {
          questionIndex: index,
          question: q.question,
          studentAnswer: q.options[chosenIdx],
          correctAnswer: q.options[q.correctIndex],
        };
      });

      const res = await fetch('/api/ai/grade-exam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: profile.fullName,
          courseName: profile.planName,
          examTitle: mode === 'daily' ? 'Tarefa Diária (19:00)' : 'Prova Semanal Prática (Sexta 18:00)',
          items,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível corrigir a avaliação.');
      }

      const graded = data as GradedFeedback;
      setLatestFeedback(graded);

      const newRecord: AssessmentRecord = {
        id: `assess-${Date.now()}`,
        title: mode === 'daily' ? 'Tarefa Diária (3 Questões)' : 'Prova Semanal Prática',
        type: mode,
        score: Math.round(graded.scorePercent),
        feedback: graded.overallFeedback,
        createdAt: new Date().toISOString(),
      };

      const totalScores = [...assessments.map((a) => a.score), newRecord.score];
      const updatedAverage = Math.round(
        totalScores.reduce((acc, s) => acc + s, 0) / totalScores.length,
      );

      onAssessmentGraded(newRecord, updatedAverage, mode === 'daily' ? 4 : 6);
      onSpeak(
        `Correção concluída! A sua nota foi ${graded.gradeValores} valores, equivalente a ${graded.scorePercent} por cento. ${graded.overallFeedback}`,
      );
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : 'Erro ao corrigir avaliação.');
    } finally {
      setGrading(false);
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-sm font-semibold text-[#0047AB]">04. Rotina Diária (Segunda a Sábado)</p>
          <h2 className="text-2xl md:text-3xl font-bold mt-1">Alertas Automáticos e Avaliações Corrigidas por IA</h2>
        </div>
        <div className="flex items-center gap-6 text-sm font-mono tabular-nums">
          <span>Frequência: <strong>{profile.attendanceRate}%</strong></span>
          <span>Média Geral: <strong>{profile.examAverage}% ({(profile.examAverage / 5).toFixed(1)} val.)</strong></span>
        </div>
      </div>

      {/* Cronograma de Alertas */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {schedule.map((slot) => {
          const alreadySent = sentAlertTypesToday.includes(slot.alertType);
          return (
            <div key={slot.time} className={`rounded-2xl p-5 flex flex-col justify-between gap-4 ${cardSurface}`}>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#0047AB]">
                  <span className="font-mono">{slot.time}</span>
                  <CalendarClock className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold">{slot.label}</h3>
                <p className={`text-xs ${mutedText}`}>{slot.trigger}</p>
                <p className="text-sm leading-relaxed pt-2 border-t border-slate-200/80">
                  “{slot.msg}”
                </p>
              </div>
              <button
                type="button"
                disabled={dispatchingAlert === slot.alertType}
                onClick={async () => {
                  setDispatchingAlert(slot.alertType);
                  try {
                    const result = await onDispatchAlert(slot.alertType, slot.msg);
                    setPreviewedAlert(`${slot.time} (${result.notice}) — ${slot.msg}`);
                    if (result.dispatched) {
                      onSpeak(slot.msg);
                    }
                  } finally {
                    setDispatchingAlert(null);
                  }
                }}
                className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  alreadySent
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : highContrast
                      ? 'border-slate-600 text-white hover:bg-slate-800'
                      : 'border-slate-200 text-slate-800 hover:bg-slate-50'
                }`}
              >
                {dispatchingAlert === slot.alertType ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : alreadySent ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Bell className="w-3.5 h-3.5 text-[#0047AB]" />
                )}
                {alreadySent ? 'Enviado Hoje (Idempotente)' : 'Disparar Alerta + Voz'}
              </button>
            </div>
          );
        })}
      </div>

      {previewedAlert && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-slate-900 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm">
            <Bell className="w-5 h-5 text-[#0047AB] shrink-0" />
            <span>
              <strong>Notificação WhatsApp / Push disparada:</strong> {previewedAlert}
            </span>
          </div>
        </div>
      )}

      {/* Tarefa Diária e Prova Semanal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className={`lg:col-span-7 rounded-2xl p-6 md:p-8 space-y-6 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('daily');
                  setSelectedAnswers({});
                  setLatestFeedback(null);
                }}
                className={`px-4 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === 'daily' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tarefa Diária (19:00)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('weekly_exam');
                  setSelectedAnswers({});
                  setLatestFeedback(null);
                }}
                className={`px-4 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === 'weekly_exam' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Prova Semanal (Sexta 18:00)
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onSpeak(
                  questions
                    .map((q, idx) => `Questão ${idx + 1}: ${q.question}`)
                    .join(' '),
                )
              }
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Volume2 className="w-4 h-4 text-[#0047AB]" />
              Ouvir Questões
            </button>
          </div>

          <div className="space-y-6">
            {questions.map((q, qIdx) => (
              <div key={q.id} className="space-y-3 pb-5 border-b border-slate-200 last:border-b-0">
                <p className="text-base md:text-lg font-bold">
                  {qIdx + 1}. {q.question}
                </p>
                <div className="space-y-2">
                  {q.options.map((opt, optIdx) => {
                    const checked = selectedAnswers[q.id] === optIdx;
                    return (
                      <label
                        key={opt}
                        className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'border-[#0047AB] bg-blue-50 text-slate-900'
                            : highContrast
                              ? 'border-slate-700 hover:bg-slate-800'
                              : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name={q.id}
                          checked={checked}
                          onChange={() =>
                            setSelectedAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                          }
                          className="mt-1 w-4 h-4 accent-[#0047AB]"
                        />
                        <span className="text-sm md:text-base">{opt}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {gradeError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{gradeError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleSubmitAssessment}
            disabled={grading}
            className="w-full min-h-[54px] px-6 py-3.5 rounded-xl bg-[#0047AB] text-white font-bold text-base hover:bg-[#003580] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {grading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Professor de IA a corrigir e gerar feedback...
              </>
            ) : (
              <>
                <ClipboardCheck className="w-5 h-5" />
                Enviar para Correção Automática por IA
              </>
            )}
          </button>
        </div>

        {/* Feedback Individual e Histórico */}
        <div className={`lg:col-span-5 rounded-2xl p-6 md:p-8 space-y-6 ${cardSurface}`}>
          <h3 className="text-xl font-bold">Correção Individual e Histórico</h3>

          {latestFeedback ? (
            <div className="space-y-4">
              <div
                className={`p-5 rounded-xl border ${
                  latestFeedback.passed
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-lg">
                  <span>{latestFeedback.passed ? 'Aprovado na Avaliação' : 'Necessita Revisão'}</span>
                  <span className="font-mono tabular-nums">
                    {latestFeedback.scorePercent}% ({latestFeedback.gradeValores.toFixed(1)} valores)
                  </span>
                </div>
                <p className="text-sm mt-2 leading-relaxed">{latestFeedback.overallFeedback}</p>
              </div>

              <div className="space-y-2">
                {latestFeedback.questionFeedbacks.map((qf) => (
                  <div
                    key={qf.questionIndex}
                    className="p-3 rounded-xl border border-slate-200 text-sm bg-slate-50 text-slate-900"
                  >
                    <p className="font-semibold">
                      Questão {qf.questionIndex + 1}:{' '}
                      <span className={qf.correct ? 'text-emerald-700' : 'text-amber-700'}>
                        {qf.correct ? 'Correta' : 'Ponto de Melhoria'}
                      </span>
                    </p>
                    <p className="text-slate-600 mt-1">{qf.explanation}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className={`p-5 rounded-xl border border-dashed border-slate-300 text-sm ${mutedText}`}>
              Responda às questões ao lado para receber a nota em valores (0–20) e a explicação personalizada do Professor de IA.
            </div>
          )}

          {assessments.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-slate-200">
              <h4 className="text-sm font-bold">Avaliações Registadas ({assessments.length})</h4>
              <div className="space-y-2">
                {assessments.slice(-4).reverse().map((a) => (
                  <div key={a.id} className="p-3 rounded-xl border border-slate-200 text-sm flex items-center justify-between gap-2">
                    <span className="font-medium truncate">{a.title}</span>
                    <span className="font-mono font-bold text-[#0047AB] shrink-0 tabular-nums">
                      {a.score}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onGoToCertificate}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Ver Regra de Aprovação e Certificado
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
