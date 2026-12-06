import type { OptionKey, PassingStatus } from '../lib/cbt-rules';

export interface InstitutionSettings {
  id: string;
  schoolName: string;
  logoUrl: string;
  academicYear: string;
  examEventName: string;
  passingScore: number;
  updatedAt: string;
}

export interface PublicExamItem {
  id: string;
  title: string;
  subjectName: string;
  durationMinutes: number;
  examDate: string;
  isActive: boolean;
  randomizeQuestions: boolean;
  questionCount: number;
}

export interface StudentQuestion {
  id: string;
  examId: string;
  questionNumber: number;
  questionText: string;
  imageUrl: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  optionAImage: string;
  optionBImage: string;
  optionCImage: string;
  optionDImage: string;
  optionEImage: string;
  scoreWeight: number;
}

export interface AdminQuestion extends StudentQuestion {
  correctAnswer: OptionKey;
}

export interface ParticipantRecord {
  id: string;
  examNumber: string;
  fullName: string;
  className: string;
  nisn: string;
  isActive: boolean;
  createdAt: string;
}

export interface StudentAnswerState {
  questionId: string;
  selectedOption: OptionKey | '';
  isDoubtful: boolean;
  updatedAt: string;
}

export interface StudentSessionPayload {
  token: string;
  session: {
    id: string;
    examId: string;
    participantId: string;
    startTime: string;
    remainingSeconds: number;
    violationsCount: number;
    isCompleted: boolean;
    status: 'in_progress' | 'completed' | 'disqualified';
  };
  participant: ParticipantRecord;
  exam: PublicExamItem;
  settings: InstitutionSettings;
  questions: StudentQuestion[];
  answers: StudentAnswerState[];
}

export interface ExamResultSummary {
  id: string;
  examId: string;
  examTitle: string;
  subjectName: string;
  participantId: string;
  examNumber: string;
  fullName: string;
  className: string;
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalEmpty: number;
  finalScore: number;
  passingStatus: PassingStatus;
  violationsCount: number;
  completedAt: string;
}

export interface AdminSessionOverview {
  id: string;
  examId: string;
  examTitle: string;
  subjectName: string;
  participantId: string;
  examNumber: string;
  fullName: string;
  className: string;
  startTime: string;
  endTime: string | null;
  remainingSeconds: number;
  isCompleted: boolean;
  violationsCount: number;
  status: 'in_progress' | 'completed' | 'disqualified';
  answeredCount: number;
}

export interface AdminOverviewResponse {
  settings: InstitutionSettings;
  exams: PublicExamItem[];
  participants: ParticipantRecord[];
  results: ExamResultSummary[];
  sessions: AdminSessionOverview[];
  stats: {
    totalParticipants: number;
    totalCompleted: number;
    totalNotStarted: number;
    averageScore: number;
    flaggedCount: number;
  };
}

export interface SupabaseConfigResponse {
  source: 'env' | 'database' | 'unconfigured';
  supabaseUrl: string;
  hasAnonKey: boolean;
  anonKeyMasked: string;
  hasServiceRoleKey: boolean;
  serviceRoleKeyMasked: string;
  storageBucket: string;
  autoSync: boolean;
  lastTestedAt: string;
  lastTestStatus: string;
}

export interface SupabaseTableCheck {
  table: string;
  status: 'ready' | 'missing' | 'rls_blocked' | 'error';
  detail: string;
}

export interface SupabaseTestResult {
  ok: boolean;
  message: string;
  httpStatus?: number;
  storageStatus: 'ready' | 'missing' | 'unchecked';
  tables: SupabaseTableCheck[];
  testedAt: string;
}

export interface SupabaseSyncResult {
  ok: boolean;
  message: string;
  counts: Record<string, number>;
  syncedAt: string;
}

