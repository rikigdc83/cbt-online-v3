import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  AlertCircle,
  Lock,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import type { InstitutionSettings, PublicExamItem, StudentSessionPayload } from '../../types/cbt';

interface StudentLoginPageProps {
  settings: InstitutionSettings;
  exams: PublicExamItem[];
  onLoginSuccess: (payload: StudentSessionPayload) => void;
  onGoToAdmin: () => void;
}

interface LoginErrorModal {
  title: string;
  message: string;
  variant: 'not_found' | 'already_completed' | 'error';
}

type LookupStatus = 'idle' | 'loading' | 'found' | 'not_found';

export const StudentLoginPage: React.FC<StudentLoginPageProps> = ({
  settings,
  exams,
  onLoginSuccess,
  onGoToAdmin,
}) => {
  const [examNumber, setExamNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [participantClass, setParticipantClass] = useState('');
  const [lookupStatus, setLookupStatus] = useState<LookupStatus>('idle');
  const [lookupMessage, setLookupMessage] = useState('');
  const [selectedExamId, setSelectedExamId] = useState<string>(() => exams[0]?.id || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<LoginErrorModal | null>(null);

  useEffect(() => {
    if (!selectedExamId && exams.length > 0) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  useEffect(() => {
    const trimmed = examNumber.trim();
    if (!trimmed) {
      setFullName('');
      setParticipantClass('');
      setLookupStatus('idle');
      setLookupMessage('');
      return;
    }

    const controller = new AbortController();
    setLookupStatus('loading');
    setLookupMessage('');

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/student/lookup?examNumber=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setFullName('');
          setParticipantClass('');
          setLookupStatus('not_found');
          setLookupMessage('Data Nomor Ujian Tidak Terdaftar');
          return;
        }
        const data = (await res.json()) as {
          found?: boolean;
          fullName?: string;
          className?: string;
          message?: string;
        };
        if (data.found && data.fullName) {
          setFullName(data.fullName);
          setParticipantClass(data.className || '');
          setLookupStatus('found');
          setLookupMessage('');
        } else {
          setFullName('');
          setParticipantClass('');
          setLookupStatus('not_found');
          setLookupMessage(data.message || 'Data Nomor Ujian Tidak Terdaftar');
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setFullName('');
        setParticipantClass('');
        setLookupStatus('idle');
        setLookupMessage('');
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [examNumber]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examNumber.trim() || !selectedExamId) {
      setModalError({
        title: 'Data Belum Lengkap',
        message: 'Harap isi Nomor Peserta dan pilih mata pelajaran ujian.',
        variant: 'error',
      });
      return;
    }

    if (lookupStatus === 'not_found' || !fullName.trim()) {
      setModalError({
        title: 'Data tidak ditemukan',
        message: 'Data Nomor Ujian Tidak Terdaftar',
        variant: 'not_found',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examNumber: examNumber.trim(),
          fullName: fullName.trim(),
          examId: selectedExamId,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.code === 'NOT_FOUND') {
          setModalError({
            title: 'Data tidak ditemukan',
            message: 'Data Nomor Ujian Tidak Terdaftar',
            variant: 'not_found',
          });
          return;
        }
        if (data.code === 'ALREADY_COMPLETED') {
          setModalError({
            title: 'Sudah Ujian',
            message: 'Maaf Anda sudah mengikuti ujian ini. Jika ingin mengulang, silakan hubungi admin',
            variant: 'already_completed',
          });
          return;
        }
        setModalError({
          title: data.title || 'Akses Ditolak',
          message: data.message || 'Gagal memverifikasi data peserta.',
          variant: 'error',
        });
        return;
      }

      onLoginSuccess(data as StudentSessionPayload);
    } catch {
      setModalError({
        title: 'Koneksi Bermasalah',
        message: 'Tidak dapat terhubung ke server ujian. Pastikan jaringan sekolah aktif.',
        variant: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar (3-Zone Contract) */}
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            {settings.schoolName}
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-400">
            <span className="whitespace-nowrap shrink-0">{settings.examEventName}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap shrink-0">Tahun Pelajaran {settings.academicYear}</span>
          </nav>
          <button
            type="button"
            onClick={onGoToAdmin}
            className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
          >
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            <span>Portal Proktor</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Left Institutional Context Panel */}
        <section className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-8 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-700 bg-slate-950 flex items-center justify-center">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={`Logo ${settings.schoolName}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <BookOpen className="w-8 h-8 text-emerald-400" />
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-emerald-400">
                Ujian Berbasis Komputer (CBT)
              </p>
              <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-100 text-balance">
                {settings.examEventName}
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                Masukkan Nomor Peserta sesuai kartu ujian resmi untuk memverifikasi identitas Anda
                secara otomatis.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-3 text-sm text-slate-300">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <span>Mode layar penuh wajib aktif dan perpindahan tab dipantau otomatis.</span>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <span>Jawaban tersimpan seketika di memori lokal bila jaringan terputus.</span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 text-xs text-slate-400">
            Hubungi panitia atau proktor ruangan apabila nomor ujian Anda belum terdaftar.
          </div>
        </section>

        {/* Right Login Form */}
        <section className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-8 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto space-y-6">
            <div>
              <h2 className="text-xl font-bold text-slate-100">Login Peserta Ujian</h2>
              <p className="text-sm text-slate-400 mt-1">
                Ketik Nomor Peserta Anda untuk menampilkan nama lengkap secara otomatis.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="exam-number-input"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  Nomor Peserta
                </label>
                <div className="relative">
                  <input
                    id="exam-number-input"
                    type="text"
                    value={examNumber}
                    onChange={(e) => setExamNumber(e.target.value)}
                    placeholder="Masukkan nomor peserta ujian"
                    autoComplete="off"
                    className={`w-full px-3.5 py-2.5 pr-10 bg-slate-950 border rounded-lg text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none ${
                      lookupStatus === 'not_found'
                        ? 'border-red-500/80 focus:border-red-500'
                        : lookupStatus === 'found'
                        ? 'border-emerald-500/80 focus:border-emerald-500'
                        : 'border-slate-700 focus:border-emerald-500'
                    }`}
                  />
                  {lookupStatus === 'loading' && (
                    <Loader2
                      aria-hidden="true"
                      className="w-4 h-4 text-slate-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2"
                    />
                  )}
                  {lookupStatus === 'found' && (
                    <CheckCircle2
                      aria-hidden="true"
                      className="w-4 h-4 text-emerald-400 absolute right-3 top-1/2 -translate-y-1/2"
                    />
                  )}
                  {lookupStatus === 'not_found' && (
                    <AlertCircle
                      aria-hidden="true"
                      className="w-4 h-4 text-red-400 absolute right-3 top-1/2 -translate-y-1/2"
                    />
                  )}
                </div>

                {lookupStatus === 'not_found' && lookupMessage && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-red-400">
                    {lookupMessage}
                  </p>
                )}
                {lookupStatus === 'found' && participantClass && (
                  <p role="status" className="mt-1.5 text-xs text-emerald-400">
                    Peserta terverifikasi · Kelas {participantClass}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="full-name-input"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  Nama Peserta
                </label>
                <input
                  id="full-name-input"
                  type="text"
                  readOnly
                  value={fullName}
                  placeholder="Terisi otomatis sesuai nomor peserta"
                  autoComplete="off"
                  className="w-full px-3.5 py-2.5 bg-slate-950/70 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none cursor-default"
                />
              </div>

              <div>
                <label
                  htmlFor="exam-select"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  Pilih Ujian
                </label>
                <select
                  id="exam-select"
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  {exams.length === 0 ? (
                    <option value="">Belum ada ujian aktif</option>
                  ) : (
                    exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.title} ({ex.subjectName} · {ex.durationMinutes} menit · {ex.questionCount}{' '}
                        soal)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || exams.length === 0 || lookupStatus === 'loading'}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                <span>{isSubmitting ? 'Memverifikasi...' : 'Mulai Ujian'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* Error / Already Completed Modal */}
      {modalError && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-full max-w-md bg-slate-900 border border-red-500/60 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-950 border border-red-700 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-red-400" />
              </div>
              <h3 className="text-lg font-semibold text-slate-100">{modalError.title}</h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">{modalError.message}</p>
            <button
              type="button"
              onClick={() => setModalError(null)}
              className="w-full py-2 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium rounded-lg border border-slate-700 transition-colors cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
