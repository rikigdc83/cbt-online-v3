import React, { useEffect, useState } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  Eye,
  Upload,
  X,
  Sigma,
  Check,
} from 'lucide-react';
import type { OptionKey } from '../../lib/cbt-rules';
import type { AdminQuestion, PublicExamItem } from '../../types/cbt';
import { MathRenderer } from '../cbt/MathRenderer';

interface QuestionBankPanelProps {
  token: string;
  exams: PublicExamItem[];
  onChanged: () => void;
}

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

const LATEX_SNIPPETS: Array<{ label: string; snippet: string }> = [
  { label: 'Pecahan', snippet: '$\\frac{a}{b}$' },
  { label: 'Akar', snippet: '$\\sqrt{b^2 - 4ac}$' },
  { label: 'Pangkat', snippet: '$x^{2} + y^{2}$' },
  { label: 'Integral', snippet: '$$\\int_{0}^{1} f(x)\\,dx$$' },
  { label: 'Limit', snippet: '$\\lim_{x \\to 0} \\frac{\\sin x}{x}$' },
  { label: 'Kimia', snippet: '$\\text{H}_2\\text{SO}_4$' },
];

interface QuestionFormState {
  questionNumber: number;
  questionText: string;
  imageUrl: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  optionAImage: string;
  optionBImage: string;
  optionCImage: string;
  optionDImage: string;
  optionEImage: string;
  correctAnswer: OptionKey;
  scoreWeight: number;
}

const emptyForm = (nextNumber: number): QuestionFormState => ({
  questionNumber: nextNumber,
  questionText: '',
  imageUrl: '',
  optionA: '',
  optionB: '',
  optionC: '',
  optionD: '',
  optionE: '',
  optionAImage: '',
  optionBImage: '',
  optionCImage: '',
  optionDImage: '',
  optionEImage: '',
  correctAnswer: 'A',
  scoreWeight: 10,
});

