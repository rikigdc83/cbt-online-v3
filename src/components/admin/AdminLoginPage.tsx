import React, { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { InstitutionSettings } from '../../types/cbt';

interface AdminLoginPageProps {
  settings: InstitutionSettings;
  onAuthenticated: (token: string) => void;
  onBackToStudent: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  settings,
  onAuthenticated,
  onBackToStudent,
}) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsFirstSetup, setNeedsFirstSetup] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetch('/api/admin/auth/status')
      .then((res) => res.json())
      .then((data) => {
        if (!mounted) return;
        setNeedsFirstSetup(!data.envPinConfigured && !data.isPinClaimed);
      })
      .catch(() => {
        if (!mounted) return;
        setError('Gagal memeriksa status autentikasi server.');
      })
      .finally(() => {
        if (mounted) setStatusLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (pin.trim().length < 4) {
      setError('PIN Proktor minimal 4 karakter.');
      return;
    }

    if (needsFirstSetup && pin.trim() !== confirmPin.trim()) {
      setError('Konfirmasi PIN tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsFirstSetup ? '/api/admin/auth/claim' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Autentikasi gagal.');
        return;
      }
      onAuthenticated(String(data.token));
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <span className="text-lg font-bold text-slate-100">{settings.schoolName}</span>
          <button
            type="button"
            onClick={onBackToStudent}
            className="px-3.5 py-2 text-xs font-medium text-slate-300 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Login Peserta</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center shrink-0">
              {needsFirstSetup ? (
                <KeyRound className="w-5 h-5 text-emerald-400" />
              ) : (
                <Lock className="w-5 h-5 text-sky-400" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-100">
                {needsFirstSetup ? 'Pengaturan PIN Proktor Awal' : 'Login Administrator / Proktor'}
              </h1>
              <p className="text-xs text-slate-400">
                {needsFirstSetup
                  ? 'Buat PIN keamanan server untuk mengaktifkan Panel Proktor.'
                  : 'Masukkan PIN keamanan untuk mengelola ujian dan bank soal.'}
              </p>
            </div>
          </div>

          {statusLoading ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Memeriksa konfigurasi keamanan...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {needsFirstSetup && (
                <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-700/60 text-xs text-emerald-200 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Pengaturan pertama kali: PIN yang Anda buat akan di-hash di server menggunakan
                    algoritma scrypt dan mengunci akses proktor.
                  </span>
                </div>
              )}

              <div>
                <label htmlFor="admin-pin-input" className="block text-sm font-medium text-slate-300 mb-1.5">
                  {needsFirstSetup ? 'Buat PIN Proktor Baru' : 'PIN Proktor / Admin'}
                </label>
                <input
                  id="admin-pin-input"
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Minimal 4 karakter"
                  autoComplete="current-password"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              {needsFirstSetup && (
                <div>
                  <label
                    htmlFor="admin-pin-confirm"
                    className="block text-sm font-medium text-slate-300 mb-1.5"
                  >
                    Ulangi PIN Proktor
                  </label>
                  <input
                    id="admin-pin-confirm"
                    type="password"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="Ketik ulang PIN yang sama"
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-950/60 border border-red-500/60 text-xs text-red-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Memproses...'
                  : needsFirstSetup
                  ? 'Simpan PIN & Masuk Dashboard'
                  : 'Masuk Panel Proktor'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
