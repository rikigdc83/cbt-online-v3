import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { db } from './src/db/sqlite.ts';
import {
  calculateExamScore,
  computeRemainingSeconds,
  deterministicShuffle,
  OptionKey,
} from './src/lib/cbt-rules.ts';
import {
  maskSecretKey,
  validateBucketName,
  validateSupabaseUrl,
} from './src/lib/supabase-validator.ts';

dotenv.config();

const app = express();
const PORT = 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.use(express.json({ limit: '5mb' }));

// Serve uploaded question/logo images safely with confinement check
app.get('/uploads/:filename', (req, res) => {
  const raw = String(req.params.filename || '');
  if (!/^[a-zA-Z0-9._-]+$/.test(raw)) {
    return res.status(400).json({ error: 'Nama file tidak valid.' });
  }
  const resolved = path.resolve(UPLOAD_DIR, raw);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'Berkas tidak ditemukan.' });
  }
  return res.sendFile(resolved);
});

// Helper: HMAC-SHA256 Token Sign/Verify
interface TokenPayload {
  role: 'admin' | 'student';
  sessionId?: string;
  exp: number;
}

function signToken(payload: TokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPinHash(pin: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(pin, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  return derived.length === storedBuf.length && crypto.timingSafeEqual(derived, storedBuf);
}

interface AuthedRequest extends Request {
  tokenPayload?: TokenPayload;
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Akses proktor memerlukan autentikasi.' });
  }
  const payload = verifyToken(auth.slice(7));
  if (!payload || payload.role !== 'admin') {
    return res.status(401).json({ error: 'Sesi admin tidak valid atau telah berakhir.' });
  }
  req.tokenPayload = payload;
  next();
}

function requireStudent(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Sesi peserta tidak ditemukan.' });
  }
  const payload = verifyToken(auth.slice(7));
  if (!payload || payload.role !== 'student' || !payload.sessionId) {
    return res.status(401).json({ error: 'Token sesi ujian tidak valid.' });
  }
  req.tokenPayload = payload;
  next();
}

function getSafeSettings() {
  const row = db
    .prepare(
      'SELECT id, school_name, logo_url, academic_year, exam_event_name, passing_score, updated_at FROM institution_settings WHERE id = ?'
    )
    .get('default') as Record<string, unknown>;
  return {
    id: String(row.id),
    schoolName: String(row.school_name),
    logoUrl: String(row.logo_url || ''),
    academicYear: String(row.academic_year),
    examEventName: String(row.exam_event_name),
    passingScore: Number(row.passing_score),
    updatedAt: String(row.updated_at),
  };
}

function sanitizeImageUrl(url: string | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/images/') || trimmed.startsWith('/uploads/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

// ─── Public Bootstrap (No PII, No Answer Keys) ─────────────────────────────
app.get('/api/public/bootstrap', (_req, res) => {
  const settings = getSafeSettings();
  const exams = db
    .prepare(`
      SELECT e.id, e.title, e.subject_name, e.duration_minutes, e.exam_date, e.is_active, e.randomize_questions,
             (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count
      FROM exams e
      WHERE e.is_active = 1
      ORDER BY e.exam_date ASC, e.title ASC
    `)
    .all() as Array<Record<string, unknown>>;

  res.json({
    settings,
    exams: exams.map((e) => ({
      id: String(e.id),
      title: String(e.title),
      subjectName: String(e.subject_name),
      durationMinutes: Number(e.duration_minutes),
      examDate: String(e.exam_date),
      isActive: Boolean(e.is_active),
      randomizeQuestions: Boolean(e.randomize_questions),
      questionCount: Number(e.question_count),
    })),
  });
});

// ─── Student Lookup, Login & Exam Session API ───────────────────────────────
app.get('/api/student/lookup', (req, res) => {
  const rawExamNumber = typeof req.query.examNumber === 'string' ? req.query.examNumber.trim() : '';
  if (!rawExamNumber || rawExamNumber.length > 64) {
    return res.json({
      found: false,
      message: 'Data Nomor Ujian Tidak Terdaftar',
    });
  }

  const participant = db
    .prepare(
      `SELECT exam_number, full_name, class_name
       FROM participants
       WHERE LOWER(TRIM(exam_number)) = LOWER(?) AND is_active = 1`
    )
    .get(rawExamNumber) as Record<string, unknown> | undefined;

  if (!participant) {
    return res.json({
      found: false,
      message: 'Data Nomor Ujian Tidak Terdaftar',
    });
  }

  return res.json({
    found: true,
    examNumber: String(participant.exam_number),
    fullName: String(participant.full_name),
    className: String(participant.class_name),
  });
});

const studentLoginSchema = z.object({
  examNumber: z.string().trim().min(1).max(64),
  fullName: z.string().trim().min(1).max(160),
  examId: z.string().trim().min(1).max(128),
});

app.post('/api/student/login', (req, res) => {
  const parsed = studentLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Mohon lengkapi Nomor Peserta, Nama Peserta, dan Pilihan Ujian.',
    });
  }

  const { examNumber, fullName, examId } = parsed.data;

  const participant = db
    .prepare(
      `SELECT id, exam_number, full_name, class_name, nisn, is_active, created_at
       FROM participants
       WHERE LOWER(TRIM(exam_number)) = LOWER(?) AND is_active = 1`
    )
    .get(examNumber) as Record<string, unknown> | undefined;

  if (
    !participant ||
    String(participant.full_name).trim().toLowerCase() !== fullName.trim().toLowerCase()
  ) {
    return res.status(404).json({
      code: 'NOT_FOUND',
      title: 'Data tidak ditemukan',
      message: 'Data tidak ditemukan - No Peserta & tidak ada di Database',
    });
  }

  const examRow = db
    .prepare(
      `SELECT e.id, e.title, e.subject_name, e.duration_minutes, e.exam_date, e.is_active, e.randomize_questions,
              (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count
       FROM exams e WHERE e.id = ? AND e.is_active = 1`
    )
    .get(examId) as Record<string, unknown> | undefined;

  if (!examRow) {
    return res.status(404).json({
      code: 'EXAM_INACTIVE',
      title: 'Ujian Tidak Aktif',
      message: 'Mata pelajaran ujian yang dipilih tidak aktif atau tidak ditemukan.',
    });
  }

  const participantId = String(participant.id);

  // Check existing session or completed status
  let sessionRow = db
    .prepare(
      `SELECT id, exam_id, participant_id, start_time, end_time, remaining_seconds, is_completed, violations_count, status
       FROM exam_sessions WHERE exam_id = ? AND participant_id = ?`
    )
    .get(examId, participantId) as Record<string, unknown> | undefined;

  if (sessionRow && Number(sessionRow.is_completed) === 1) {
    return res.status(409).json({
      code: 'ALREADY_COMPLETED',
      title: 'Sudah Ujian',
      message: 'Maaf Anda sudah mengikuti ujian ini. Jika ingin mengulang, silakan hubungi admin',
    });
  }

  const nowIso = new Date().toISOString();
  const durationMinutes = Number(examRow.duration_minutes);

  if (!sessionRow) {
    const newSessionId = crypto.randomUUID();
    const initialRemaining = durationMinutes * 60;
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').slice(0, 64);

    db.prepare(`
      INSERT INTO exam_sessions (id, exam_id, participant_id, start_time, remaining_seconds, is_completed, violations_count, status, ip_address)
      VALUES (?, ?, ?, ?, ?, 0, 0, 'in_progress', ?)
    `).run(newSessionId, examId, participantId, nowIso, initialRemaining, ip);

    sessionRow = db
      .prepare('SELECT * FROM exam_sessions WHERE id = ?')
      .get(newSessionId) as Record<string, unknown>;
  }

  const sessionId = String(sessionRow.id);
  const startTimeIso = String(sessionRow.start_time);
  const remainingSeconds = computeRemainingSeconds(startTimeIso, durationMinutes, Date.now());

  db.prepare('UPDATE exam_sessions SET remaining_seconds = ? WHERE id = ?').run(
    remainingSeconds,
    sessionId
  );

  // Fetch questions WITHOUT correct_answer
  const rawQuestions = db
    .prepare(`
      SELECT id, exam_id, question_number, question_text, image_url,
             option_a, option_b, option_c, option_d, option_e,
             option_a_image, option_b_image, option_c_image, option_d_image, option_e_image,
             score_weight
      FROM questions
      WHERE exam_id = ?
      ORDER BY question_number ASC
    `)
    .all(examId) as Array<Record<string, unknown>>;

  let mappedQuestions = rawQuestions.map((q) => ({
    id: String(q.id),
    examId: String(q.exam_id),
    questionNumber: Number(q.question_number),
    questionText: String(q.question_text),
    imageUrl: String(q.image_url || ''),
    optionA: String(q.option_a),
    optionB: String(q.option_b),
    optionC: String(q.option_c),
    optionD: String(q.option_d),
    optionE: String(q.option_e),
    optionAImage: String(q.option_a_image || ''),
    optionBImage: String(q.option_b_image || ''),
    optionCImage: String(q.option_c_image || ''),
    optionDImage: String(q.option_d_image || ''),
    optionEImage: String(q.option_e_image || ''),
    scoreWeight: Number(q.score_weight),
  }));

  if (Boolean(examRow.randomize_questions)) {
    mappedQuestions = deterministicShuffle(mappedQuestions, `${participantId}:${examId}`);
  }

  const savedAnswers = db
    .prepare('SELECT question_id, selected_option, is_doubtful, updated_at FROM student_answers WHERE session_id = ?')
    .all(sessionId) as Array<Record<string, unknown>>;

  const token = signToken({
    role: 'student',
    sessionId,
    exp: Date.now() + 8 * 60 * 60 * 1000,
  });

  return res.json({
    token,
    session: {
      id: sessionId,
      examId,
      participantId,
      startTime: startTimeIso,
      remainingSeconds,
      violationsCount: Number(sessionRow.violations_count),
      isCompleted: false,
      status: String(sessionRow.status),
    },
    participant: {
      id: participantId,
      examNumber: String(participant.exam_number),
      fullName: String(participant.full_name),
      className: String(participant.class_name),
      nisn: String(participant.nisn || ''),
      isActive: Boolean(participant.is_active),
      createdAt: String(participant.created_at),
    },
    exam: {
      id: String(examRow.id),
      title: String(examRow.title),
      subjectName: String(examRow.subject_name),
      durationMinutes,
      examDate: String(examRow.exam_date),
      isActive: Boolean(examRow.is_active),
      randomizeQuestions: Boolean(examRow.randomize_questions),
      questionCount: Number(examRow.question_count),
    },
    settings: getSafeSettings(),
    questions: mappedQuestions,
    answers: savedAnswers.map((a) => ({
      questionId: String(a.question_id),
      selectedOption: String(a.selected_option || '') as OptionKey | '',
      isDoubtful: Boolean(a.is_doubtful),
      updatedAt: String(a.updated_at),
    })),
  });
});

const syncAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(128),
        selectedOption: z.enum(['', 'A', 'B', 'C', 'D', 'E']),
        isDoubtful: z.boolean(),
      })
    )
    .max(500),
});

app.post('/api/student/session/sync', requireStudent, (req: AuthedRequest, res) => {
  const sessionId = req.tokenPayload!.sessionId!;
  const parsed = syncAnswersSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Format sinkronisasi jawaban tidak valid.' });
  }

  const sess = db
    .prepare(
      `SELECT s.id, s.exam_id, s.start_time, s.is_completed, e.duration_minutes
       FROM exam_sessions s
       JOIN exams e ON e.id = s.exam_id
       WHERE s.id = ?`
    )
    .get(sessionId) as Record<string, unknown> | undefined;

  if (!sess) {
    return res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
  }
  if (Number(sess.is_completed) === 1) {
    return res.status(409).json({ error: 'Ujian sudah dikunci dan dikirim.' });
  }

  const nowIso = new Date().toISOString();
  const remaining = computeRemainingSeconds(
    String(sess.start_time),
    Number(sess.duration_minutes),
    Date.now()
  );

  const upsert = db.prepare(`
    INSERT INTO student_answers (id, session_id, question_id, selected_option, is_doubtful, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (session_id, question_id) DO UPDATE SET
      selected_option = excluded.selected_option,
      is_doubtful = excluded.is_doubtful,
      updated_at = excluded.updated_at
  `);

  const checkQuestion = db.prepare('SELECT id FROM questions WHERE id = ? AND exam_id = ?');

  db.exec('BEGIN');
  try {
    for (const item of parsed.data.answers) {
      const validQ = checkQuestion.get(item.questionId, String(sess.exam_id));
      if (!validQ) continue;
      upsert.run(
        crypto.randomUUID(),
        sessionId,
        item.questionId,
        item.selectedOption,
        item.isDoubtful ? 1 : 0,
        nowIso
      );
    }
    db.prepare('UPDATE exam_sessions SET remaining_seconds = ? WHERE id = ?').run(
      remaining,
      sessionId
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return res.json({ synced: true, remainingSeconds: remaining, syncedAt: nowIso });
});

function finalizeSessionAndGrade(sessionId: string, disqualified: boolean) {
  const sess = db
    .prepare(
      `SELECT s.*, e.title AS exam_title, e.subject_name, p.exam_number, p.full_name, p.class_name
       FROM exam_sessions s
       JOIN exams e ON e.id = s.exam_id
       JOIN participants p ON p.id = s.participant_id
       WHERE s.id = ?`
    )
    .get(sessionId) as Record<string, unknown> | undefined;

  if (!sess) return null;

  const examId = String(sess.exam_id);
  const participantId = String(sess.participant_id);
  const settings = getSafeSettings();

  const questions = db
    .prepare('SELECT id, correct_answer, score_weight FROM questions WHERE exam_id = ?')
    .all(examId) as Array<Record<string, unknown>>;

  const answers = db
    .prepare('SELECT question_id, selected_option, is_doubtful FROM student_answers WHERE session_id = ?')
    .all(sessionId) as Array<Record<string, unknown>>;

  const summary = calculateExamScore(
    questions.map((q) => ({
      id: String(q.id),
      correctAnswer: String(q.correct_answer) as OptionKey,
      scoreWeight: Number(q.score_weight),
    })),
    answers.map((a) => ({
      questionId: String(a.question_id),
      selectedOption: String(a.selected_option || '') as OptionKey | '',
      isDoubtful: Boolean(a.is_doubtful),
    })),
    settings.passingScore,
    disqualified
  );

  const nowIso = new Date().toISOString();
  const status = disqualified ? 'disqualified' : 'completed';
  const resultId = crypto.randomUUID();

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE exam_sessions
       SET is_completed = 1, end_time = ?, remaining_seconds = 0, status = ?
       WHERE id = ?`
    ).run(nowIso, status, sessionId);

    db.prepare(`
      INSERT INTO exam_results (id, exam_id, participant_id, total_correct, total_wrong, total_empty, final_score, passing_status, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (exam_id, participant_id) DO UPDATE SET
        total_correct = excluded.total_correct,
        total_wrong = excluded.total_wrong,
        total_empty = excluded.total_empty,
        final_score = excluded.final_score,
        passing_status = excluded.passing_status,
        completed_at = excluded.completed_at
    `).run(
      resultId,
      examId,
      participantId,
      summary.totalCorrect,
      summary.totalWrong,
      summary.totalEmpty,
      summary.finalScore,
      summary.passingStatus,
      nowIso
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    id: resultId,
    examId,
    examTitle: String(sess.exam_title),
    subjectName: String(sess.subject_name),
    participantId,
    examNumber: String(sess.exam_number),
    fullName: String(sess.full_name),
    className: String(sess.class_name),
    totalQuestions: summary.totalQuestions,
    totalCorrect: summary.totalCorrect,
    totalWrong: summary.totalWrong,
    totalEmpty: summary.totalEmpty,
    finalScore: summary.finalScore,
    passingStatus: summary.passingStatus,
    violationsCount: Number(sess.violations_count),
    completedAt: nowIso,
  };
}

app.post('/api/student/session/violation', requireStudent, (req: AuthedRequest, res) => {
  const sessionId = req.tokenPayload!.sessionId!;
  const sess = db
    .prepare('SELECT id, violations_count, is_completed FROM exam_sessions WHERE id = ?')
    .get(sessionId) as Record<string, unknown> | undefined;

  if (!sess) {
    return res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
  }
  if (Number(sess.is_completed) === 1) {
    return res.status(409).json({ error: 'Sesi ujian telah berakhir.' });
  }

  const nextCount = Number(sess.violations_count) + 1;
  db.prepare('UPDATE exam_sessions SET violations_count = ? WHERE id = ?').run(nextCount, sessionId);

  if (nextCount >= 3) {
    const result = finalizeSessionAndGrade(sessionId, true);
    return res.json({
      violationsCount: nextCount,
      forceSubmitted: true,
      result,
    });
  }

  return res.json({
    violationsCount: nextCount,
    forceSubmitted: false,
  });
});

const submitSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(128),
        selectedOption: z.enum(['', 'A', 'B', 'C', 'D', 'E']),
        isDoubtful: z.boolean(),
      })
    )
    .max(500)
    .optional(),
  disqualified: z.boolean().optional(),
});

app.post('/api/student/session/submit', requireStudent, (req: AuthedRequest, res) => {
  const sessionId = req.tokenPayload!.sessionId!;
  const parsed = submitSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Payload pengiriman ujian tidak valid.' });
  }

  const sess = db
    .prepare('SELECT id, exam_id, violations_count, is_completed FROM exam_sessions WHERE id = ?')
    .get(sessionId) as Record<string, unknown> | undefined;

  if (!sess) {
    return res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
  }

  if (Number(sess.is_completed) === 0 && parsed.data.answers && parsed.data.answers.length > 0) {
    const nowIso = new Date().toISOString();
    const upsert = db.prepare(`
      INSERT INTO student_answers (id, session_id, question_id, selected_option, is_doubtful, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (session_id, question_id) DO UPDATE SET
        selected_option = excluded.selected_option,
        is_doubtful = excluded.is_doubtful,
        updated_at = excluded.updated_at
    `);
    const checkQuestion = db.prepare('SELECT id FROM questions WHERE id = ? AND exam_id = ?');

    db.exec('BEGIN');
    try {
      for (const item of parsed.data.answers) {
        if (!checkQuestion.get(item.questionId, String(sess.exam_id))) continue;
        upsert.run(
          crypto.randomUUID(),
          sessionId,
          item.questionId,
          item.selectedOption,
          item.isDoubtful ? 1 : 0,
          nowIso
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const isDisqualified = Boolean(parsed.data.disqualified) || Number(sess.violations_count) >= 3;
  const result = finalizeSessionAndGrade(sessionId, isDisqualified);
  return res.json({ result });
});

// ─── Admin Authentication & First-Run PIN Claim ────────────────────────────
app.get('/api/admin/auth/status', (_req, res) => {
  const envPinConfigured = Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim().length > 0);
  const row = db
    .prepare('SELECT admin_pin_hash FROM institution_settings WHERE id = ?')
    .get('default') as { admin_pin_hash: string } | undefined;
  const isPinClaimed = Boolean(row && row.admin_pin_hash && row.admin_pin_hash.length > 0);
  res.json({ envPinConfigured, isPinClaimed });
});

const pinBodySchema = z.object({
  pin: z.string().trim().min(4).max(32),
});

app.post('/api/admin/auth/claim', (req, res) => {
  const envPin = (process.env.ADMIN_PIN || '').trim();
  if (envPin.length > 0) {
    return res.status(403).json({ error: 'PIN Admin dikelola melalui variabel lingkungan server.' });
  }
  const row = db
    .prepare('SELECT admin_pin_hash FROM institution_settings WHERE id = ?')
    .get('default') as { admin_pin_hash: string } | undefined;
  if (row && row.admin_pin_hash && row.admin_pin_hash.length > 0) {
    return res.status(409).json({ error: 'PIN Admin sudah dikonfigurasi. Silakan masuk dengan PIN Anda.' });
  }

  const parsed = pinBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'PIN minimal 4 karakter dan maksimal 32 karakter.' });
  }

  const hashed = hashPin(parsed.data.pin);
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE institution_settings SET admin_pin_hash = ?, updated_at = ? WHERE id = ?').run(
    hashed,
    nowIso,
    'default'
  );

  const token = signToken({ role: 'admin', exp: Date.now() + 12 * 60 * 60 * 1000 });
  return res.json({ token });
});

app.post('/api/admin/auth/login', (req, res) => {
  const parsed = pinBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'PIN minimal 4 karakter.' });
  }

  const envPin = (process.env.ADMIN_PIN || '').trim();
  if (envPin.length > 0) {
    const inputBuf = Buffer.from(parsed.data.pin);
    const envBuf = Buffer.from(envPin);
    if (inputBuf.length !== envBuf.length || !crypto.timingSafeEqual(inputBuf, envBuf)) {
      return res.status(401).json({ error: 'PIN Proktor / Admin salah.' });
    }
    const token = signToken({ role: 'admin', exp: Date.now() + 12 * 60 * 60 * 1000 });
    return res.json({ token });
  }

  const row = db
    .prepare('SELECT admin_pin_hash FROM institution_settings WHERE id = ?')
    .get('default') as { admin_pin_hash: string } | undefined;

  if (!row || !row.admin_pin_hash) {
    return res.status(409).json({ error: 'PIN Admin belum dibuat. Silakan atur PIN awal terlebih dahulu.' });
  }

  if (!verifyPinHash(parsed.data.pin, row.admin_pin_hash)) {
    return res.status(401).json({ error: 'PIN Proktor / Admin salah.' });
  }

  const token = signToken({ role: 'admin', exp: Date.now() + 12 * 60 * 60 * 1000 });
  return res.json({ token });
});

const changePinSchema = z.object({
  currentPin: z.string().trim().min(4).max(32),
  newPin: z.string().trim().min(4).max(32),
});

app.post('/api/admin/auth/change-pin', requireAdmin, (req, res) => {
  const envPin = (process.env.ADMIN_PIN || '').trim();
  if (envPin.length > 0) {
    return res.status(400).json({
      error: 'PIN dikelola oleh Secrets server (ADMIN_PIN). Ubah melalui panel Secrets.',
    });
  }
  const parsed = changePinSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'PIN baru minimal 4 karakter.' });
  }

  const row = db
    .prepare('SELECT admin_pin_hash FROM institution_settings WHERE id = ?')
    .get('default') as { admin_pin_hash: string } | undefined;
  if (!row || !verifyPinHash(parsed.data.currentPin, row.admin_pin_hash)) {
    return res.status(401).json({ error: 'PIN saat ini tidak cocok.' });
  }

  const hashed = hashPin(parsed.data.newPin);
  db.prepare('UPDATE institution_settings SET admin_pin_hash = ?, updated_at = ? WHERE id = ?').run(
    hashed,
    new Date().toISOString(),
    'default'
  );
  return res.json({ updated: true });
});

// ─── Admin Overview & CRUD Endpoints ───────────────────────────────────────
app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const settings = getSafeSettings();

  const exams = db
    .prepare(`
      SELECT e.id, e.title, e.subject_name, e.duration_minutes, e.exam_date, e.is_active, e.randomize_questions,
             (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count
      FROM exams e
      ORDER BY e.created_at DESC, e.title ASC
    `)
    .all() as Array<Record<string, unknown>>;

  const participants = db
    .prepare('SELECT id, exam_number, full_name, class_name, nisn, is_active, created_at FROM participants ORDER BY exam_number ASC')
    .all() as Array<Record<string, unknown>>;

  const results = db
    .prepare(`
      SELECT r.id, r.exam_id, e.title AS exam_title, e.subject_name,
             r.participant_id, p.exam_number, p.full_name, p.class_name,
             r.total_correct, r.total_wrong, r.total_empty, r.final_score, r.passing_status, r.completed_at,
             COALESCE((SELECT s.violations_count FROM exam_sessions s WHERE s.exam_id = r.exam_id AND s.participant_id = r.participant_id), 0) AS violations_count,
             (SELECT COUNT(*) FROM questions q WHERE q.exam_id = r.exam_id) AS total_questions
      FROM exam_results r
      JOIN exams e ON e.id = r.exam_id
      JOIN participants p ON p.id = r.participant_id
      ORDER BY r.completed_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const sessions = db
    .prepare(`
      SELECT s.id, s.exam_id, e.title AS exam_title, e.subject_name,
             s.participant_id, p.exam_number, p.full_name, p.class_name,
             s.start_time, s.end_time, s.remaining_seconds, s.is_completed, s.violations_count, s.status,
             (SELECT COUNT(*) FROM student_answers a WHERE a.session_id = s.id AND a.selected_option != '') AS answered_count
      FROM exam_sessions s
      JOIN exams e ON e.id = s.exam_id
      JOIN participants p ON p.id = s.participant_id
      ORDER BY s.start_time DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const completedParticipantIds = new Set(results.map((r) => String(r.participant_id)));
  const totalParticipants = participants.length;
  const totalCompleted = results.length;
  const totalNotStarted = Math.max(0, totalParticipants - completedParticipantIds.size);
  const averageScore =
    results.length > 0
      ? Math.round((results.reduce((acc, r) => acc + Number(r.final_score), 0) / results.length) * 100) / 100
      : 0;
  const flaggedCount = sessions.filter((s) => Number(s.violations_count) > 0 || String(s.status) === 'disqualified').length;

  res.json({
    settings,
    exams: exams.map((e) => ({
      id: String(e.id),
      title: String(e.title),
      subjectName: String(e.subject_name),
      durationMinutes: Number(e.duration_minutes),
      examDate: String(e.exam_date),
      isActive: Boolean(e.is_active),
      randomizeQuestions: Boolean(e.randomize_questions),
      questionCount: Number(e.question_count),
    })),
    participants: participants.map((p) => ({
      id: String(p.id),
      examNumber: String(p.exam_number),
      fullName: String(p.full_name),
      className: String(p.class_name),
      nisn: String(p.nisn || ''),
      isActive: Boolean(p.is_active),
      createdAt: String(p.created_at),
    })),
    results: results.map((r) => ({
      id: String(r.id),
      examId: String(r.exam_id),
      examTitle: String(r.exam_title),
      subjectName: String(r.subject_name),
      participantId: String(r.participant_id),
      examNumber: String(r.exam_number),
      fullName: String(r.full_name),
      className: String(r.class_name),
      totalQuestions: Number(r.total_questions),
      totalCorrect: Number(r.total_correct),
      totalWrong: Number(r.total_wrong),
      totalEmpty: Number(r.total_empty),
      finalScore: Number(r.final_score),
      passingStatus: String(r.passing_status),
      violationsCount: Number(r.violations_count),
      completedAt: String(r.completed_at),
    })),
    sessions: sessions.map((s) => ({
      id: String(s.id),
      examId: String(s.exam_id),
      examTitle: String(s.exam_title),
      subjectName: String(s.subject_name),
      participantId: String(s.participant_id),
      examNumber: String(s.exam_number),
      fullName: String(s.full_name),
      className: String(s.class_name),
      startTime: String(s.start_time),
      endTime: s.end_time ? String(s.end_time) : null,
      remainingSeconds: Number(s.remaining_seconds),
      isCompleted: Boolean(s.is_completed),
      violationsCount: Number(s.violations_count),
      status: String(s.status),
      answeredCount: Number(s.answered_count),
    })),
    stats: {
      totalParticipants,
      totalCompleted,
      totalNotStarted,
      averageScore,
      flaggedCount,
    },
  });
});

// Institution Settings Update
const settingsSchema = z.object({
  schoolName: z.string().trim().min(2).max(160),
  logoUrl: z.string().max(2000).optional(),
  academicYear: z.string().trim().min(4).max(40),
  examEventName: z.string().trim().min(2).max(160),
  passingScore: z.number().min(0).max(100),
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Data profil satuan pendidikan tidak valid.' });
  }
  const nowIso = new Date().toISOString();
  const safeLogo = sanitizeImageUrl(parsed.data.logoUrl);
  db.prepare(`
    UPDATE institution_settings
    SET school_name = ?, logo_url = ?, academic_year = ?, exam_event_name = ?, passing_score = ?, updated_at = ?
    WHERE id = ?
  `).run(
    parsed.data.schoolName,
    safeLogo,
    parsed.data.academicYear,
    parsed.data.examEventName,
    parsed.data.passingScore,
    nowIso,
    'default'
  );
  res.json({ settings: getSafeSettings() });
});

// Upload image safely (PNG, JPEG, WebP up to 2MB)
const uploadSchema = z.object({
  dataUrl: z.string().min(20).max(3_200_000),
});

app.post('/api/admin/upload', requireAdmin, (req, res) => {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Ukuran gambar melebihi batas maksimal 2 MB.' });
  }
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(parsed.data.dataUrl);
  if (!match) {
    return res.status(400).json({ error: 'Format gambar harus PNG, JPG, atau WebP.' });
  }
  const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
  const buf = Buffer.from(match[2], 'base64');
  if (buf.byteLength > 2 * 1024 * 1024) {
    return res.status(400).json({ error: 'Ukuran gambar melebihi 2 MB.' });
  }

  const filename = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(UPLOAD_DIR, filename);
  if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
    return res.status(400).json({ error: 'Path berkas tidak diizinkan.' });
  }
  fs.writeFileSync(targetPath, buf);
  return res.json({ url: `/uploads/${filename}` });
});

// Participants CRUD + Bulk Import
const participantSchema = z.object({
  examNumber: z.string().trim().min(2).max(64),
  fullName: z.string().trim().min(2).max(160),
  className: z.string().trim().min(1).max(64),
  nisn: z.string().trim().max(32).optional(),
  isActive: z.boolean().optional(),
});

app.post('/api/admin/participants', requireAdmin, (req, res) => {
  const parsed = participantSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Data peserta tidak lengkap atau tidak valid.' });
  }
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  try {
    db.prepare(`
      INSERT INTO participants (id, exam_number, full_name, class_name, nisn, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      parsed.data.examNumber,
      parsed.data.fullName,
      parsed.data.className,
      parsed.data.nisn || '',
      parsed.data.isActive ?? true ? 1 : 0,
      nowIso
    );
  } catch {
    return res.status(409).json({ error: 'Nomor Peserta sudah terdaftar.' });
  }
  res.status(201).json({ id });
});

const bulkParticipantsSchema = z.object({
  participants: z.array(participantSchema).min(1).max(500),
});

app.post('/api/admin/participants/bulk', requireAdmin, (req, res) => {
  const parsed = bulkParticipantsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Format data impor peserta tidak valid.' });
  }

  const insert = db.prepare(`
    INSERT INTO participants (id, exam_number, full_name, class_name, nisn, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (exam_number) DO UPDATE SET
      full_name = excluded.full_name,
      class_name = excluded.class_name,
      nisn = excluded.nisn,
      is_active = excluded.is_active
  `);

  const nowIso = new Date().toISOString();
  db.exec('BEGIN');
  try {
    for (const item of parsed.data.participants) {
      insert.run(
        crypto.randomUUID(),
        item.examNumber,
        item.fullName,
        item.className,
        item.nisn || '',
        item.isActive ?? true ? 1 : 0,
        nowIso
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ importedCount: parsed.data.participants.length });
});

app.put('/api/admin/participants/:id', requireAdmin, (req, res) => {
  const parsed = participantSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Data pembaruan peserta tidak valid.' });
  }
  try {
    db.prepare(`
      UPDATE participants
      SET exam_number = ?, full_name = ?, class_name = ?, nisn = ?, is_active = ?
      WHERE id = ?
    `).run(
      parsed.data.examNumber,
      parsed.data.fullName,
      parsed.data.className,
      parsed.data.nisn || '',
      parsed.data.isActive ?? true ? 1 : 0,
      String(req.params.id)
    );
  } catch {
    return res.status(409).json({ error: 'Nomor Peserta bentrok dengan peserta lain.' });
  }
  res.json({ updated: true });
});

app.delete('/api/admin/participants/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM participants WHERE id = ?').run(String(req.params.id));
  res.json({ deleted: true });
});