export const QuestionBankPanel: React.FC<QuestionBankPanelProps> = ({
  token,
  exams,
  onChanged,
}) => {
  const [selectedExamId, setSelectedExamId] = useState<string>(() => exams[0]?.id || '');
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<QuestionFormState>(() => emptyForm(1));
  const [previewQuestion, setPreviewQuestion] = useState<AdminQuestion | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedExamId && exams.length > 0) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  const loadQuestions = React.useCallback(async () => {
    if (!selectedExamId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/exams/${selectedExamId}/questions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        const list = (data.questions || []) as AdminQuestion[];
        setQuestions(list);
        if (!editingId) {
          setForm(emptyForm(list.length + 1));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedExamId, token, editingId]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const handleImageUpload = async (
    file: File,
    field:
      | 'imageUrl'
      | 'optionAImage'
      | 'optionBImage'
      | 'optionCImage'
      | 'optionDImage'
      | 'optionEImage'
  ) => {
    setErrorMessage(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const res = await fetch('/api/admin/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ dataUrl }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMessage(data.error || 'Gagal mengunggah gambar.');
          return;
        }
        setForm((prev) => ({ ...prev, [field]: String(data.url) }));
      } catch {
        setErrorMessage('Gagal mengunggah gambar ke server.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!selectedExamId) return;

    const url = editingId
      ? `/api/admin/questions/${editingId}`
      : `/api/admin/exams/${selectedExamId}/questions`;
    const method = editingId ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMessage(data.error || 'Gagal menyimpan soal.');
      return;
    }

    setStatusMessage(editingId ? 'Soal berhasil diperbarui.' : 'Soal baru berhasil ditambahkan.');
    setEditingId(null);
    await loadQuestions();
    onChanged();
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/admin/questions/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      if (editingId === id) {
        setEditingId(null);
      }
      await loadQuestions();
      onChanged();
    }
  };

  const startEdit = (q: AdminQuestion) => {
    setEditingId(q.id);
    setForm({
      questionNumber: q.questionNumber,
      questionText: q.questionText,
      imageUrl: q.imageUrl,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      optionE: q.optionE,
      optionAImage: q.optionAImage,
      optionBImage: q.optionBImage,
      optionCImage: q.optionCImage,
      optionDImage: q.optionDImage,
      optionEImage: q.optionEImage,
      correctAnswer: q.correctAnswer,
      scoreWeight: q.scoreWeight,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100">Manajemen Bank Soal</h2>
          <p className="text-sm text-slate-400">
            Susun wacana soal dengan rumus LaTeX/KaTeX dan gambar stimulus.
          </p>
        </div>
        <div className="w-full sm:w-72">
          <label htmlFor="bank-exam-select" className="sr-only">
            Pilih Mata Pelajaran Ujian
          </label>
          <select
            id="bank-exam-select"
            value={selectedExamId}
            onChange={(e) => {
              setSelectedExamId(e.target.value);
              setEditingId(null);
            }}
            className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title} ({ex.questionCount} soal)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Editor + Live Preview Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-base font-semibold text-slate-100">
              {editingId ? 'Edit Butir Soal' : 'Tambah Butir Soal Baru'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(emptyForm(questions.length + 1));
                }}
                className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Batal Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="q-number" className="block text-xs font-medium text-slate-400 mb-1">
                No. Urut
              </label>
              <input
                id="q-number"
                type="number"
                min={1}
                value={form.questionNumber}
                onChange={(e) =>
                  setForm((f) => ({ ...f, questionNumber: Number(e.target.value) || 1 }))
                }
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="q-weight" className="block text-xs font-medium text-slate-400 mb-1">
                Bobot Soal
              </label>
              <input
                id="q-weight"
                type="number"
                min={1}
                step="0.5"
                value={form.scoreWeight}
                onChange={(e) =>
                  setForm((f) => ({ ...f, scoreWeight: Number(e.target.value) || 1 }))
                }
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="q-correct" className="block text-xs font-medium text-slate-400 mb-1">
                Kunci Jawaban
              </label>
              <select
                id="q-correct"
                value={form.correctAnswer}
                onChange={(e) =>
                  setForm((f) => ({ ...f, correctAnswer: e.target.value as OptionKey }))
                }
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm font-mono text-emerald-300"
              >
                {OPTION_KEYS.map((k) => (
                  <option key={k} value={k}>
                    Pilihan {k}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* LaTeX Helper Toolbar */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="q-text" className="text-xs font-medium text-slate-400">
                Wacana / Pertanyaan (Mendukung $LaTeX$)
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {LATEX_SNIPPETS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        questionText: `${f.questionText}${f.questionText ? ' ' : ''}${item.snippet}`,
                      }))
                    }
                    className="px-2 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Sigma className="w-3 h-3 text-sky-400" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="q-text"
              rows={4}
              required
              value={form.questionText}
              onChange={(e) => setForm((f) => ({ ...f, questionText: e.target.value }))}
              placeholder="Contoh: Tentukan nilai energi $E = mc^2$ jika..."
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Stimulus Image Upload */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-lg p-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-300">Gambar Stimulus (Opsional)</p>
              <p className="text-xs text-slate-500 truncate">
                {form.imageUrl || 'Belum ada gambar terunggah'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {form.imageUrl && (
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, imageUrl: '' }))}
                  className="px-2.5 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 cursor-pointer"
                >
                  Hapus
                </button>
              )}
              <label className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded border border-slate-700 flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Unggah Gambar</span>
                <input
                  type="file"
                  aria-label="Unggah Gambar Stimulus Soal"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImageUpload(file, 'imageUrl');
                  }}
                />
              </label>
            </div>
          </div>

          {/* Options A-E */}
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-slate-400">Opsi Jawaban A – E</p>
            {OPTION_KEYS.map((key) => {
              const textField = `option${key}` as
                | 'optionA'
                | 'optionB'
                | 'optionC'
                | 'optionD'
                | 'optionE';
              const imgField = `option${key}Image` as
                | 'optionAImage'
                | 'optionBImage'
                | 'optionCImage'
                | 'optionDImage'
                | 'optionEImage';
              return (
                <div key={key} className="flex items-center gap-2">
                  <span className="w-7 h-9 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono font-bold flex items-center justify-center shrink-0 text-slate-300">
                    {key}
                  </span>
                  <input
                    type="text"
                    required
                    aria-label={`Teks opsi ${key}`}
                    value={form[textField]}
                    onChange={(e) => setForm((f) => ({ ...f, [textField]: e.target.value }))}
                    placeholder={`Jawaban ${key} (mendukung $LaTeX$)`}
                    className="flex-1 px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                  <label
                    title={`Unggah gambar opsi ${key}`}
                    className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs text-slate-300 cursor-pointer shrink-0 flex items-center gap-1"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {form[imgField] && <Check className="w-3 h-3 text-emerald-400" />}
                    <input
                      type="file"
                      aria-label={`Unggah Gambar Pilihan ${key}`}
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleImageUpload(file, imgField);
                      }}
                    />
                  </label>
                </div>
              );
            })}
          </div>

          {errorMessage && (
            <p className="text-xs text-red-300 bg-red-950/50 border border-red-700/60 rounded-lg p-2.5">
              {errorMessage}
            </p>
          )}
          {statusMessage && (
            <p className="text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-700/60 rounded-lg p-2.5">
              {statusMessage}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{editingId ? 'Simpan Perubahan Soal' : 'Simpan ke Bank Soal'}</span>
          </button>
        </form>

        {/* Live KaTeX Preview Card */}
        <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-200 border-b border-slate-800 pb-3">
            Pratinjau Langsung (KaTeX)
          </h3>
          {form.imageUrl && (
            <img
              src={form.imageUrl}
              alt="Pratinjau stimulus"
              referrerPolicy="no-referrer"
              className="max-h-48 rounded border border-slate-700 bg-white object-contain mx-auto"
            />
          )}
          <div className="text-sm text-slate-100 bg-slate-950 border border-slate-800 rounded-lg p-4 min-h-24">
            {form.questionText ? (
              <MathRenderer text={form.questionText} />
            ) : (
              <span className="text-slate-500">
                Ketik soal di sebelah kiri untuk melihat hasil render rumus matematika...
              </span>
            )}
          </div>
          <div className="space-y-2">
            {OPTION_KEYS.map((key) => {
              const textField = `option${key}` as
                | 'optionA'
                | 'optionB'
                | 'optionC'
                | 'optionD'
                | 'optionE';
              const isCorrect = form.correctAnswer === key;
              return (
                <div
                  key={key}
                  className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
                    isCorrect
                      ? 'bg-emerald-950/40 border-emerald-600/60 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-300'
                  }`}
                >
                  <span className="font-mono font-bold">{key}.</span>
                  <MathRenderer text={form[textField] || '...'} />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Existing Question List */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">
            Daftar Butir Soal ({questions.length})
          </h3>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-slate-400">Memuat bank soal...</div>
        ) : questions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Belum ada soal pada ujian ini. Tambahkan soal melalui formulir di atas.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {questions.map((q) => (
              <div
                key={q.id}
                className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-800/30 transition-colors"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span className="font-mono tabular-nums font-bold text-sky-400">
                      Soal #{q.questionNumber}
                    </span>
                    <span>·</span>
                    <span>Kunci: {q.correctAnswer}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">Bobot: {q.scoreWeight}</span>
                  </div>
                  <div className="text-sm text-slate-200 line-clamp-2">
                    <MathRenderer text={q.questionText} />
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewQuestion(q)}
                    aria-label={`Pratinjau soal ${q.questionNumber}`}
                    className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Pratinjau</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(q)}
                    aria-label={`Edit soal ${q.questionNumber}`}
                    className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-sky-300 rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(q.id)}
                    aria-label={`Hapus soal ${q.questionNumber}`}
                    className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-red-950 text-red-300 rounded-lg border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Question Preview Modal */}
      {previewQuestion && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100">
                Pratinjau Kartu Soal #{previewQuestion.questionNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewQuestion(null)}
                aria-label="Tutup pratinjau soal"
                className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewQuestion.imageUrl && (
              <img
                src={previewQuestion.imageUrl}
                alt="Stimulus soal"
                referrerPolicy="no-referrer"
                className="max-h-56 rounded border border-slate-700 bg-white object-contain mx-auto"
              />
            )}
            <div className="text-base text-slate-100">
              <MathRenderer text={previewQuestion.questionText} />
            </div>
            <div className="space-y-2">
              {(['A', 'B', 'C', 'D', 'E'] as OptionKey[]).map((key) => {
                const val = previewQuestion[`option${key}` as keyof AdminQuestion] as string;
                const isRight = previewQuestion.correctAnswer === key;
                return (
                  <div
                    key={key}
                    className={`p-3 rounded-lg border text-sm flex items-center gap-3 ${
                      isRight
                        ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="font-mono font-bold">{key}.</span>
                    <MathRenderer text={val} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
