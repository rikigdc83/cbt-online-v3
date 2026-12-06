-- ============================================================================
-- SKEMA DATABASE RELASIONAL CBT SEKOLAH (PostgreSQL 16 / Supabase DDL + RLS)
-- Jalankan seluruh skrip ini di Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Pengaturan Satuan Pendidikan
CREATE TABLE IF NOT EXISTS public.institution_settings (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  school_name TEXT NOT NULL,
  logo_url TEXT NOT NULL DEFAULT '',
  academic_year TEXT NOT NULL DEFAULT '2025/2026',
  exam_event_name TEXT NOT NULL DEFAULT 'Asesmen Akhir Sekolah 2026',
  passing_score NUMERIC(5,2) NOT NULL DEFAULT 75.00,
  admin_pin_hash TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Daftar Jadwal Ujian
CREATE TABLE IF NOT EXISTS public.exams (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes >= 5 AND duration_minutes <= 360),
  exam_date TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  randomize_questions BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Daftar Peserta Ujian
CREATE TABLE IF NOT EXISTS public.participants (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  exam_number TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  nisn TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Bank Soal (Mendukung KaTeX & Gambar Stimulus/Opsi)
CREATE TABLE IF NOT EXISTS public.questions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  question_number INTEGER NOT NULL CHECK (question_number >= 1),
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
  correct_answer CHAR(1) NOT NULL CHECK (correct_answer IN ('A','B','C','D','E')),
  score_weight NUMERIC(6,2) NOT NULL DEFAULT 1.00,
  UNIQUE (exam_id, question_number)
);

-- 5. Sesi Ujian Peserta & Log Pelanggaran
CREATE TABLE IF NOT EXISTS public.exam_sessions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  end_time TIMESTAMPTZ,
  remaining_seconds INTEGER NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  violations_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed','disqualified')),
  ip_address TEXT NOT NULL DEFAULT '',
  UNIQUE (exam_id, participant_id)
);

-- 6. Jawaban Siswa per Butir Soal
CREATE TABLE IF NOT EXISTS public.student_answers (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  session_id TEXT NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option TEXT NOT NULL DEFAULT '' CHECK (selected_option IN ('','A','B','C','D','E')),
  is_doubtful BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, question_id)
);

-- 7. Rekapitulasi Nilai Akhir
CREATE TABLE IF NOT EXISTS public.exam_results (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  total_correct INTEGER NOT NULL DEFAULT 0,
  total_wrong INTEGER NOT NULL DEFAULT 0,
  total_empty INTEGER NOT NULL DEFAULT 0,
  final_score NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  passing_status TEXT NOT NULL CHECK (passing_status IN ('Lulus','Belum Lulus','Dicurigai Curang')),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (exam_id, participant_id)
);

-- Indeks Kinerja Konkurensi (100+ Peserta Bersamaan)
CREATE INDEX IF NOT EXISTS idx_questions_exam ON public.questions(exam_id, question_number);
CREATE INDEX IF NOT EXISTS idx_sessions_lookup ON public.exam_sessions(exam_id, participant_id);
CREATE INDEX IF NOT EXISTS idx_answers_session ON public.student_answers(session_id);
CREATE INDEX IF NOT EXISTS idx_results_exam ON public.exam_results(exam_id, final_score DESC);

-- Row Level Security (RLS)
ALTER TABLE public.institution_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_results ENABLE ROW LEVEL SECURITY;

-- Kebijakan RLS: service_role melewati RLS secara bawaan untuk sinkronisasi server aman;
-- akun admin terautentikasi dapat mengelola data, dan jadwal ujian aktif terbaca publik.
DROP POLICY IF EXISTS "admin_full_access_settings" ON public.institution_settings;
CREATE POLICY "admin_full_access_settings" ON public.institution_settings
  FOR ALL USING (auth.jwt() ->> 'role' = 'admin');

DROP POLICY IF EXISTS "admin_full_access_exams" ON public.exams;
CREATE POLICY "admin_full_access_exams" ON public.exams
  FOR ALL USING (auth.jwt() ->> 'role' = 'admin');

DROP POLICY IF EXISTS "public_read_active_exams" ON public.exams;
CREATE POLICY "public_read_active_exams" ON public.exams
  FOR SELECT USING (is_active = TRUE);

DROP POLICY IF EXISTS "admin_full_access_participants" ON public.participants;
CREATE POLICY "admin_full_access_participants" ON public.participants
  FOR ALL USING (auth.jwt() ->> 'role' = 'admin');

DROP POLICY IF EXISTS "admin_full_access_questions" ON public.questions;
CREATE POLICY "admin_full_access_questions" ON public.questions
  FOR ALL USING (auth.jwt() ->> 'role' = 'admin');

DROP POLICY IF EXISTS "admin_full_access_sessions" ON public.exam_sessions;
CREATE POLICY "admin_full_access_sessions" ON public.exam_sessions
  FOR ALL USING (auth.jwt() ->> 'role' = 'admin');

DROP POLICY IF EXISTS "admin_full_access_answers" ON public.student_answers;
CREATE POLICY "admin_full_access_answers" ON public.student_answers
  FOR ALL USING (auth.jwt() ->> 'role' = 'admin');

DROP POLICY IF EXISTS "admin_full_access_results" ON public.exam_results;
CREATE POLICY "admin_full_access_results" ON public.exam_results
  FOR ALL USING (auth.jwt() ->> 'role' = 'admin');

-- 8. Bucket Storage Gambar Stimulus Soal
INSERT INTO storage.buckets (id, name, public)
VALUES ('cbt-assets', 'cbt-assets', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "public_read_cbt_assets" ON storage.objects;
CREATE POLICY "public_read_cbt_assets" ON storage.objects
  FOR SELECT USING (bucket_id = 'cbt-assets');
