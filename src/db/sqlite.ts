import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'cbt.db');

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS institution_settings (
    id TEXT PRIMARY KEY,
    school_name TEXT NOT NULL,
    logo_url TEXT NOT NULL DEFAULT '',
    academic_year TEXT NOT NULL DEFAULT '2025/2026',
    exam_event_name TEXT NOT NULL DEFAULT 'Asesmen Akhir Sekolah 2026',
    passing_score REAL NOT NULL DEFAULT 75,
    admin_pin_hash TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL,
    exam_date TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    randomize_questions INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS participants (
    id TEXT PRIMARY KEY,
    exam_number TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    nisn TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    question_number INTEGER NOT NULL,
    question_text TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    option_a TEXT NOT NULL,
    option_b TEXT NOT NULL,
    option_c TEXT NOT NULL,
    option_d TEXT NOT NULL,
    option_e TEXT NOT NULL,
    option_a_image TEXT NOT NULL DEFAULT '',
    option_b_image TEXT NOT NULL DEFAULT '',
    option_c_image TEXT NOT NULL DEFAULT '',
    option_d_image TEXT NOT NULL DEFAULT '',
    option_e_image TEXT NOT NULL DEFAULT '',
    correct_answer TEXT NOT NULL CHECK (correct_answer IN ('A','B','C','D','E')),
    score_weight REAL NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS exam_sessions (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    start_time TEXT NOT NULL,
    end_time TEXT,
    remaining_seconds INTEGER NOT NULL,
    is_completed INTEGER NOT NULL DEFAULT 0,
    violations_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed','disqualified')),
    ip_address TEXT NOT NULL DEFAULT '',
    UNIQUE (exam_id, participant_id)
  );

  CREATE TABLE IF NOT EXISTS student_answers (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    selected_option TEXT NOT NULL DEFAULT '' CHECK (selected_option IN ('','A','B','C','D','E')),
    is_doubtful INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE (session_id, question_id)
  );

  CREATE TABLE IF NOT EXISTS exam_results (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    total_correct INTEGER NOT NULL,
    total_wrong INTEGER NOT NULL,
    total_empty INTEGER NOT NULL,
    final_score REAL NOT NULL,
    passing_status TEXT NOT NULL CHECK (passing_status IN ('Lulus','Belum Lulus','Dicurigai Curang')),
    completed_at TEXT NOT NULL,
    UNIQUE (exam_id, participant_id)
  );

  CREATE TABLE IF NOT EXISTS supabase_config (
    id TEXT PRIMARY KEY,
    supabase_url TEXT NOT NULL DEFAULT '',
    anon_key TEXT NOT NULL DEFAULT '',
    service_role_key TEXT NOT NULL DEFAULT '',
    storage_bucket TEXT NOT NULL DEFAULT 'cbt-assets',
    auto_sync INTEGER NOT NULL DEFAULT 0,
    last_tested_at TEXT NOT NULL DEFAULT '',
    last_test_status TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_questions_exam ON questions(exam_id, question_number);
  CREATE INDEX IF NOT EXISTS idx_sessions_lookup ON exam_sessions(exam_id, participant_id);
  CREATE INDEX IF NOT EXISTS idx_answers_session ON student_answers(session_id);
  CREATE INDEX IF NOT EXISTS idx_results_exam ON exam_results(exam_id, final_score DESC);
`);

export function seedInitialData(): void {
  const now = new Date().toISOString();

  const existingSettings = db
    .prepare('SELECT id FROM institution_settings WHERE id = ?')
    .get('default');

  if (!existingSettings) {
    db.prepare(`
      INSERT INTO institution_settings (
        id, school_name, logo_url, academic_year, exam_event_name, passing_score, admin_pin_hash, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'default',
      'SMA Negeri 1 Nusantara',
      '/src/assets/images/school_crest_emblem_1796468282843.jpg',
      '2025/2026',
      'Asesmen Akhir Sekolah 2026',
      75,
      '',
      now
    );
  }

  const existingSupabase = db
    .prepare('SELECT id FROM supabase_config WHERE id = ?')
    .get('default');
  if (!existingSupabase) {
    db.prepare(`
      INSERT INTO supabase_config (id, supabase_url, anon_key, service_role_key, storage_bucket, auto_sync, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('default', '', '', '', 'cbt-assets', 0, now);
  }

  const examCountRow = db.prepare('SELECT COUNT(*) as cnt FROM exams').get() as { cnt: number };
  if (examCountRow.cnt > 0) {
    return;
  }

  const insertExam = db.prepare(`
    INSERT INTO exams (id, title, subject_name, duration_minutes, exam_date, is_active, randomize_questions, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertExam.run('exam-mat-2026', 'Matematika Terintegrasi', 'Matematika', 90, '2026-12-08', 1, 0, now);
  insertExam.run('exam-fis-2026', 'Fisika Kuantum & Mekanika', 'Fisika', 75, '2026-12-09', 1, 0, now);
  insertExam.run('exam-kim-2026', 'Kimia Larutan & Termokimia', 'Kimia', 60, '2026-12-10', 0, 1, now);

  const insertParticipant = db.prepare(`
    INSERT INTO participants (id, exam_number, full_name, class_name, nisn, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const demoStudents = [
    ['p-001', '2026-001', 'Budi Santoso', 'XII IPA 1', '0081234501'],
    ['p-002', '2026-002', 'Siti Aminah', 'XII IPA 1', '0081234502'],
    ['p-003', '2026-003', 'Ahmad Fauzi', 'XII IPA 2', '0081234503'],
    ['p-004', '2026-004', 'Dewi Lestari', 'XII IPA 2', '0081234504'],
    ['p-005', '2026-005', 'Rizky Pratama', 'XII IPS 1', '0081234505'],
    ['p-006', '2026-006', 'Nadia Putri', 'XII IPS 1', '0081234506'],
  ];

  for (const [id, examNumber, fullName, className, nisn] of demoStudents) {
    insertParticipant.run(id, examNumber, fullName, className, nisn, 1, now);
  }

  const insertQuestion = db.prepare(`
    INSERT INTO questions (
      id, exam_id, question_number, question_text, image_url,
      option_a, option_b, option_c, option_d, option_e,
      correct_answer, score_weight
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertQuestion.run(
    'q-mat-1',
    'exam-mat-2026',
    1,
    'Diberikan persamaan kuadrat $x^2 - 6x + 5 = 0$. Menggunakan rumus kuadratik $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$, himpunan akar-akar real persamaan tersebut adalah...',
    '',
    '$\\{1, 5\\}$',
    '$\\{-1, -5\\}$',
    '$\\{2, 3\\}$',
    '$\\{-2, 3\\}$',
    '$\\{1, -5\\}$',
    'A',
    20
  );

  insertQuestion.run(
    'q-mat-2',
    'exam-mat-2026',
    2,
    'Perhatikan diagram segitiga siku-siku $ABC$ yang berada di dalam lingkaran dengan sudut siku-siku di $C$ dan garis tinggi $CD \\perp AB$ seperti pada gambar berikut. Jika panjang $AD = 4\\text{ cm}$ dan $DB = 9\\text{ cm}$, maka panjang garis tinggi $CD$ adalah...',
    '/src/assets/images/stimulus_geometry_triangle_1796468284216.jpg',
    '$5\\text{ cm}$',
    '$6\\text{ cm}$',
    '$6{,}5\\text{ cm}$',
    '$7\\text{ cm}$',
    '$8\\text{ cm}$',
    'B',
    20
  );

  insertQuestion.run(
    'q-mat-3',
    'exam-mat-2026',
    3,
    'Nilai dari integral tentu berikut adalah: $$\\int_{0}^{2} (3x^2 + 2x)\\,dx$$',
    '',
    '$10$',
    '$12$',
    '$14$',
    '$16$',
    '$18$',
    'B',
    20
  );

  insertQuestion.run(
    'q-mat-4',
    'exam-mat-2026',
    4,
    'Jika matriks $A = \\begin{pmatrix} 4 & 3 \\\\ 2 & 5 \\end{pmatrix}$, maka determinan matriks $A$ ($\\det(A)$) adalah...',
    '',
    '$12$',
    '$14$',
    '$16$',
    '$20$',
    '$26$',
    'B',
    20
  );

  insertQuestion.run(
    'q-mat-5',
    'exam-mat-2026',
    5,
    'Nilai limit fungsi trigonometri $\\lim_{x \\to 0} \\frac{\\sin(4x)}{2x}$ adalah...',
    '',
    '$\\frac{1}{2}$',
    '$1$',
    '$2$',
    '$4$',
    '$8$',
    'C',
    20
  );

  insertQuestion.run(
    'q-fis-1',
    'exam-fis-2026',
    1,
    'Berdasarkan kesetaraan massa-energi Einstein $E = mc^2$, apabila suatu massa sebesar $2 \\times 10^{-3}\\text{ kg}$ terkonversi seluruhnya menjadi energi dengan laju cahaya $c = 3 \\times 10^8\\text{ m/s}$, besar energi yang dilepaskan adalah...',
    '',
    '$9 \\times 10^{13}\\text{ J}$',
    '$1{,}8 \\times 10^{14}\\text{ J}$',
    '$3 \\times 10^{14}\\text{ J}$',
    '$6 \\times 10^{13}\\text{ J}$',
    '$1{,}8 \\times 10^{16}\\text{ J}$',
    'B',
    25
  );

  insertQuestion.run(
    'q-fis-2',
    'exam-fis-2026',
    2,
    'Perhatikan grafik lintasan gerak parabola pada gambar. Sebuah proyektil ditembakkan dengan kecepatan awal $v_0 = 20\\text{ m/s}$ pada sudut elevasi $\\theta = 30^\\circ$ dan percepatan gravitasi $g = 10\\text{ m/s}^2$. Tinggi maksimum $H = \\frac{v_0^2 \\sin^2\\theta}{2g}$ yang dicapai adalah...',
    '/src/assets/images/stimulus_projectile_physics_1796468284370.jpg',
    '$2{,}5\\text{ m}$',
    '$5{,}0\\text{ m}$',
    '$10{,}0\\text{ m}$',
    '$15{,}0\\text{ m}$',
    '$20{,}0\\text{ m}$',
    'B',
    25
  );

  insertQuestion.run(
    'q-fis-3',
    'exam-fis-2026',
    3,
    'Pada efek fotolistrik, energi kinetik maksimum elektron foto memenuhi persamaan $K_{\\text{maks}} = hf - \\Phi$. Jika frekuensi foton $f$ diperbesar melampaui frekuensi ambang $f_0$, maka pernyataan yang benar adalah...',
    '',
    'Fungsi kerja logam $\\Phi$ ikut bertambah sebanding dengan $f$',
    'Energi kinetik maksimum elektron bertambah secara linear terhadap $f$',
    'Jumlah elektron yang lepas menurun drastis',
    'Kecepatan cahaya $c$ di ruang hampa berkurang',
    'Tidak ada elektron yang keluar dari permukaan logam',
    'B',
    25
  );

  insertQuestion.run(
    'q-fis-4',
    'exam-fis-2026',
    4,
    'Sebuah pegas memiliki konstanta $k = 200\\text{ N/m}$ ditarik sejauh $\\Delta x = 0{,}1\\text{ m}$. Energi potensial elastis $E_p = \\frac{1}{2}k(\\Delta x)^2$ yang tersimpan pada pegas adalah...',
    '',
    '$0{,}5\\text{ J}$',
    '$1{,}0\\text{ J}$',
    '$2{,}0\\text{ J}$',
    '$10{,}0\\text{ J}$',
    '$20{,}0\\text{ J}$',
    'B',
    25
  );

  insertQuestion.run(
    'q-kim-1',
    'exam-kim-2026',
    1,
    'Larutan asam lemah $\\text{CH}_3\\text{COOH}$ $0{,}1\\text{ M}$ memiliki tetapan ionisasi $K_a = 10^{-5}$. Dengan rumus $[\\text{H}^+] = \\sqrt{K_a \\cdot M_a}$, nilai $\\text{pH}$ larutan tersebut adalah...',
    '',
    '$1$',
    '$2$',
    '$3$',
    '$4$',
    '$5$',
    'C',
    50
  );

  insertQuestion.run(
    'q-kim-2',
    'exam-kim-2026',
    2,
    'Diketahui entalpi pembakaran standar metana $\\Delta H^\\circ_c = -890\\text{ kJ/mol}$. Kalor yang dilepaskan saat membakar sempurna $0{,}5\\text{ mol}$ gas metana adalah...',
    '',
    '$222{,}5\\text{ kJ}$',
    '$445\\text{ kJ}$',
    '$890\\text{ kJ}$',
    '$1780\\text{ kJ}$',
    '$4450\\text{ kJ}$',
    'B',
    50
  );

  // Seed one completed sample result for Siti Aminah on Fisika so Admin Dashboard metrics are immediately populated
  const resultId = crypto.randomUUID();
  const sessId = crypto.randomUUID();
  db.prepare(`
    INSERT INTO exam_sessions (id, exam_id, participant_id, start_time, end_time, remaining_seconds, is_completed, violations_count, status, ip_address)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(sessId, 'exam-fis-2026', 'p-002', now, now, 3120, 1, 0, 'completed', '127.0.0.1');

  db.prepare(`
    INSERT INTO exam_results (id, exam_id, participant_id, total_correct, total_wrong, total_empty, final_score, passing_status, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(resultId, 'exam-fis-2026', 'p-002', 4, 0, 0, 100, 'Lulus', now);
}

seedInitialData();
