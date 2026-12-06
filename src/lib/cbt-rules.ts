export type OptionKey = 'A' | 'B' | 'C' | 'D' | 'E';

export interface GradeableQuestion {
  id: string;
  correctAnswer: OptionKey;
  scoreWeight: number;
}

export interface StudentAnswerInput {
  questionId: string;
  selectedOption: OptionKey | '' | null;
  isDoubtful?: boolean;
}

export type PassingStatus = 'Lulus' | 'Belum Lulus' | 'Dicurigai Curang';

export interface ExamScoreSummary {
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalEmpty: number;
  finalScore: number;
  passingStatus: PassingStatus;
}

export function calculateExamScore(
  questions: GradeableQuestion[],
  answers: StudentAnswerInput[],
  passingScore: number,
  disqualified = false
): ExamScoreSummary {
  const answerMap = new Map<string, OptionKey | ''>();
  for (const ans of answers) {
    answerMap.set(ans.questionId, ans.selectedOption ?? '');
  }

  let totalCorrect = 0;
  let totalWrong = 0;
  let totalEmpty = 0;
  let totalWeight = 0;
  let earnedWeight = 0;

  for (const q of questions) {
    const weight = q.scoreWeight > 0 ? q.scoreWeight : 1;
    totalWeight += weight;
    const selected = answerMap.get(q.id) ?? '';

    if (!selected) {
      totalEmpty += 1;
    } else if (selected === q.correctAnswer) {
      totalCorrect += 1;
      earnedWeight += weight;
    } else {
      totalWrong += 1;
    }
  }

  const rawScore = totalWeight > 0 ? (earnedWeight / totalWeight) * 100 : 0;
  const finalScore = Math.round(rawScore * 100) / 100;

  let passingStatus: PassingStatus;
  if (disqualified) {
    passingStatus = 'Dicurigai Curang';
  } else if (finalScore >= passingScore) {
    passingStatus = 'Lulus';
  } else {
    passingStatus = 'Belum Lulus';
  }

  return {
    totalQuestions: questions.length,
    totalCorrect,
    totalWrong,
    totalEmpty,
    finalScore,
    passingStatus,
  };
}

export interface ViolationEvalInput {
  currentCount: number;
  awaySeconds: number;
  thresholdSeconds?: number;
  maxTolerance?: number;
}

export interface ViolationEvalResult {
  triggered: boolean;
  newCount: number;
  shouldForceSubmit: boolean;
  message: string;
}

export function evaluateViolationEvent({
  currentCount,
  awaySeconds,
  thresholdSeconds = 5,
  maxTolerance = 2,
}: ViolationEvalInput): ViolationEvalResult {
  if (awaySeconds < thresholdSeconds) {
    return {
      triggered: false,
      newCount: currentCount,
      shouldForceSubmit: false,
      message: '',
    };
  }

  const newCount = currentCount + 1;
  const roundedSeconds = Math.max(thresholdSeconds, Math.round(awaySeconds));

  if (newCount > maxTolerance) {
    return {
      triggered: true,
      newCount,
      shouldForceSubmit: true,
      message: `Pelanggaran ke-${newCount} terdeteksi (${roundedSeconds} detik di luar layar ujian). Batas toleransi terlampaui; ujian diakhiri otomatis dan ditandai Dicurigai Curang.`,
    };
  }

  return {
    triggered: true,
    newCount,
    shouldForceSubmit: false,
    message: `Sistem mendeteksi Anda meninggalkan halaman ujian selama ${roundedSeconds} detik. Jika terjadi untuk kedua kalinya, maka ujian dapat diakhiri otomatis.`,
  };
}

function xorshift32(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0 || 123456789;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function deterministicShuffle<T>(items: T[], seed: string): T[] {
  const copy = [...items];
  const rand = xorshift32(seed);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export interface MathSegment {
  type: 'text' | 'inline' | 'block';
  content: string;
}

export function parseKaTeXSegments(input: string): MathSegment[] {
  if (!input) return [];
  const segments: MathSegment[] = [];
  const pattern = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: input.slice(lastIndex, match.index),
      });
    }
    if (match[1] !== undefined) {
      segments.push({
        type: 'block',
        content: match[1].trim(),
      });
    } else if (match[2] !== undefined) {
      segments.push({
        type: 'inline',
        content: match[2].trim(),
      });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      type: 'text',
      content: input.slice(lastIndex),
    });
  }

  return segments;
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeRemainingSeconds(
  startTimeIso: string,
  durationMinutes: number,
  nowMs = Date.now()
): number {
  const startMs = Date.parse(startTimeIso);
  if (Number.isNaN(startMs)) {
    return durationMinutes * 60;
  }
  const endMs = startMs + durationMinutes * 60 * 1000;
  return Math.max(0, Math.floor((endMs - nowMs) / 1000));
}
