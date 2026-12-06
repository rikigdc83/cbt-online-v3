import React, { useCallback, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Send,
  WifiOff,
  CheckCircle2,
  ZoomIn,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import type { OptionKey } from '../../lib/cbt-rules';
import type { ExamResultSummary, StudentSessionPayload } from '../../types/cbt';
import { useExamSession } from '../../hooks/useExamSession';
import { useAntiCheat } from '../../hooks/useAntiCheat';
import { MathRenderer } from '../cbt/MathRenderer';
import { CountdownTimer } from '../cbt/CountdownTimer';
import { QuestionNavigator } from '../cbt/QuestionNavigator';
import { AntiCheatGuard } from '../cbt/AntiCheatGuard';

interface ExamWorkspacePageProps {
  sessionPayload: StudentSessionPayload;
  onExamCompleted: (result: ExamResultSummary) => void;
}

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

export const ExamWorkspacePage: React.FC<ExamWorkspacePageProps> = ({
  sessionPayload,
  onExamCompleted,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [imageErrorMap, setImageErrorMap] = useState<Record<string, boolean>>({});
  const [hasEnteredExam, setHasEnteredExam] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });

  const {
    answersMap,
    isOnline,
    syncStatus,
    isSubmitting,
    selectOption,
    toggleDoubtful,
    recordViolation,
    submitExam,
  } = useExamSession(sessionPayload, onExamCompleted);

  const handleForceDisqualify = useCallback(async () => {
    await submitExam(true);
  }, [submitExam]);

  const antiCheat = useAntiCheat({
    enabled: hasEnteredExam,
    initialViolations: sessionPayload.session.violationsCount,
    onRecordViolation: recordViolation,
    onForceDisqualify: handleForceDisqualify,
  });

  const handleEnterFullscreenAndStart = useCallback(async () => {
    await antiCheat.requestFullscreen();
    setHasEnteredExam(true);
  }, [antiCheat]);

  const handleTimeUp = useCallback(() => {
    void submitExam(false);
  }, [submitExam]);

  const questions = sessionPayload.questions;
  const currentQ = questions[currentIndex];

  const summaryCounts = React.useMemo(() => {
    let answered = 0;
    let doubtful = 0;
    let empty = 0;
    for (const q of questions) {
      const a = answersMap[q.id];
      if (a?.isDoubtful) doubtful += 1;
      if (a?.selectedOption) answered += 1;
      else empty += 1;
    }
    return { answered, doubtful, empty };
  }, [questions, answersMap]);

  if (!currentQ) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 max-w-md text-center space-y-3">
          <p className="text-base font-semibold">Belum Ada Soal Pada Ujian Ini</p>
          <p className="text-sm text-slate-400">
            Hubungi panitia atau proktor ujian untuk menambahkan bank soal terlebih dahulu.
          </p>
        </div>
      </div>
    );
  }

  const currentAnswer = answersMap[currentQ.id];
  const optionEntries: Array<{ key: OptionKey; text: string; img: string }> = [
    { key: 'A', text: currentQ.optionA, img: currentQ.optionAImage },
    { key: 'B', text: currentQ.optionB, img: currentQ.optionBImage },
    { key: 'C', text: currentQ.optionC, img: currentQ.optionCImage },
    { key: 'D', text: currentQ.optionD, img: currentQ.optionDImage },
    { key: 'E', text: currentQ.optionE, img: currentQ.optionEImage },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col select-none">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-slate-100 truncate">
              {sessionPayload.exam.title}
            </h1>
            <p className="text-xs text-slate-400 truncate hidden sm:block">
              {sessionPayload.participant.fullName} · {sessionPayload.participant.examNumber} ·{' '}
              {questions.length} Soal
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isOnline && syncStatus !== 'offline' && (
              <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-400">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>{syncStatus === 'pending' ? 'Menyinkronkan...' : 'Tersimpan'}</span>
              </div>
            )}

            <CountdownTimer
              startTimeIso={sessionPayload.session.startTime}
              durationMinutes={sessionPayload.exam.durationMinutes}
              onTimeUp={handleTimeUp}
            />

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="px-3 sm:px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Akhiri Ujian / Kirim</span>
            </button>
          </div>
        </div>
      </header>

      {(!isOnline || syncStatus === 'offline') && (
        <div
          role="status"
          className="bg-amber-950/80 border-b border-amber-500/60 px-4 py-2 text-amber-200 text-xs font-medium flex items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Koneksi Terputus - Jawaban Disimpan di Memori Lokal</span>
        </div>
      )}

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar Navigator */}
        <div className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-20">
          <QuestionNavigator
            questions={questions}
            currentIndex={currentIndex}
            answersMap={answersMap}
            onSelectQuestion={setCurrentIndex}
          />
        </div>

        {/* Center Question Sheet */}
        <section className="lg:col-span-8 xl:col-span-9 bg-slate-900 border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3 text-sm">
              <span className="font-mono tabular-nums font-semibold text-sky-400">
                Soal {currentIndex + 1} dari {questions.length}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-400">Bobot {currentQ.scoreWeight}</span>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-amber-300 font-medium">
              <input
                type="checkbox"
                checked={Boolean(currentAnswer?.isDoubtful)}
                onChange={() => toggleDoubtful(currentQ.id)}
                className="w-4 h-4 rounded border-slate-600 bg-slate-950 accent-amber-500 cursor-pointer"
              />
              <span>Ragu-ragu</span>
            </label>
          </div>

          {/* Stimulus Image */}
          {currentQ.imageUrl && (
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
              {imageErrorMap[currentQ.imageUrl] ? (
                <div className="h-40 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
                  <ImageIcon className="w-6 h-6" />
                  <span>Gambar stimulus tidak dapat dimuat</span>
                </div>
              ) : (
                <div className="relative group flex justify-center">
                  <img
                    src={currentQ.imageUrl}
                    alt={`Stimulus soal nomor ${currentIndex + 1}`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setImageErrorMap((prev) => ({ ...prev, [currentQ.imageUrl]: true }))
                    }
                    className="max-h-72 w-auto rounded object-contain bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setZoomedImageUrl(currentQ.imageUrl)}
                    aria-label="Perbesar gambar soal"
                    className="absolute bottom-2 right-2 px-2.5 py-1.5 bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 rounded-md text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Perbesar</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Question Body */}
          <div className="text-base sm:text-[17px] text-slate-100 leading-relaxed">
            <MathRenderer text={currentQ.questionText} />
          </div>

          {/* Multiple Choice Options A - E */}
          <div className="space-y-3 pt-2" role="radiogroup" aria-label="Pilihan Jawaban">
            {optionEntries.map((opt) => {
              const isSelected = currentAnswer?.selectedOption === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => selectOption(currentQ.id, opt.key)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3.5 cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-950/40 border-emerald-500 text-slate-100'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-600 hover:bg-slate-900'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg border text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                      isSelected
                        ? 'bg-emerald-600 border-emerald-400 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {opt.key}
                  </span>
                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="text-sm sm:text-base">
                      <MathRenderer text={opt.text} />
                    </div>
                    {opt.img && !imageErrorMap[opt.img] && (
                      <img
                        src={opt.img}
                        alt={`Gambar pilihan ${opt.key}`}
                        referrerPolicy="no-referrer"
                        onError={() => setImageErrorMap((prev) => ({ ...prev, [opt.img]: true }))}
                        className="max-h-36 rounded border border-slate-700 bg-white object-contain"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bottom Action Bar */}
          <div className="pt-6 border-t border-slate-800 flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-sm font-medium rounded-lg border border-slate-700 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Sebelumnya</span>
            </button>

            <span className="text-xs sm:text-sm font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
              <span className="hidden sm:inline">Soal </span>
              {currentIndex + 1}
              <span className="hidden sm:inline"> dari </span>
              <span className="sm:hidden"> / </span>
              {questions.length}
            </span>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="px-4 py-2.5 bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Selesai</span>
              </button>
            )}
          </div>
        </section>
      </main>

      {/* Anti-Cheat Engine Guard */}
      <AntiCheatGuard
        requireFullscreenStart={!hasEnteredExam}
        fullscreenWarning={antiCheat.fullscreenWarning}
        warningMessage={antiCheat.warningMessage}
        violationsCount={antiCheat.violationsCount}
        shortcutNotice={antiCheat.shortcutNotice}
        onEnterFullscreen={handleEnterFullscreenAndStart}
        onDismissWarning={antiCheat.dismissWarning}
        onDismissFullscreenWarning={antiCheat.dismissFullscreenWarning}
      />

      {/* Image Zoom Modal */}
      {zoomedImageUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="relative max-w-4xl w-full bg-slate-900 border border-slate-700 rounded-xl p-4">
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              aria-label="Tutup tampilan perbesar gambar"
              className="absolute top-3 right-3 p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomedImageUrl}
              alt="Perbesaran gambar stimulus soal"
              referrerPolicy="no-referrer"
              className="w-full max-h-[80vh] object-contain rounded bg-white"
            />
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl p-6 space-y-5"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-100">Kirim Jawaban?</h2>
              <p className="text-sm text-slate-400 mt-1">
                Pastikan semua jawaban sudah diisi. Setelah dikirim, ujian tidak dapat diubah
                kembali.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center bg-slate-950 border border-slate-800 rounded-lg p-3">
              <div>
                <p className="text-xs text-slate-400">Terjawab</p>
                <p className="text-lg font-mono tabular-nums font-bold text-emerald-400">
                  {summaryCounts.answered}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Ragu-ragu</p>
                <p className="text-lg font-mono tabular-nums font-bold text-amber-400">
                  {summaryCounts.doubtful}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Kosong</p>
                <p className="text-lg font-mono tabular-nums font-bold text-slate-300">
                  {summaryCounts.empty}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void submitExam(false)}
                className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {isSubmitting ? 'Mengirim...' : 'Kirim Sekarang'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowSubmitModal(false)}
                className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-lg border border-slate-700 transition-colors cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
