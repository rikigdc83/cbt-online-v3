import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  Copy,
  Check,
  Database,
  Shield,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  KeyRound,
  Trash2,
  BookOpen,
} from 'lucide-react';
import type {
  AdminOverviewResponse,
  SupabaseConfigResponse,
  SupabaseSyncResult,
  SupabaseTestResult,
} from '../../types/cbt';
import {
  auth,
  backupOverviewToFirestore,
  signInAdminWithGoogle,
  signOutAdminFirebase,
} from '../../lib/firebase';

interface ArchitectureBlueprintPanelProps {
  token: string;
  overview: AdminOverviewResponse;
}

const FALLBACK_SQL_DDL = `-- Lihat berkas lengkap /supabase/schema.sql atau muat ulang halaman untuk skrip DDL + RLS penuh.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
-- Tabel: institution_settings, exams, participants, questions, exam_sessions, student_answers, exam_results`;

const SUPABASE_SETUP_STEPS = [
  {
    step: 1,
    title: 'Buat Proyek Database Supabase',
    detail:
      'Masuk ke dashboard supabase.com, klik New Project, pilih region terdekat (disarankan Singapore / ap-southeast-1), lalu catat Database Password dengan aman.',
  },
  {
    step: 2,
    title: 'Jalankan Skema DDL & RLS (schema.sql)',
    detail:
      'Buka menu SQL Editor -> New query pada dashboard Supabase, salin atau unduh skrip SQL di bawah (berisi 7 tabel relasional, indeks konkurensi, dan kebijakan RLS), lalu tekan Run.',
  },
  {
    step: 3,
    title: 'Pastikan Bucket Storage Gambar Tersedia',
    detail:
      'Buka menu Storage dan pastikan bucket publik "cbt-assets" sudah terbentuk otomatis dari skrip SQL. Jika belum, buat bucket baru bernama "cbt-assets" dengan opsi Public bucket aktif.',
  },
  {
    step: 4,
    title: 'Salin URL Proyek & Kunci API',
    detail:
      'Buka Project Settings -> API, lalu salin Project URL (https://<project-ref>.supabase.co), anon / public key, serta service_role key (khusus server).',
  },
  {
    step: 5,
    title: 'Isi Pengaturan Koneksi API di Panel Admin',
    detail:
      'Masukkan Project URL, Anon Key, Service Role Key, dan nama bucket pada formulir di atas lalu klik Simpan Konfigurasi. Untuk produksi, Anda juga dapat mengisinya lewat Secrets Server (.env).',
  },
  {
    step: 6,
    title: 'Uji Koneksi & Sinkronkan Data CBT',
    detail:
      'Klik "Uji Koneksi API" untuk memverifikasi kesiapan 7 tabel dan bucket Storage, kemudian klik "Sinkronkan Database ke Supabase" agar data ujian, peserta, soal, dan nilai langsung tersimpan ke PostgreSQL.',
  },
];

