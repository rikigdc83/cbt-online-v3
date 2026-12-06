import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarClock,
  BookOpenCheck,
  BarChart3,
  RotateCcw,
  Database,
  LogOut,
  Plus,
  Trash2,
  Upload,
  Download,
  Search,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { AdminOverviewResponse } from '../../types/cbt';
import { QuestionBankPanel } from './QuestionBankPanel';
import { ResultsAndExportPanel } from './ResultsAndExportPanel';
import { ArchitectureBlueprintPanel } from './ArchitectureBlueprintPanel';

type AdminTab =
  | 'overview'
  | 'participants'
  | 'exams'
  | 'questions'
  | 'results'
  | 'reset'
  | 'blueprint';

interface AdminDashboardPageProps {
  token: string;
  onLogout: () => void;
  onSettingsUpdated: () => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  token,
  onLogout,
  onSettingsUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Settings form state
  const [schoolName, setSchoolName] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [examEventName, setExamEventName] = useState('');
  const [passingScore, setPassingScore] = useState(75);
  const [logoUrl, setLogoUrl] = useState('');

  // Change PIN form state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');

  // Participant form & search
  const [participantSearch, setParticipantSearch] = useState('');
  const [newExamNumber, setNewExamNumber] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newClassName, setNewClassName] = useState('');
  const [newNisn, setNewNisn] = useState('');

  // Exam form
  const [examTitle, setExamTitle] = useState('');
  const [examSubject, setExamSubject] = useState('');
  const [examDuration, setExamDuration] = useState(90);
  const [examDate, setExamDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [examActive, setExamActive] = useState(true);
  const [examRandomize, setExamRandomize] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data = (await res.json()) as AdminOverviewResponse;
      setOverview(data);
      setSchoolName(data.settings.schoolName);
      setAcademicYear(data.settings.academicYear);
      setExamEventName(data.settings.examEventName);
      setPassingScore(data.settings.passingScore);
      setLogoUrl(data.settings.logoUrl);
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        schoolName,
        academicYear,
        examEventName,
        passingScore: Number(passingScore),
        logoUrl,
      }),
    });
    if (!res.ok) {
      const d = await res.json();
      showToast('err', d.error || 'Gagal menyimpan profil sekolah.');
      return;
    }
    showToast('ok', 'Profil satuan pendidikan berhasil disimpan.');
    await loadOverview();
    onSettingsUpdated();
  };

  const handleLogoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dataUrl: String(reader.result || '') }),
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setLogoUrl(String(data.url));
        showToast('ok', 'Logo diunggah. Klik Simpan Profil untuk menerapkan.');
      } else {
        showToast('err', data.error || 'Gagal mengunggah logo.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/auth/change-pin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPin, newPin }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('err', data.error || 'Gagal mengganti PIN.');
      return;
    }
    setCurrentPin('');
    setNewPin('');
    showToast('ok', 'PIN Proktor berhasil diperbarui.');
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/participants', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        examNumber: newExamNumber,
        fullName: newFullName,
        className: newClassName,
        nisn: newNisn,
        isActive: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('err', data.error || 'Gagal menambah peserta.');
      return;
    }
    setNewExamNumber('');
    setNewFullName('');
    setNewClassName('');
    setNewNisn('');
    showToast('ok', 'Peserta berhasil ditambahkan.');
    await loadOverview();
  };

  const handleDownloadParticipantTemplate = () => {
    const sample = [
      {
        'Nomor Peserta': '2026-101',
        'Nama Lengkap': 'Citra Dewi',
        Kelas: 'XII IPA 1',
        NISN: '0089991101',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template Peserta');
    XLSX.writeFile(wb, 'Template_Import_Peserta_CBT.xlsx');
  };

  const handleImportExcel = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

        const mapped = rows
          .map((r) => ({
            examNumber: String(r['Nomor Peserta'] || r['examNumber'] || r['no_peserta'] || '').trim(),
            fullName: String(r['Nama Lengkap'] || r['Nama'] || r['fullName'] || '').trim(),
            className: String(r['Kelas'] || r['className'] || 'XII').trim(),
            nisn: String(r['NISN'] || r['nisn'] || '').trim(),
            isActive: true,
          }))
          .filter((item) => item.examNumber.length >= 2 && item.fullName.length >= 2);

        if (mapped.length === 0) {
          showToast('err', 'Berkas Excel tidak memiliki kolom Nomor Peserta & Nama Lengkap yang valid.');
          return;
        }

        const res = await fetch('/api/admin/participants/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ participants: mapped }),
        });
        const resp = await res.json();
        if (!res.ok) {
          showToast('err', resp.error || 'Gagal mengimpor data peserta.');
          return;
        }
        showToast('ok', `${resp.importedCount} data peserta berhasil diimpor.`);
        await loadOverview();
      } catch {
        showToast('err', 'Gagal membaca berkas Excel/CSV.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/exams', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: examTitle,
        subjectName: examSubject,
        durationMinutes: Number(examDuration),
        examDate,
        isActive: examActive,
        randomizeQuestions: examRandomize,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('err', data.error || 'Gagal membuat jadwal ujian.');
      return;
    }
    setExamTitle('');
    setExamSubject('');
    showToast('ok', 'Jadwal ujian berhasil dibuat.');
    await loadOverview();
    onSettingsUpdated();
  };

  const handleToggleExamField = async (
    examId: string,
    field: 'isActive' | 'randomizeQuestions'
  ) => {
    if (!overview) return;
    const target = overview.exams.find((x) => x.id === examId);
    if (!target) return;
    await fetch(`/api/admin/exams/${examId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: target.title,
        subjectName: target.subjectName,
        durationMinutes: target.durationMinutes,
        examDate: target.examDate,
        isActive: field === 'isActive' ? !target.isActive : target.isActive,
        randomizeQuestions:
          field === 'randomizeQuestions' ? !target.randomizeQuestions : target.randomizeQuestions,
      }),
    });
    await loadOverview();
    onSettingsUpdated();
  };

  const handleResetSession = async (sessionId: string) => {
    const res = await fetch(`/api/admin/sessions/${sessionId}/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      showToast('ok', 'Sesi peserta berhasil di-reset. Peserta dapat login dan mengulang ujian.');
      await loadOverview();
    } else {
      showToast('err', 'Gagal me-reset sesi peserta.');
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Ringkasan & Profil', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'participants', label: 'Manajemen Peserta', icon: <Users className="w-4 h-4" /> },
    { id: 'exams', label: 'Daftar Ujian', icon: <CalendarClock className="w-4 h-4" /> },
    { id: 'questions', label: 'Bank Soal', icon: <BookOpenCheck className="w-4 h-4" /> },
    { id: 'results', label: 'Rekap Nilai & Ekspor', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'reset', label: 'Reset Peserta', icon: <RotateCcw className="w-4 h-4" /> },
    { id: 'blueprint', label: 'Integrasi Supabase', icon: <Database className="w-4 h-4" /> },
  ];

  if (loading || !overview) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
        Memuat Panel Proktor...
      </div>
    );
  }

  const filteredParticipants = overview.participants.filter(
    (p) =>
      p.fullName.toLowerCase().includes(participantSearch.toLowerCase()) ||
      p.examNumber.toLowerCase().includes(participantSearch.toLowerCase()) ||
      p.className.toLowerCase().includes(participantSearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      {/* Left Sidebar Navigation */}
      <aside className="w-full lg:w-64 bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-800 p-4 flex flex-col justify-between shrink-0">
        <div className="space-y-6">
          <div className="px-2 py-1">
            <p className="text-xs text-emerald-400 font-medium">Panel Proktor CBT</p>
            <h1 className="text-base font-bold text-slate-100 truncate">
              {overview.settings.schoolName}
            </h1>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-sky-600/20 text-sky-300 border border-sky-500/40'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="mt-4 lg:mt-0 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 bg-slate-950 hover:bg-slate-800 border border-slate-800 flex items-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-slate-400" />
          <span>Keluar Proktor</span>
        </button>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="border-b border-slate-800 px-6 py-4 flex items-center justify-between gap-4 bg-slate-950">
          <div className="text-sm text-slate-400">
            <span>{overview.settings.examEventName}</span>
            <span className="mx-2" aria-hidden="true">
              /
            </span>
            <span className="text-slate-100 font-medium">
              {navItems.find((i) => i.id === activeTab)?.label}
            </span>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            KKM {overview.settings.passingScore}
          </span>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-6">
          {feedback && (
            <div
              role="status"
              className={`p-3.5 rounded-lg border text-sm flex items-center gap-2.5 ${
                feedback.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-600/60 text-emerald-200'
                  : 'bg-red-950/60 border-red-600/60 text-red-200'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* TAB 1: Overview & Institution Profile */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <p className="text-xs text-slate-400">Total Siswa Terdaftar</p>
                  <p className="text-2xl font-mono tabular-nums font-bold text-slate-100 mt-1">
                    {overview.stats.totalParticipants}
                  </p>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <p className="text-xs text-slate-400">Total Ujian Selesai</p>
                  <p className="text-2xl font-mono tabular-nums font-bold text-emerald-400 mt-1">
                    {overview.stats.totalCompleted}
                  </p>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <p className="text-xs text-slate-400">Belum Ujian</p>
                  <p className="text-2xl font-mono tabular-nums font-bold text-amber-400 mt-1">
                    {overview.stats.totalNotStarted}
                  </p>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <p className="text-xs text-slate-400">Rata-rata Nilai</p>
                  <p className="text-2xl font-mono tabular-nums font-bold text-sky-400 mt-1">
                    {overview.stats.averageScore.toFixed(1)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <form
                  onSubmit={handleSaveSettings}
                  className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-4">
                  <h2 className="text-base font-bold text-slate-100">
                    Profil Satuan Pendidikan &amp; Acara Ujian
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="school-name" className="block text-xs text-slate-400 mb-1">
                        Nama Sekolah
                      </label>
                      <input
                        id="school-name"
                        type="text"
                        required
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="academic-year" className="block text-xs text-slate-400 mb-1">
                        Tahun Pelajaran
                      </label>
                      <input
                        id="academic-year"
                        type="text"
                        required
                        value={academicYear}
                        onChange={(e) => setAcademicYear(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="event-name" className="block text-xs text-slate-400 mb-1">
                        Nama Acara Ujian
                      </label>
                      <input
                        id="event-name"
                        type="text"
                        required
                        value={examEventName}
                        onChange={(e) => setExamEventName(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="passing-score" className="block text-xs text-slate-400 mb-1">
                        Batas Ketuntasan (KKM)
                      </label>
                      <input
                        id="passing-score"
                        type="number"
                        min={0}
                        max={100}
                        value={passingScore}
                        onChange={(e) => setPassingScore(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 bg-slate-950 border border-slate-800 rounded-lg p-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {logoUrl && (
                        <img
                          src={logoUrl}
                          alt="Logo Sekolah"
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded object-cover border border-slate-700"
                        />
                      )}
                      <span className="text-xs text-slate-400 truncate">
                        Logo Institusi Sekolah
                      </span>
                    </div>
                    <label className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 rounded-lg border border-slate-700 cursor-pointer shrink-0 flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Unggah Logo</span>
                      <input
                        type="file"
                        aria-label="Unggah Logo Institusi Sekolah"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleLogoUpload(file);
                        }}
                      />
                    </label>
                  </div>
                  </div>

                  <button
                    type="submit"
                    className="w-fit px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    Simpan Profil Sekolah
                  </button>
                </form>

                {/* Security PIN Update */}
                <form
                  onSubmit={handleChangePin}
                  className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-4">
                  <h2 className="text-base font-bold text-slate-100">Keamanan PIN Admin</h2>
                  <div>
                    <label htmlFor="cur-pin" className="block text-xs text-slate-400 mb-1">
                      PIN Saat Ini
                    </label>
                    <input
                      id="cur-pin"
                      type="password"
                      required
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-pin" className="block text-xs text-slate-400 mb-1">
                      PIN Baru (Minimal 4 karakter)
                    </label>
                    <input
                      id="new-pin"
                      type="password"
                      required
                      minLength={4}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100"
                    />
                  </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    Perbarui PIN Proktor
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 2: Participants */}
          {activeTab === 'participants' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-100">Manajemen Peserta Ujian</h2>
                  <p className="text-sm text-slate-400">
                    Tambah peserta satuan atau impor massal menggunakan template Excel (.xlsx).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadParticipantTemplate}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Template Excel</span>
                  </button>
                  <label className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Excel / CSV</span>
                    <input
                      type="file"
                      aria-label="Import Data Peserta Excel atau CSV"
                      accept=".xlsx,.xls,.csv"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleImportExcel(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              <form
                onSubmit={handleAddParticipant}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
              >
                <div>
                  <label htmlFor="p-num" className="block text-xs text-slate-400 mb-1">
                    Nomor Peserta
                  </label>
                  <input
                    id="p-num"
                    type="text"
                    required
                    value={newExamNumber}
                    onChange={(e) => setNewExamNumber(e.target.value)}
                    placeholder="2026-007"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="p-name" className="block text-xs text-slate-400 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    id="p-name"
                    type="text"
                    required
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    placeholder="Nama Siswa"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="p-class" className="block text-xs text-slate-400 mb-1">
                    Kelas
                  </label>
                  <input
                    id="p-class"
                    type="text"
                    required
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    placeholder="XII IPA 1"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="p-nisn" className="block text-xs text-slate-400 mb-1">
                    NISN / ID
                  </label>
                  <input
                    id="p-nisn"
                    type="text"
                    value={newNisn}
                    onChange={(e) => setNewNisn(e.target.value)}
                    placeholder="0081234599"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  className="py-2 px-4 bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah</span>
                </button>
              </form>

              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-800 flex items-center gap-3">
                  <Search className="w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    aria-label="Cari peserta"
                    value={participantSearch}
                    onChange={(e) => setParticipantSearch(e.target.value)}
                    placeholder="Cari nomor peserta, nama, atau kelas..."
                    className="bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none flex-1"
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs text-slate-400 bg-slate-950/60">
                        <th className="py-3 px-4 font-medium">No. Peserta</th>
                        <th className="py-3 px-4 font-medium">Nama Lengkap</th>
                        <th className="py-3 px-4 font-medium">Kelas</th>
                        <th className="py-3 px-4 font-medium">NISN</th>
                        <th className="py-3 px-4 font-medium text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {filteredParticipants.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-200">
                            {p.examNumber}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-100">{p.fullName}</td>
                          <td className="py-3 px-4 text-slate-400">{p.className}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-400">
                            {p.nisn || '-'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              aria-label={`Hapus peserta ${p.fullName}`}
                              onClick={async () => {
                                await fetch(`/api/admin/participants/${p.id}`, {
                                  method: 'DELETE',
                                  headers: { Authorization: `Bearer ${token}` },
                                });
                                await loadOverview();
                              }}
                              className="px-2.5 py-1 text-xs text-red-300 bg-slate-800 hover:bg-red-950 rounded border border-slate-700 cursor-pointer"
                            >
                              Hapus
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Exams */}
          {activeTab === 'exams' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-100">Manajemen Daftar Ujian</h2>
                <p className="text-sm text-slate-400">
                  Atur mata pelajaran, durasi pengerjaan, status aktif, dan pengacakan soal.
                </p>
              </div>

              <form
                onSubmit={handleCreateExam}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
              >
                <div className="lg:col-span-2">
                  <label htmlFor="ex-title" className="block text-xs text-slate-400 mb-1">
                    Judul Ujian
                  </label>
                  <input
                    id="ex-title"
                    type="text"
                    required
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="Contoh: Biologi Molekuler"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="ex-subj" className="block text-xs text-slate-400 mb-1">
                    Mata Pelajaran
                  </label>
                  <input
                    id="ex-subj"
                    type="text"
                    required
                    value={examSubject}
                    onChange={(e) => setExamSubject(e.target.value)}
                    placeholder="Biologi"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="ex-dur" className="block text-xs text-slate-400 mb-1">
                    Durasi (Menit)
                  </label>
                  <input
                    id="ex-dur"
                    type="number"
                    min={5}
                    max={360}
                    value={examDuration}
                    onChange={(e) => setExamDuration(Number(e.target.value) || 60)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="ex-date" className="block text-xs text-slate-400 mb-1">
                    Tanggal
                  </label>
                  <input
                    id="ex-date"
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  className="py-2 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Ujian</span>
                </button>
                <div className="lg:col-span-6 flex flex-wrap items-center gap-6 pt-1 text-xs text-slate-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={examActive}
                      onChange={(e) => setExamActive(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>Langsung Aktifkan Ujian</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={examRandomize}
                      onChange={(e) => setExamRandomize(e.target.checked)}
                      className="accent-sky-500"
                    />
                    <span>Acak Urutan Soal per Peserta</span>
                  </label>
                </div>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {overview.exams.map((ex) => (
                  <div
                    key={ex.id}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-base font-bold text-slate-100">{ex.title}</h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {ex.subjectName} · {ex.durationMinutes} menit · {ex.questionCount} soal ·{' '}
                          {ex.examDate}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Hapus ujian ${ex.title}`}
                        onClick={async () => {
                          await fetch(`/api/admin/exams/${ex.id}`, {
                            method: 'DELETE',
                            headers: { Authorization: `Bearer ${token}` },
                          });
                          await loadOverview();
                          onSettingsUpdated();
                        }}
                        className="p-1.5 bg-slate-800 hover:bg-red-950 text-red-300 rounded-lg border border-slate-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => void handleToggleExamField(ex.id, 'isActive')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                          ex.isActive
                            ? 'bg-emerald-950/60 border-emerald-600/60 text-emerald-300'
                            : 'bg-slate-950 border-slate-700 text-slate-400'
                        }`}
                      >
                        {ex.isActive ? 'Status: Aktif' : 'Status: Nonaktif'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleExamField(ex.id, 'randomizeQuestions')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                          ex.randomizeQuestions
                            ? 'bg-sky-950/60 border-sky-600/60 text-sky-300'
                            : 'bg-slate-950 border-slate-700 text-slate-400'
                        }`}
                      >
                        {ex.randomizeQuestions ? 'Acak Soal: Aktif' : 'Urutan Tetap'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: Question Bank */}
          {activeTab === 'questions' && (
            <QuestionBankPanel
              token={token}
              exams={overview.exams}
              onChanged={() => void loadOverview()}
            />
          )}

          {/* TAB 5: Results & Export */}
          {activeTab === 'results' && (
            <ResultsAndExportPanel
              settings={overview.settings}
              exams={overview.exams}
              results={overview.results}
            />
          )}

          {/* TAB 6: Reset Participant */}
          {activeTab === 'reset' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-100">Reset Status Peserta Ujian</h2>
                <p className="text-sm text-slate-400">
                  Pulihkan sesi peserta yang mengalami gangguan perangkat atau terkunci akibat
                  pelanggaran tak disengaja agar dapat mengikuti ujian kembali.
                </p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400 bg-slate-950/60">
                      <th className="py-3 px-4 font-medium">No. Peserta</th>
                      <th className="py-3 px-4 font-medium">Nama Lengkap</th>
                      <th className="py-3 px-4 font-medium">Mata Ujian</th>
                      <th className="py-3 px-4 font-medium text-right">Terjawab</th>
                      <th className="py-3 px-4 font-medium text-right">Pelanggaran</th>
                      <th className="py-3 px-4 font-medium">Status Sesi</th>
                      <th className="py-3 px-4 font-medium text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {overview.sessions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400">
                          Belum ada sesi ujian yang aktif maupun selesai.
                        </td>
                      </tr>
                    ) : (
                      overview.sessions.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-200">
                            {s.examNumber}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-100">{s.fullName}</td>
                          <td className="py-3 px-4 text-slate-300">{s.examTitle}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                            {s.answeredCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                            {s.violationsCount} / 3
                          </td>
                          <td
                            className={`py-3 px-4 font-medium ${
                              s.status === 'disqualified'
                                ? 'text-red-400'
                                : s.status === 'completed'
                                ? 'text-emerald-400'
                                : 'text-sky-400'
                            }`}
                          >
                            {s.status === 'disqualified'
                              ? 'Terkunci (Dicurigai Curang)'
                              : s.status === 'completed'
                              ? 'Selesai'
                              : 'Sedang Mengerjakan'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => void handleResetSession(s.id)}
                              className="px-3 py-1.5 text-xs font-medium bg-amber-950/70 hover:bg-amber-900 text-amber-200 border border-amber-600/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Reset Peserta</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7: Integrasi Supabase & Arsitektur */}
          {activeTab === 'blueprint' && (
            <ArchitectureBlueprintPanel token={token} overview={overview} />
          )}
        </main>
      </div>
    </div>
  );
};
