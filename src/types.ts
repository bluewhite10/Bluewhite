export type SceneKey = 'inscricao' | 'sala' | 'rotina' | 'certificado' | 'empregos';

export type FontScale = 'standard' | 'comfort' | 'senior';

export type PlanId = 'central' | 'rapido' | 'tecnico' | 'faculdade';

export type PaymentMethod = 'mpesa' | 'emola' | 'card' | 'paypal';

export type PaymentStatus = 'PENDENTE' | 'ATIVO';

export type DocType = 'BI' | 'DIRE' | 'Passaporte';

export type AlertType =
  | 'morning_0730'
  | 'followup_1400'
  | 'daily_quiz_1900'
  | 'weekly_exam_fri';

export interface AlertLogRecord {
  id: string;
  alertType: AlertType;
  dateKey: string;
  createdAt: string;
}

export interface CoursePlan {
  id: PlanId;
  code: string;
  name: string;
  duration: string;
  priceMtLabel: string;
  priceUsdLabel?: string;
  requiresSchoolCert: boolean;
  summary: string;
  deliverables: string[];
  specialty: string;
  workloadHours: number;
}

export interface StudentProfile {
  uid: string;
  fullName: string;
  birthDate: string;
  age: number;
  phone: string;
  email: string;
  consentAccepted: boolean;
  consentTimestamp?: string;
  lat: number;
  lng: number;
  bairro: string;
  distrito: string;
  provincia: string;
  docType: DocType;
  docNumber: string;
  ocrVerified: boolean;
  ocrNotes: string;
  hasSchoolCert: boolean;
  planId: PlanId;
  planName: string;
  monthlyFeeLabel: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentPaidUpToDate: boolean;
  transactionRef?: string;
  paymentReceiptSig?: string;
  paymentConfirmedAt?: string;
  attendanceRate: number;
  examAverage: number;
  completedLessonsCount: number;
  certificateCode?: string;
}

export interface SlideItem {
  id: string;
  stepNumber: number;
  title: string;
  summary: string;
  keyPoints: string[];
  imageUrl?: string;
  narrationScript: string;
}

export interface ScreenDemoStep {
  id: string;
  timeLabel: string;
  title: string;
  instruction: string;
  cursorX: number;
  cursorY: number;
  highlightLabel: string;
  panelReading: string;
}

export interface AssessmentQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
}

export interface GradedFeedback {
  scorePercent: number;
  gradeValores: number;
  passed: boolean;
  overallFeedback: string;
  questionFeedbacks: Array<{
    questionIndex: number;
    correct: boolean;
    explanation: string;
  }>;
}

export interface AssessmentRecord {
  id: string;
  title: string;
  type: 'daily' | 'weekly_exam';
  score: number;
  feedback: string;
  createdAt: string;
}

export interface PublicCertificate {
  certificateCode: string;
  studentUid: string;
  studentName: string;
  docMasked: string;
  courseName: string;
  workloadHours: number;
  finalScore: number;
  attendanceRate: number;
  provincia: string;
  distrito: string;
  bairro: string;
  issuedAt: string;
}

export interface TalentCandidate {
  uid: string;
  displayName: string;
  planId: PlanId;
  specialty: string;
  bairro: string;
  distrito: string;
  provincia: string;
  lat: number;
  lng: number;
  examAverage: number;
  attendanceRate: number;
  certified: boolean;
  certificateCode?: string;
}

export interface IndustryPartner {
  id: string;
  name: string;
  sector: string;
  roleNeeded: string;
  targetPlanId: PlanId;
  bairro: string;
  distrito: string;
  provincia: string;
  lat: number;
  lng: number;
}

export interface JobMatchAlert {
  id: string;
  studentUid: string;
  companyName: string;
  roleTitle: string;
  distanceKm: number;
  interviewDate: string;
  status: 'AGENDADA' | 'ACEITA';
  bairro?: string;
  createdAt: string;
}