// Exams CRUD
const examSchema = z.object({
  title: z.string().trim().min(2).max(160),
  subjectName: z.string().trim().min(2).max(120),
  durationMinutes: z.number().int().min(5).max(360),
  examDate: z.string().trim().min(4).max(32),
  isActive: z.boolean(),
  randomizeQuestions: z.boolean(),
});

app.post('/api/admin/exams', requireAdmin, (req, res) => {
  const parsed = examSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Data jadwal ujian tidak valid.' });
  }
  const id = `exam-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO exams (id, title, subject_name, duration_minutes, exam_date, is_active, randomize_questions, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    parsed.data.title,
    parsed.data.subjectName,
    parsed.data.durationMinutes,
    parsed.data.examDate,
    parsed.data.isActive ? 1 : 0,
    parsed.data.randomizeQuestions ? 1 : 0,
    new Date().toISOString()
  );
  res.status(201).json({ id });
});

app.put('/api/admin/exams/:id', requireAdmin, (req, res) => {
  const parsed = examSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Data pembaruan jadwal ujian tidak valid.' });
  }
  db.prepare(`
    UPDATE exams
    SET title = ?, subject_name = ?, duration_minutes = ?, exam_date = ?, is_active = ?, randomize_questions = ?
    WHERE id = ?
  `).run(
    parsed.data.title,
    parsed.data.subjectName,
    parsed.data.durationMinutes,
    parsed.data.examDate,
    parsed.data.isActive ? 1 : 0,
    parsed.data.randomizeQuestions ? 1 : 0,
    String(req.params.id)
  );
  res.json({ updated: true });
});

app.delete('/api/admin/exams/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM exams WHERE id = ?').run(String(req.params.id));
  res.json({ deleted: true });
});

// Questions CRUD
const questionSchema = z.object({
  questionNumber: z.number().int().min(1).max(500),
  questionText: z.string().trim().min(1).max(10000),
  imageUrl: z.string().max(2000).optional(),
  optionA: z.string().trim().min(1).max(2000),
  optionB: z.string().trim().min(1).max(2000),
  optionC: z.string().trim().min(1).max(2000),
  optionD: z.string().trim().min(1).max(2000),
  optionE: z.string().trim().min(1).max(2000),
  optionAImage: z.string().max(2000).optional(),
  optionBImage: z.string().max(2000).optional(),
  optionCImage: z.string().max(2000).optional(),
  optionDImage: z.string().max(2000).optional(),
  optionEImage: z.string().max(2000).optional(),
  correctAnswer: z.enum(['A', 'B', 'C', 'D', 'E']),
  scoreWeight: z.number().positive().max(100),
});

app.get('/api/admin/exams/:examId/questions', requireAdmin, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM questions WHERE exam_id = ? ORDER BY question_number ASC')
    .all(String(req.params.examId)) as Array<Record<string, unknown>>;

  res.json({
    questions: rows.map((q) => ({
      id: String(q.id),
      examId: String(q.exam_id),
      questionNumber: Number(q.question_number),
      questionText: String(q.question_text),
      imageUrl: String(q.image_url || ''),
      optionA: String(q.option_a),
      optionB: String(q.option_b),
      optionC: String(q.option_c),
      optionD: String(q.option_d),
      optionE: String(q.option_e),
      optionAImage: String(q.option_a_image || ''),
      optionBImage: String(q.option_b_image || ''),
      optionCImage: String(q.option_c_image || ''),
      optionDImage: String(q.option_d_image || ''),
      optionEImage: String(q.option_e_image || ''),
      correctAnswer: String(q.correct_answer) as OptionKey,
      scoreWeight: Number(q.score_weight),
    })),
  });
});

app.post('/api/admin/exams/:examId/questions', requireAdmin, (req, res) => {
  const parsed = questionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Data soal tidak lengkap atau tidak valid.' });
  }
  const examId = String(req.params.examId);
  const examExists = db.prepare('SELECT id FROM exams WHERE id = ?').get(examId);
  if (!examExists) {
    return res.status(404).json({ error: 'Ujian tidak ditemukan.' });
  }

  const id = `q-${crypto.randomUUID().slice(0, 8)}`;
  const d = parsed.data;
  db.prepare(`
    INSERT INTO questions (
      id, exam_id, question_number, question_text, image_url,
      option_a, option_b, option_c, option_d, option_e,
      option_a_image, option_b_image, option_c_image, option_d_image, option_e_image,
      correct_answer, score_weight
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    examId,
    d.questionNumber,
    d.questionText,
    sanitizeImageUrl(d.imageUrl),
    d.optionA,
    d.optionB,
    d.optionC,
    d.optionD,
    d.optionE,
    sanitizeImageUrl(d.optionAImage),
    sanitizeImageUrl(d.optionBImage),
    sanitizeImageUrl(d.optionCImage),
    sanitizeImageUrl(d.optionDImage),
    sanitizeImageUrl(d.optionEImage),
    d.correctAnswer,
    d.scoreWeight
  );

  res.status(201).json({ id });
});

