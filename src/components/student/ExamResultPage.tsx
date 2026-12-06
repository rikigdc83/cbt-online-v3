import React from 'react';
import { Award, CheckCircle2, XCircle, Printer, LogOut, ShieldAlert } from 'lucide-react';
import type { ExamResultSummary, InstitutionSettings } from '../../types/cbt';

interface ExamResultPageProps {
  result: ExamResultSummary;
  settings: InstitutionSettings;
  onLogout: () => void;
}

export const ExamResultPage: React.FC<ExamResultPageProps> = ({
  result,
  settings,
  onLogout,
}) => {
  const isPass = result.passingStatus === 'Lulus';
  const isCheating = result.passingStatus === 'Dicurigai Curang';

  React.useEffect(() => {
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-xl p-8 space-y-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-6">
          <div className="space-y-1">
            <p className="text-xs text-slate-400">
              {settings.schoolName} · {settings.examEventName}
            </p>
            <h1 className="text-2xl font-bold text-slate-100">Rekapitulasi Nilai Akhir</h1>
            <p className="text-sm text-slate-400">
              {result.examTitle} ({result.subjectName})
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-400">Peserta</p>
            <p className="text-sm font-semibold text-slate-100">{result.fullName}</p>
            <p className="text-xs font-mono tabular-nums text-slate-400">
              {result.examNumber} · {result.className}
            </p>
          </div>
        </div>

        {/* Score Hero Summary */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="space-y-1 text-center sm:text-left">
            <p className="text-xs text-slate-400">Nilai Akhir Anda</p>
            <p className="text-5xl font-mono tabular-nums font-bold text-slate-100">
              {result.finalScore.toFixed(0)}
            </p>
            <p className="text-xs text-slate-400">
              Batas Ketuntasan (KKM): {settings.passingScore}
            </p>
          </div>

          <div
            className={`px-5 py-3 rounded-xl border flex items-center gap-3 ${
              isCheating
                ? 'bg-red-950/60 border-red-500/60 text-red-200'
                : isPass
                ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
                : 'bg-amber-950/60 border-amber-500/60 text-amber-200'
            }`}
          >
            {isCheating ? (
              <ShieldAlert className="w-6 h-6 text-red-400 shrink-0" />
            ) : isPass ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
            ) : (
              <XCircle className="w-6 h-6 text-amber-400 shrink-0" />
            )}
            <div>
              <p className="text-xs opacity-80">Status Kelulusan</p>
              <p className="text-base font-bold">{result.passingStatus}</p>
            </div>
          </div>
        </div>

        {/* Detailed Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-400">Benar</p>
            <p className="text-xl font-mono tabular-nums font-bold text-emerald-400 mt-1">
              {result.totalCorrect}
            </p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-400">Salah</p>
            <p className="text-xl font-mono tabular-nums font-bold text-red-400 mt-1">
              {result.totalWrong}
            </p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-400">Kosong</p>
            <p className="text-xl font-mono tabular-nums font-bold text-slate-300 mt-1">
              {result.totalEmpty}
            </p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
            <p className="text-xs text-slate-400">Total Soal</p>
            <p className="text-xl font-mono tabular-nums font-bold text-slate-100 mt-1">
              {result.totalQuestions}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800 pt-4">
          <span className="flex items-center gap-1.5">
            <Award className="w-4 h-4 text-slate-400" />
            <span>Selesai pada {new Date(result.completedAt).toLocaleString('id-ID')}</span>
          </span>
          <span className="font-mono tabular-nums">
            Pelanggaran Tercatat: {result.violationsCount}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="w-full sm:w-auto flex-1 py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium rounded-lg border border-slate-700 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Bukti Hasil Ujian</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full sm:w-auto flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar / Logout</span>
          </button>
        </div>
      </div>
    </div>
  );
};