export const ArchitectureBlueprintPanel: React.FC<ArchitectureBlueprintPanelProps> = ({
  token,
  overview,
}) => {
  const [copied, setCopied] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState(() => auth.currentUser);
  const [syncingFirestore, setSyncingFirestore] = useState(false);
  const [firestoreMsg, setFirestoreMsg] = useState<string | null>(null);
  const [firestoreErr, setFirestoreErr] = useState<string | null>(null);

  // Supabase connection state
  const [loadingSupabase, setLoadingSupabase] = useState(true);
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfigResponse | null>(null);
  const [schemaSql, setSchemaSql] = useState(FALLBACK_SQL_DDL);
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [anonKeyInput, setAnonKeyInput] = useState('');
  const [serviceRoleInput, setServiceRoleInput] = useState('');
  const [storageBucket, setStorageBucket] = useState('cbt-assets');
  const [autoSync, setAutoSync] = useState(false);

  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [syncingSupabase, setSyncingSupabase] = useState(false);
  const [clearingKeys, setClearingKeys] = useState(false);

  const [sbFeedback, setSbFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [testResult, setTestResult] = useState<SupabaseTestResult | null>(null);
  const [syncResult, setSyncResult] = useState<SupabaseSyncResult | null>(null);

  const loadSupabaseData = useCallback(async () => {
    setLoadingSupabase(true);
    try {
      const [cfgRes, schemaRes] = await Promise.all([
        fetch('/api/admin/supabase/config', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/admin/supabase/schema', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (cfgRes.ok) {
        const cfg = (await cfgRes.json()) as SupabaseConfigResponse;
        setSupabaseConfig(cfg);
        setSupabaseUrl(cfg.supabaseUrl || '');
        setStorageBucket(cfg.storageBucket || 'cbt-assets');
        setAutoSync(Boolean(cfg.autoSync));
      }

      if (schemaRes.ok) {
        const data = (await schemaRes.json()) as { sql?: string };
        if (data.sql) {
          setSchemaSql(data.sql);
        }
      }
    } catch {
      setSbFeedback({
        type: 'err',
        text: 'Gagal memuat konfigurasi integrasi Supabase dari server.',
      });
    } finally {
      setLoadingSupabase(false);
    }
  }, [token]);

  useEffect(() => {
    void loadSupabaseData();
  }, [loadSupabaseData]);

  const saveSupabaseConfig = async (): Promise<boolean> => {
    setSbFeedback(null);
    setSavingConfig(true);
    try {
      const res = await fetch('/api/admin/supabase/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          supabaseUrl: supabaseUrl.trim(),
          anonKey: anonKeyInput.trim() || undefined,
          serviceRoleKey: serviceRoleInput.trim() || undefined,
          storageBucket: storageBucket.trim() || 'cbt-assets',
          autoSync,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSbFeedback({
          type: 'err',
          text: data.error || 'Gagal menyimpan konfigurasi API Supabase.',
        });
        return false;
      }
      setSupabaseConfig(data as SupabaseConfigResponse);
      setAnonKeyInput('');
      setServiceRoleInput('');
      setSbFeedback({
        type: 'ok',
        text: 'Konfigurasi koneksi API Supabase berhasil disimpan dengan aman di server.',
      });
      return true;
    } catch {
      setSbFeedback({
        type: 'err',
        text: 'Terjadi kesalahan jaringan saat menyimpan konfigurasi Supabase.',
      });
      return false;
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSupabaseConfig();
  };

  const handleTestConnection = async () => {
    setSbFeedback(null);
    setTestResult(null);

    const hasPendingInput =
      supabaseUrl.trim() !== (supabaseConfig?.supabaseUrl || '') ||
      anonKeyInput.trim().length > 0 ||
      serviceRoleInput.trim().length > 0 ||
      storageBucket.trim() !== (supabaseConfig?.storageBucket || 'cbt-assets') ||
      autoSync !== Boolean(supabaseConfig?.autoSync);

    if (hasPendingInput && supabaseUrl.trim().length > 0) {
      const saved = await saveSupabaseConfig();
      if (!saved) return;
    }

    setTestingConn(true);
    try {
      const res = await fetch('/api/admin/supabase/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as SupabaseTestResult;
      setTestResult(data);
      setSbFeedback({
        type: data.ok ? 'ok' : 'err',
        text: data.message,
      });
      await loadSupabaseData();
    } catch {
      setSbFeedback({
        type: 'err',
        text: 'Gagal menguji koneksi ke endpoint Supabase.',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleSyncToSupabase = async () => {
    setSbFeedback(null);
    setSyncResult(null);
    setSyncingSupabase(true);
    try {
      const res = await fetch('/api/admin/supabase/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setSbFeedback({
          type: 'err',
          text: data.error || 'Gagal menyinkronkan data CBT ke Supabase.',
        });
        return;
      }
      setSyncResult(data as SupabaseSyncResult);
      setSbFeedback({
        type: 'ok',
        text: data.message || 'Sinkronisasi database ke Supabase selesai.',
      });
    } catch {
      setSbFeedback({
        type: 'err',
        text: 'Terjadi gangguan jaringan saat menyinkronkan database ke Supabase.',
      });
    } finally {
      setSyncingSupabase(false);
    }
  };

  const handleClearSavedKeys = async () => {
    if (!supabaseConfig?.supabaseUrl && !supabaseUrl.trim()) return;
    setSbFeedback(null);
    setClearingKeys(true);
    try {
      const targetUrl = supabaseUrl.trim() || supabaseConfig?.supabaseUrl || '';
      const res = await fetch('/api/admin/supabase/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          supabaseUrl: targetUrl,
          storageBucket: storageBucket.trim() || 'cbt-assets',
          autoSync,
          clearSavedKeys: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSbFeedback({
          type: 'err',
          text: data.error || 'Gagal menghapus kunci tersimpan.',
        });
        return;
      }
      setSupabaseConfig(data as SupabaseConfigResponse);
      setAnonKeyInput('');
      setServiceRoleInput('');
      setTestResult(null);
      setSbFeedback({
        type: 'ok',
        text: 'Kunci API tersimpan di database lokal berhasil dihapus.',
      });
    } finally {
      setClearingKeys(false);
    }
  };

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(schemaSql);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSql = () => {
    const blob = new Blob([schemaSql], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cbt-sekolah-supabase-schema.sql';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleGoogleConnect = async () => {
    setFirestoreErr(null);
    setFirestoreMsg(null);
    try {
      const user = await signInAdminWithGoogle();
      setFirebaseUser(user);
    } catch (err) {
      setFirestoreErr(err instanceof Error ? err.message : 'Gagal terhubung ke akun Google.');
    }
  };

  const handleCloudSync = async () => {
    setFirestoreErr(null);
    setFirestoreMsg(null);
    setSyncingFirestore(true);
    try {
      const count = await backupOverviewToFirestore(overview);
      setFirestoreMsg(
        `${count} dokumen ujian, peserta, dan nilai berhasil disinkronkan ke Firestore.`
      );
    } catch (err) {
      setFirestoreErr(err instanceof Error ? err.message : 'Gagal menyinkronkan ke Firestore.');
    } finally {
      setSyncingFirestore(false);
    }
  };

  const sourceLabel =
    supabaseConfig?.source === 'env'
      ? 'Secrets Server (.env)'
      : supabaseConfig?.source === 'database'
      ? 'Panel Admin (Tersimpan di Server)'
      : 'Belum Dikonfigurasi';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-100">
          Integrasi Database Supabase &amp; Cetak Biru Sistem
        </h2>
        <p className="text-sm text-slate-400">
          Atur koneksi API Supabase PostgreSQL 16, uji kesiapan 7 tabel beserta bucket gambar, dan
          sinkronkan data ujian dari panel Proktor.
        </p>
      </div>

      {/* Pengaturan Koneksi API Supabase */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Pengaturan Koneksi API Supabase
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Kunci API disimpan hanya di sisi server dan tidak pernah dikirim ulang dalam bentuk
                teks terbuka ke browser.
              </p>
            </div>
          </div>

          <div className="text-xs text-slate-300 space-y-0.5 md:text-right shrink-0">
            <div>
              <span className="text-slate-400">Sumber Aktif: </span>
              <span className="font-medium text-slate-100">
                {loadingSupabase ? 'Memuat...' : sourceLabel}
              </span>
            </div>
            {supabaseConfig?.lastTestStatus && (
              <div className="tabular-nums text-slate-400">
                <span>Uji Terakhir: </span>
                <span className="text-slate-200">{supabaseConfig.lastTestStatus}</span>
                {supabaseConfig.lastTestedAt && (
                  <span>
                    {' '}
                    ({new Date(supabaseConfig.lastTestedAt).toLocaleString('id-ID')})
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {supabaseConfig?.source === 'env' && (
          <div className="bg-sky-950/40 border border-sky-700/50 rounded-lg p-3 text-xs text-sky-200">
            Variabel environment server (<span className="font-mono">SUPABASE_URL</span> / kunci
            API) terdeteksi aktif dan diprioritaskan di atas pengaturan formulir UI.
          </div>
        )}

        <form onSubmit={handleSaveSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sb-url" className="block text-xs font-medium text-slate-300 mb-1.5">
                Supabase Project URL (HTTPS)
              </label>
              <input
                id="sb-url"
                type="url"
                required
                value={supabaseUrl}
                onChange={(e) => setSupabaseUrl(e.target.value)}
                placeholder="https://kodeproyekanda.supabase.co"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Diperoleh dari Project Settings -&gt; API -&gt; Project URL.
              </p>
            </div>

            <div>
              <label htmlFor="sb-bucket" className="block text-xs font-medium text-slate-300 mb-1.5">
                Nama Bucket Storage Gambar Soal
              </label>
              <input
                id="sb-bucket"
                type="text"
                required
                value={storageBucket}
                onChange={(e) => setStorageBucket(e.target.value)}
                placeholder="cbt-assets"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Huruf kecil, angka, titik, atau tanda hubung (bawaan: cbt-assets).
              </p>
            </div>

            <div>
              <label htmlFor="sb-anon" className="block text-xs font-medium text-slate-300 mb-1.5">
                Anon / Publishable Key
              </label>
              <input
                id="sb-anon"
                type="text"
                value={anonKeyInput}
                onChange={(e) => setAnonKeyInput(e.target.value)}
                placeholder={
                  supabaseConfig?.hasAnonKey
                    ? 'Kosongkan jika tetap memakai kunci tersimpan'
                    : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
                }
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-400 mt-1 font-mono">
                {supabaseConfig?.hasAnonKey
                  ? `Tersimpan: ${supabaseConfig.anonKeyMasked}`
                  : 'Belum ada Anon Key tersimpan.'}
              </p>
            </div>

            <div>
              <label
                htmlFor="sb-service"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Service Role Key (Server-Only / Melewati RLS)
              </label>
              <input
                id="sb-service"
                type="password"
                autoComplete="new-password"
                value={serviceRoleInput}
                onChange={(e) => setServiceRoleInput(e.target.value)}
                placeholder={
                  supabaseConfig?.hasServiceRoleKey
                    ? 'Kosongkan jika tetap memakai kunci tersimpan'
                    : 'Masukkan service_role secret key'
                }
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-400 mt-1 font-mono">
                {supabaseConfig?.hasServiceRoleKey
                  ? `Tersimpan (tersembunyi): ${supabaseConfig.serviceRoleKeyMasked}`
                  : 'Dibutuhkan untuk tombol Sinkronkan Database ke Supabase.'}
              </p>
            </div>
          </div>

          <div className="pt-1">
            <label
              htmlFor="sb-autosync"
              className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer"
            >
              <input
                id="sb-autosync"
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Aktifkan penanda sinkronisasi berkala ke Supabase</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={savingConfig || testingConn || syncingSupabase}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              {savingConfig ? 'Menyimpan...' : 'Simpan Konfigurasi'}
            </button>

            <button
              type="button"
              disabled={savingConfig || testingConn || syncingSupabase}
              onClick={() => void handleTestConnection()}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-xs font-semibold rounded-lg border border-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingConn ? 'animate-spin' : ''}`} />
              <span>{testingConn ? 'Menguji Koneksi...' : 'Uji Koneksi API'}</span>
            </button>

            <button
              type="button"
              disabled={savingConfig || testingConn || syncingSupabase}
              onClick={() => void handleSyncToSupabase()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>
                {syncingSupabase ? 'Menyinkronkan...' : 'Sinkronkan Database ke Supabase'}
              </span>
            </button>

            {(supabaseConfig?.hasAnonKey || supabaseConfig?.hasServiceRoleKey) && (
              <button
                type="button"
                disabled={clearingKeys || savingConfig}
                onClick={() => void handleClearSavedKeys()}
                className="px-3 py-2 bg-slate-950 hover:bg-red-950/70 disabled:opacity-50 text-red-300 text-xs font-medium rounded-lg border border-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearingKeys ? 'Menghapus...' : 'Hapus Kunci Tersimpan'}</span>
              </button>
            )}
          </div>
        </form>

        {sbFeedback && (
          <div
            role="status"
            className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
              sbFeedback.type === 'ok'
                ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                : 'bg-red-950/50 border-red-700/60 text-red-200'
            }`}
          >
            {sbFeedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <span>{sbFeedback.text}</span>
          </div>
        )}

        {/* Hasil Diagnostik Koneksi & Kesiapan 7 Tabel */}
        {testResult && testResult.tables.length > 0 && (
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                Hasil Pemeriksaan Tabel &amp; Storage Supabase
              </span>
              <span className="text-slate-400 font-mono tabular-nums">
                Bucket &quot;{storageBucket}&quot;:{' '}
                <span
                  className={
                    testResult.storageStatus === 'ready'
                      ? 'text-emerald-400 font-semibold'
                      : 'text-amber-300 font-semibold'
                  }
                >
                  {testResult.storageStatus === 'ready'
                    ? 'Tersedia'
                    : testResult.storageStatus === 'missing'
                    ? 'Belum Ditemukan'
                    : 'Tidak Diperiksa'}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              {testResult.tables.map((t) => (
                <div
                  key={t.table}
                  className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-slate-200 truncate">{t.table}</span>
                    {t.status === 'ready' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : t.status === 'rls_blocked' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">{t.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Hasil Sinkronisasi */}
        {syncResult && (
          <div className="bg-slate-950 border border-emerald-800/50 rounded-lg p-4 space-y-2">
            <p className="text-xs font-semibold text-emerald-300">
              Ringkasan Sinkronisasi ke Supabase ({new Date(syncResult.syncedAt).toLocaleString('id-ID')})
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
              {Object.entries(syncResult.counts).map(([tableName, rowCount]) => (
                <div
                  key={tableName}
                  className="bg-slate-900 border border-slate-800 rounded-lg p-2"
                >
                  <p className="font-mono text-[11px] text-slate-400 truncate">{tableName}</p>
                  <p className="text-sm font-mono tabular-nums font-bold text-slate-100 mt-0.5">
                    {rowCount} baris
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Petunjuk Konfigurasi & Koneksi Langsung Supabase */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-sky-400 shrink-0" />
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Petunjuk Konfigurasi &amp; Koneksi Langsung Database Supabase (Tahap demi Tahap)
            </h3>
            <p className="text-xs text-slate-400">
              Ikuti 6 tahapan berikut untuk menghubungkan aplikasi CBT ini dengan proyek PostgreSQL
              Supabase Anda.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SUPABASE_SETUP_STEPS.map((item) => (
            <div
              key={item.step}
              className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-1.5"
            >
              <p className="text-xs font-mono text-sky-400 font-semibold tabular-nums">
                TAHAP {item.step}
              </p>
              <p className="text-sm font-semibold text-slate-100">{item.title}</p>
              <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* PostgreSQL DDL Blueprint */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-sky-400 shrink-0" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Skema DDL PostgreSQL 16 / Supabase (7 Tabel + RLS + Bucket Storage)
              </h3>
              <p className="text-xs text-slate-400">
                Salin atau unduh berkas SQL ini lalu jalankan pada SQL Editor Supabase.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSql}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg border border-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh schema.sql</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopySql()}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg border border-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Tersalin' : 'Salin SQL'}</span>
            </button>
          </div>
        </div>
        <pre className="bg-slate-950 border border-slate-800 rounded-lg p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-80">
          {schemaSql}
        </pre>
      </section>

      {/* Firebase Cloud Backup */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Cloud className="w-5 h-5 text-sky-400 shrink-0" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Cadangan Cloud Firebase Firestore (Opsional)
              </h3>
              <p className="text-xs text-slate-400">
                {firebaseUser
                  ? `Terhubung sebagai ${firebaseUser.email}`
                  : 'Hubungkan akun Google Admin untuk mencadangkan data ujian ke Firestore.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {firebaseUser ? (
              <>
                <button
                  type="button"
                  disabled={syncingFirestore}
                  onClick={() => void handleCloudSync()}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {syncingFirestore ? 'Menyinkronkan...' : 'Cadangkan ke Firestore'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await signOutAdminFirebase();
                    setFirebaseUser(null);
                  }}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-lg border border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Putuskan
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleConnect()}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Hubungkan Akun Google Proktor
              </button>
            )}
          </div>
        </div>

        {firestoreMsg && (
          <p className="text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-700/60 rounded-lg p-3">
            {firestoreMsg}
          </p>
        )}
        {firestoreErr && (
          <p className="text-xs text-red-300 bg-red-950/50 border border-red-700/60 rounded-lg p-3">
            {firestoreErr}
          </p>
        )}
      </section>

      {/* PRD Security Summary */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 text-slate-100">
          <Shield className="w-5 h-5 text-emerald-400" />
          <h3 className="text-base font-semibold">Ringkasan Arsitektur Keamanan &amp; Konkurensi</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-slate-300">
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-1.5">
            <p className="font-semibold text-slate-100">1. Protokol Anti-Kecurangan</p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Fullscreen API lock, pemantauan event visibilitychange/blur/mouseleave (&ge;5 detik),
              pemblokiran klik kanan &amp; pintasan DevTools, serta diskualifikasi otomatis pada
              pelanggaran ke-3.
            </p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-1.5">
            <p className="font-semibold text-slate-100">2. Ketahanan Jaringan Luring</p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Setiap pilihan radio langsung tersimpan ke memori lokal, disinkronkan secara
              asinkron (debounced sync), dan tetap menjaga urutan soal deterministik jika terjadi
              muat ulang halaman.
            </p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-1.5">
            <p className="font-semibold text-slate-100">3. Isolasi Kunci Jawaban</p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Endpoint siswa tidak pernah mengirimkan kunci jawaban ke browser. Penilaian berbobot
              dieksekusi sepenuhnya di server saat pengiriman atau waktu habis.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