app.put('/api/admin/questions/:id', requireAdmin, (req, res) => {
  const parsed = questionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Data pembaruan soal tidak valid.' });
  }
  const d = parsed.data;
  db.prepare(`
    UPDATE questions
    SET question_number = ?, question_text = ?, image_url = ?,
        option_a = ?, option_b = ?, option_c = ?, option_d = ?, option_e = ?,
        option_a_image = ?, option_b_image = ?, option_c_image = ?, option_d_image = ?, option_e_image = ?,
        correct_answer = ?, score_weight = ?
    WHERE id = ?
  `).run(
    d.questionNumber,
    d.questionText,
    sanitizeImageUrl(d.imageUrl),
    d.optionA,
    d.optionB,
    d.optionC,
    d.optionD,
    d.optionE,
    sanitizeImageUrl(d.optionAImage),
    sanitizeImageUrl(d.optionBImage),
    sanitizeImageUrl(d.optionCImage),
    sanitizeImageUrl(d.optionDImage),
    sanitizeImageUrl(d.optionEImage),
    d.correctAnswer,
    d.scoreWeight,
    String(req.params.id)
  );
  res.json({ updated: true });
});

app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM questions WHERE id = ?').run(String(req.params.id));
  res.json({ deleted: true });
});

// Reset Participant Exam Session (Proctor Essential Action)
app.post('/api/admin/sessions/:sessionId/reset', requireAdmin, (req, res) => {
  const sessionId = String(req.params.sessionId);
  const sess = db
    .prepare('SELECT id, exam_id, participant_id FROM exam_sessions WHERE id = ?')
    .get(sessionId) as { id: string; exam_id: string; participant_id: string } | undefined;

  if (!sess) {
    return res.status(404).json({ error: 'Sesi peserta tidak ditemukan.' });
  }

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM student_answers WHERE session_id = ?').run(sessionId);
    db.prepare('DELETE FROM exam_results WHERE exam_id = ? AND participant_id = ?').run(
      sess.exam_id,
      sess.participant_id
    );
    db.prepare('DELETE FROM exam_sessions WHERE id = ?').run(sessionId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ reset: true });
});

