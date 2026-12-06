import React, { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ExamResultSummary, InstitutionSettings, PublicExamItem } from '../../types/cbt';

interface ResultsAndExportPanelProps {
  settings: InstitutionSettings;
  exams: PublicExamItem[];
  results: ExamResultSummary[];
}

export const ResultsAndExportPanel: React.FC<ResultsAndExportPanelProps> = ({
  settings,
  exams,
  results,
}) => {
  const [filterExamId, setFilterExamId] = useState<string>('all');

  const filteredResults =
    filterExamId === 'all' ? results : results.filter((r) => r.examId === filterExamId);

  const handleExportExcel = () => {
    const rows = filteredResults.map((r, index) => ({
      No: index + 1,
      'Nomor Peserta': r.examNumber,
      'Nama Lengkap': r.fullName,
      Kelas: r.className,
      'Mata Pelajaran': r.subjectName,
      'Judul Ujian': r.examTitle,
      Benar: r.totalCorrect,
      Salah: r.totalWrong,
      Kosong: r.totalEmpty,
      'Nilai Akhir': r.finalScore,
      Pelanggaran: r.violationsCount,
      Status: r.passingStatus,
      'Waktu Selesai': new Date(r.completedAt).toLocaleString('id-ID'),
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Nilai');
    XLSX.writeFile(wb, `Rekap_Nilai_CBT_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text(`${settings.schoolName} — ${settings.examEventName}`, 14, 16);
    doc.setFontSize(10);
    doc.text(
      `Tahun Pelajaran: ${settings.academicYear} | Batas Ketuntasan (KKM): ${settings.passingScore}`,
      14,
      23
    );

    autoTable(doc, {
      startY: 30,
      head: [
        [
          'No',
          'No. Peserta',
          'Nama Peserta',
          'Kelas',
          'Mata Ujian',
          'Benar',
          'Salah',
          'Kosong',
          'Nilai',
          'Pelanggaran',
          'Status',
        ],
      ],
      body: filteredResults.map((r, idx) => [
        idx + 1,
        r.examNumber,
        r.fullName,
        r.className,
        r.examTitle,
        r.totalCorrect,
        r.totalWrong,
        r.totalEmpty,
        r.finalScore.toFixed(1),
        r.violationsCount,
        r.passingStatus,
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    doc.save(`Rekap_Nilai_CBT_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100">Rekapitulasi Nilai &amp; Ekspor</h2>
          <p className="text-sm text-slate-400">
            Matriks hasil ujian seluruh peserta dan unduhan laporan Excel / PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter ujian untuk rekap nilai"
            value={filterExamId}
            onChange={(e) => setFilterExamId(e.target.value)}
            className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-slate-100"
          >
            <option value="all">Semua Ujian ({results.length})</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={filteredResults.length === 0}
            onClick={handleExportExcel}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export Excel</span>
          </button>

          <button
            type="button"
            disabled={filteredResults.length === 0}
            onClick={handleExportPDF}
            className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs text-slate-400 bg-slate-950/60">
              <th className="py-3 px-4 font-medium">No. Peserta</th>
              <th className="py-3 px-4 font-medium">Nama Lengkap</th>
              <th className="py-3 px-4 font-medium">Kelas</th>
              <th className="py-3 px-4 font-medium">Mata Ujian</th>
              <th className="py-3 px-4 font-medium text-right">Benar / Salah / Kosong</th>
              <th className="py-3 px-4 font-medium text-right">Pelanggaran</th>
              <th className="py-3 px-4 font-medium text-right">Nilai Akhir</th>
              <th className="py-3 px-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {filteredResults.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-400">
                  Belum ada data hasil ujian yang dikirim.
                </td>
              </tr>
            ) : (
              filteredResults.map((r) => (
                <tr key={r.id} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-300">
                    {r.examNumber}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-100">{r.fullName}</td>
                  <td className="py-3 px-4 text-slate-400">{r.className}</td>
                  <td className="py-3 px-4 text-slate-300">{r.examTitle}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                    {r.totalCorrect} / {r.totalWrong} / {r.totalEmpty}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                    {r.violationsCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-100">
                    {r.finalScore.toFixed(1)}
                  </td>
                  <td
                    className={`py-3 px-4 font-medium ${
                      r.passingStatus === 'Dicurigai Curang'
                        ? 'text-red-400'
                        : r.passingStatus === 'Lulus'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {r.passingStatus}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
