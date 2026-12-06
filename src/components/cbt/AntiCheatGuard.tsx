import React from 'react';
import { Maximize2, ShieldAlert, AlertTriangle } from 'lucide-react';

interface AntiCheatGuardProps {
  requireFullscreenStart: boolean;
  fullscreenWarning: boolean;
  warningMessage: string | null;
  violationsCount: number;
  shortcutNotice: string | null;
  onEnterFullscreen: () => Promise<void>;
  onDismissWarning: () => void;
  onDismissFullscreenWarning: () => void;
}

export const AntiCheatGuard: React.FC<AntiCheatGuardProps> = ({
  requireFullscreenStart,
  fullscreenWarning,
  warningMessage,
  violationsCount,
  shortcutNotice,
  onEnterFullscreen,
  onDismissWarning,
  onDismissFullscreenWarning,
}) => {
  return (
    <>
      {shortcutNotice && (
        <div
          role="status"
          className="fixed bottom-20 right-6 z-40 flex items-center gap-2.5 bg-slate-900 border border-amber-500/60 text-amber-200 px-4 py-2.5 rounded-lg text-sm shadow-lg"
        >
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{shortcutNotice}</span>
        </div>
      )}

      {requireFullscreenStart && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-950 border border-emerald-700 flex items-center justify-center shrink-0">
                <Maximize2 className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-100">
                  Mode Layar Penuh Diperlukan
                </h2>
                <p className="text-xs text-slate-400">
                  Protokol Integritas Ujian Nasional CBT
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
              <p>
                Ujian hanya dapat dimulai dalam mode layar penuh. Sistem memantau perpindahan tab,
                jendela, dan menonaktifkan aksi salin-tempel.
              </p>
              <p className="text-xs text-amber-300">
                Toleransi pelanggaran maksimal 2 kali. Pelanggaran ke-3 akan mengakhiri ujian secara
                otomatis.
              </p>
            </div>

            <button
              type="button"
              onClick={onEnterFullscreen}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Masuk Layar Penuh &amp; Mulai Ujian
            </button>
          </div>
        </div>
      )}

      {!requireFullscreenStart && fullscreenWarning && !warningMessage && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-amber-500/60 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-amber-300">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold">Anda Keluar dari Mode Layar Penuh</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Harap tetap berada di mode layar penuh selama mengerjakan ujian untuk menjaga
              integritas sesi Anda.
            </p>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onEnterFullscreen}
                className="flex-1 py-2 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                Kembali ke Layar Penuh
              </button>
              <button
                type="button"
                onClick={onDismissFullscreenWarning}
                className="py-2 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium rounded-lg border border-slate-700 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {warningMessage && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-full max-w-md bg-slate-900 border border-red-500/70 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-3 text-red-400">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <div>
                <h2 className="text-lg font-semibold text-slate-100">
                  Peringatan Integritas Ujian
                </h2>
                <p className="text-xs font-mono text-red-300">
                  Catatan Pelanggaran: {violationsCount} / 3
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">{warningMessage}</p>
            <button
              type="button"
              onClick={async () => {
                onDismissWarning();
                await onEnterFullscreen();
              }}
              className="w-full py-2.5 px-4 bg-red-600 hover:bg-red-500 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              Saya Mengerti &amp; Kembali ke Ujian
            </button>
          </div>
        </div>
      )}
    </>
  );
};