// ─── Supabase Direct Connection & Sync Proxy (Admin Only) ─────────────────
function resolveSupabaseConfig() {
  const envUrl = (process.env.SUPABASE_URL || '').trim();
  const envAnon = (process.env.SUPABASE_ANON_KEY || '').trim();
  const envService = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const envBucket = (process.env.SUPABASE_STORAGE_BUCKET || '').trim();

  const row = db
    .prepare('SELECT * FROM supabase_config WHERE id = ?')
    .get('default') as Record<string, unknown> | undefined;

  const dbUrl = String(row?.supabase_url || '').trim();
  const dbAnon = String(row?.anon_key || '').trim();
  const dbService = String(row?.service_role_key || '').trim();
  const dbBucket = String(row?.storage_bucket || 'cbt-assets').trim() || 'cbt-assets';

  const source: 'env' | 'database' | 'unconfigured' = envUrl
    ? 'env'
    : dbUrl
    ? 'database'
    : 'unconfigured';

  return {
    source,
    supabaseUrl: envUrl || dbUrl,
    anonKey: envAnon || dbAnon,
    serviceRoleKey: envService || dbService,
    storageBucket: envBucket || dbBucket,
    autoSync: Boolean(row?.auto_sync),
    lastTestedAt: String(row?.last_tested_at || ''),
    lastTestStatus: String(row?.last_test_status || ''),
  };
}

app.get('/api/admin/supabase/config', requireAdmin, (_req, res) => {
  const cfg = resolveSupabaseConfig();
  res.json({
    source: cfg.source,
    supabaseUrl: cfg.supabaseUrl,
    hasAnonKey: Boolean(cfg.anonKey),
    anonKeyMasked: maskSecretKey(cfg.anonKey),
    hasServiceRoleKey: Boolean(cfg.serviceRoleKey),
    serviceRoleKeyMasked: maskSecretKey(cfg.serviceRoleKey),
    storageBucket: cfg.storageBucket,
    autoSync: cfg.autoSync,
    lastTestedAt: cfg.lastTestedAt,
    lastTestStatus: cfg.lastTestStatus,
  });
});

app.get('/api/admin/supabase/schema', requireAdmin, (_req, res) => {
  const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    return res.status(404).json({ error: 'Berkas schema.sql tidak ditemukan.' });
  }
  const sql = fs.readFileSync(schemaPath, 'utf8');
  return res.json({ sql });
});

const supabaseConfigSchema = z.object({
  supabaseUrl: z.string().trim().min(1).max(300),
  anonKey: z.string().trim().max(1000).optional(),
  serviceRoleKey: z.string().trim().max(1000).optional(),
  storageBucket: z.string().trim().min(3).max(63),
  autoSync: z.boolean().optional(),
  clearSavedKeys: z.boolean().optional(),
});

app.put('/api/admin/supabase/config', requireAdmin, (req, res) => {
  const parsed = supabaseConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Format konfigurasi Supabase tidak valid.' });
  }

  const urlCheck = validateSupabaseUrl(parsed.data.supabaseUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return res.status(400).json({ error: urlCheck.error || 'URL Supabase tidak valid.' });
  }

  if (!validateBucketName(parsed.data.storageBucket)) {
    return res.status(400).json({
      error: 'Nama bucket Storage harus huruf kecil, angka, titik, atau tanda hubung (3–63 karakter).',
    });
  }

  const current = db
    .prepare('SELECT anon_key, service_role_key FROM supabase_config WHERE id = ?')
    .get('default') as { anon_key: string; service_role_key: string } | undefined;

  const nextAnon = parsed.data.clearSavedKeys
    ? ''
    : parsed.data.anonKey && parsed.data.anonKey.length > 0
    ? parsed.data.anonKey
    : String(current?.anon_key || '');

  const nextService = parsed.data.clearSavedKeys
    ? ''
    : parsed.data.serviceRoleKey && parsed.data.serviceRoleKey.length > 0
    ? parsed.data.serviceRoleKey
    : String(current?.service_role_key || '');

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE supabase_config
    SET supabase_url = ?, anon_key = ?, service_role_key = ?, storage_bucket = ?, auto_sync = ?, updated_at = ?
    WHERE id = ?
  `).run(
    urlCheck.normalizedUrl,
    nextAnon,
    nextService,
    parsed.data.storageBucket.trim(),
    parsed.data.autoSync ? 1 : 0,
    nowIso,
    'default'
  );

  const updated = resolveSupabaseConfig();
  return res.json({
    source: updated.source,
    supabaseUrl: updated.supabaseUrl,
    hasAnonKey: Boolean(updated.anonKey),
    anonKeyMasked: maskSecretKey(updated.anonKey),
    hasServiceRoleKey: Boolean(updated.serviceRoleKey),
    serviceRoleKeyMasked: maskSecretKey(updated.serviceRoleKey),
    storageBucket: updated.storageBucket,
    autoSync: updated.autoSync,
    lastTestedAt: updated.lastTestedAt,
    lastTestStatus: updated.lastTestStatus,
  });
});

app.post('/api/admin/supabase/test', requireAdmin, async (_req, res) => {
  const cfg = resolveSupabaseConfig();
  const urlCheck = validateSupabaseUrl(cfg.supabaseUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return res.status(400).json({
      ok: false,
      message: urlCheck.error || 'Project URL Supabase belum dikonfigurasi.',
      storageStatus: 'unchecked',
      tables: [],
      testedAt: new Date().toISOString(),
    });
  }

  const activeKey = cfg.serviceRoleKey || cfg.anonKey;
  if (!activeKey) {
    return res.status(400).json({
      ok: false,
      message: 'Isi Anon Key atau Service Role Key Supabase terlebih dahulu.',
      storageStatus: 'unchecked',
      tables: [],
      testedAt: new Date().toISOString(),
    });
  }

  const baseUrl = urlCheck.normalizedUrl;
  const headers = {
    apikey: activeKey,
    Authorization: `Bearer ${activeKey}`,
  };

  const testedAt = new Date().toISOString();

  try {
    const rootRes = await fetch(`${baseUrl}/rest/v1/`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (!rootRes.ok) {
      const msg =
        rootRes.status === 401 || rootRes.status === 403
          ? 'Kunci API Supabase ditolak (401/403). Periksa ulang Anon Key atau Service Role Key.'
          : `Endpoint REST Supabase merespons HTTP ${rootRes.status}.`;
      db.prepare('UPDATE supabase_config SET last_tested_at = ?, last_test_status = ? WHERE id = ?').run(
        testedAt,
        `Gagal (${rootRes.status})`,
        'default'
      );
      return res.json({
        ok: false,
        message: msg,
        httpStatus: rootRes.status,
        storageStatus: 'unchecked',
        tables: [],
        testedAt,
      });
    }

    const tableNames = [
      'institution_settings',
      'exams',
      'participants',
      'questions',
      'exam_sessions',
      'student_answers',
      'exam_results',
    ];

    const tables = await Promise.all(
      tableNames.map(async (table) => {
        try {
          const tRes = await fetch(`${baseUrl}/rest/v1/${table}?select=id&limit=1`, {
            method: 'HEAD',
            headers,
            signal: AbortSignal.timeout(5000),
          });
          if (tRes.ok) {
            return { table, status: 'ready' as const, detail: 'Tabel siap' };
          }
          if (tRes.status === 404) {
            return {
              table,
              status: 'missing' as const,
              detail: 'Belum dibuat (jalankan schema.sql di SQL Editor)',
            };
          }
          if (tRes.status === 401 || tRes.status === 403) {
            return {
              table,
              status: 'rls_blocked' as const,
              detail: 'Dibatasi RLS (gunakan Service Role Key untuk akses server)',
            };
          }
          return { table, status: 'error' as const, detail: `HTTP ${tRes.status}` };
        } catch {
          return { table, status: 'error' as const, detail: 'Timeout / gagal mengakses' };
        }
      })
    );

    let storageStatus: 'ready' | 'missing' | 'unchecked' = 'unchecked';
    try {
      const bRes = await fetch(`${baseUrl}/storage/v1/bucket/${encodeURIComponent(cfg.storageBucket)}`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(5000),
      });
      storageStatus = bRes.ok ? 'ready' : 'missing';
    } catch {
      storageStatus = 'unchecked';
    }

    const allReady = tables.every((t) => t.status === 'ready');
    const summaryStatus = allReady
      ? 'Terhubung & 7 Tabel Siap'
      : 'Terhubung (Sebagian tabel belum siap)';

    db.prepare('UPDATE supabase_config SET last_tested_at = ?, last_test_status = ? WHERE id = ?').run(
      testedAt,
      summaryStatus,
      'default'
    );

    return res.json({
      ok: allReady,
      message: allReady
        ? 'Koneksi API Supabase berhasil diverifikasi dan seluruh 7 tabel CBT siap digunakan.'
        : 'Koneksi REST Supabase berhasil, tetapi pastikan seluruh tabel DDL pada schema.sql telah dijalankan.',
      httpStatus: rootRes.status,
      storageStatus,
      tables,
      testedAt,
    });
  } catch (err) {
    db.prepare('UPDATE supabase_config SET last_tested_at = ?, last_test_status = ? WHERE id = ?').run(
      testedAt,
      'Gagal Terhubung',
      'default'
    );
    return res.status(502).json({
      ok: false,
      message:
        err instanceof Error
          ? `Gagal menghubungi server Supabase: ${err.message}`
          : 'Gagal menghubungi server Supabase.',
      storageStatus: 'unchecked',
      tables: [],
      testedAt,
    });
  }
});

app.post('/api/admin/supabase/sync', requireAdmin, async (_req, res) => {
  const cfg = resolveSupabaseConfig();
  const urlCheck = validateSupabaseUrl(cfg.supabaseUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return res.status(400).json({ error: urlCheck.error || 'Project URL Supabase belum valid.' });
  }
  if (!cfg.serviceRoleKey) {
    return res.status(400).json({
      error: 'Sinkronisasi server ke Supabase membutuhkan Service Role Key agar dapat melewati RLS.',
    });
  }

  const baseUrl = urlCheck.normalizedUrl;
  const headers = {
    'Content-Type': 'application/json',
    apikey: cfg.serviceRoleKey,
    Authorization: `Bearer ${cfg.serviceRoleKey}`,
    Prefer: 'resolution=merge-duplicates,return=minimal',
  };

  const upsertRows = async (table: string, rows: unknown[], onConflict: string) => {
    if (rows.length === 0) return 0;
    const resp = await fetch(`${baseUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`Tabel ${table} gagal disinkronkan (${resp.status}): ${txt.slice(0, 180)}`);
    }
    return rows.length;
  };

  try {
    const settingsRow = db
      .prepare('SELECT id, school_name, logo_url, academic_year, exam_event_name, passing_score, updated_at FROM institution_settings WHERE id = ?')
      .get('default') as Record<string, unknown> | undefined;

    const exams = db.prepare('SELECT * FROM exams').all() as Array<Record<string, unknown>>;
    const participants = db.prepare('SELECT * FROM participants').all() as Array<Record<string, unknown>>;
    const questions = db.prepare('SELECT * FROM questions').all() as Array<Record<string, unknown>>;
    const sessions = db.prepare('SELECT * FROM exam_sessions').all() as Array<Record<string, unknown>>;
    const answers = db.prepare('SELECT * FROM student_answers').all() as Array<Record<string, unknown>>;
    const results = db.prepare('SELECT * FROM exam_results').all() as Array<Record<string, unknown>>;

    const counts: Record<string, number> = {};

    counts.institution_settings = await upsertRows(
      'institution_settings',
      settingsRow
        ? [
            {
              id: settingsRow.id,
              school_name: settingsRow.school_name,
              logo_url: settingsRow.logo_url,
              academic_year: settingsRow.academic_year,
              exam_event_name: settingsRow.exam_event_name,
              passing_score: settingsRow.passing_score,
              admin_pin_hash: '',
              updated_at: settingsRow.updated_at,
            },
          ]
        : [],
      'id'
    );

    counts.exams = await upsertRows(
      'exams',
      exams.map((e) => ({
        id: e.id,
        title: e.title,
        subject_name: e.subject_name,
        duration_minutes: e.duration_minutes,
        exam_date: e.exam_date,
        is_active: Boolean(e.is_active),
        randomize_questions: Boolean(e.randomize_questions),
        created_at: e.created_at,
      })),
      'id'
    );

    counts.participants = await upsertRows(
      'participants',
      participants.map((p) => ({
        id: p.id,
        exam_number: p.exam_number,
        full_name: p.full_name,
        class_name: p.class_name,
        nisn: p.nisn,
        is_active: Boolean(p.is_active),
        created_at: p.created_at,
      })),
      'id'
    );

    counts.questions = await upsertRows(
      'questions',
      questions.map((q) => ({
        id: q.id,
        exam_id: q.exam_id,
        question_number: q.question_number,
        question_text: q.question_text,
        image_url: q.image_url,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        option_e: q.option_e,
        option_a_image: q.option_a_image,
        option_b_image: q.option_b_image,
        option_c_image: q.option_c_image,
        option_d_image: q.option_d_image,
        option_e_image: q.option_e_image,
        correct_answer: q.correct_answer,
        score_weight: q.score_weight,
      })),
      'id'
    );

    counts.exam_sessions = await upsertRows(
      'exam_sessions',
      sessions.map((s) => ({
        id: s.id,
        exam_id: s.exam_id,
        participant_id: s.participant_id,
        start_time: s.start_time,
        end_time: s.end_time,
        remaining_seconds: s.remaining_seconds,
        is_completed: Boolean(s.is_completed),
        violations_count: s.violations_count,
        status: s.status,
        ip_address: s.ip_address || '',
      })),
      'id'
    );

    counts.student_answers = await upsertRows(
      'student_answers',
      answers.map((a) => ({
        id: a.id,
        session_id: a.session_id,
        question_id: a.question_id,
        selected_option: a.selected_option,
        is_doubtful: Boolean(a.is_doubtful),
        updated_at: a.updated_at,
      })),
      'id'
    );

    counts.exam_results = await upsertRows(
      'exam_results',
      results.map((r) => ({
        id: r.id,
        exam_id: r.exam_id,
        participant_id: r.participant_id,
        total_correct: r.total_correct,
        total_wrong: r.total_wrong,
        total_empty: r.total_empty,
        final_score: r.final_score,
        passing_status: r.passing_status,
        completed_at: r.completed_at,
      })),
      'id'
    );

    return res.json({
      ok: true,
      message: 'Seluruh data CBT berhasil disinkronkan ke database Supabase PostgreSQL.',
      counts,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menyinkronkan data ke Supabase.',
    });
  }
});

// ─── Vite / Static SPA Middleware ──────────────────────────────────────────
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CBT Sekolah server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
