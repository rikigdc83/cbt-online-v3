import React, { useState } from 'react';
import type { StudentQuestion } from '../../types/cbt';
import type { LocalAnswerItem } from '../../hooks/useExamSession';

type FilterStatus = 'all' | 'answered' | 'unanswered' | 'doubtful';

interface QuestionNavigatorProps {
  questions: StudentQuestion[];
  currentIndex: number;
  answersMap: Record<string, LocalAnswerItem>;
  onSelectQuestion: (index: number) => void;
}

export const QuestionNavigator: React.FC<QuestionNavigatorProps> = ({
  questions,
  currentIndex,
  answersMap,
  onSelectQuestion,
}) => {
  const [filter, setFilter] = useState<FilterStatus>('all');

  const counts = React.useMemo(() => {
    let answered = 0;
    let doubtful = 0;
    let unanswered = 0;

    for (const q of questions) {
      const ans = answersMap[q.id];
      if (ans?.isDoubtful) {
        doubtful += 1;
      } else if (ans?.selectedOption) {
        answered += 1;
      } else {
        unanswered += 1;
      }
    }
    return { answered, doubtful, unanswered };
  }, [questions, answersMap]);

  const filteredItems = questions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => {
      const ans = answersMap[q.id];
      if (filter === 'answered') return Boolean(ans?.selectedOption) && !ans?.isDoubtful;
      if (filter === 'unanswered') return !ans?.selectedOption && !ans?.isDoubtful;
      if (filter === 'doubtful') return Boolean(ans?.isDoubtful);
      return true;
    });

  return (
    <aside className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col gap-4 h-fit">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <h2 className="text-sm font-semibold text-slate-100">Navigasi Soal</h2>
        <span className="text-xs font-mono tabular-nums text-slate-400">
          {counts.answered + counts.doubtful}/{questions.length} Terisi
        </span>
      </div>

      {/* Interactive Filter Buttons */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors whitespace-nowrap ${
            filter === 'all'
              ? 'bg-slate-800 text-slate-100 border border-slate-600'
              : 'bg-slate-950/60 text-slate-400 border border-slate-800 hover:text-slate-200'
          }`}
        >
          Semua ({questions.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('answered')}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors whitespace-nowrap ${
            filter === 'answered'
              ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-600/60'
              : 'bg-slate-950/60 text-slate-400 border border-slate-800 hover:text-slate-200'
          }`}
        >
          Sudah Dijawab ({counts.answered})
        </button>
        <button
          type="button"
          onClick={() => setFilter('unanswered')}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors whitespace-nowrap ${
            filter === 'unanswered'
              ? 'bg-slate-800 text-slate-200 border border-slate-500'
              : 'bg-slate-950/60 text-slate-400 border border-slate-800 hover:text-slate-200'
          }`}
        >
          Belum Dijawab ({counts.unanswered})
        </button>
        <button
          type="button"
          onClick={() => setFilter('doubtful')}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors whitespace-nowrap ${
            filter === 'doubtful'
              ? 'bg-amber-950/70 text-amber-300 border border-amber-500/60'
              : 'bg-slate-950/60 text-slate-400 border border-slate-800 hover:text-slate-200'
          }`}
        >
          Ragu-ragu ({counts.doubtful})
        </button>
      </div>

      {/* Color-Coded Question Grid */}
      <div className="grid grid-cols-5 gap-2" data-testid="question-grid">
        {filteredItems.length === 0 ? (
          <p className="col-span-5 text-xs text-slate-400 py-4 text-center">
            Tidak ada soal dengan status filter ini.
          </p>
        ) : (
          filteredItems.map(({ q, idx }) => {
            const ans = answersMap[q.id];
            const isActive = idx === currentIndex;
            const isDoubtful = Boolean(ans?.isDoubtful);
            const isAnswered = Boolean(ans?.selectedOption);

            let styleClass =
              'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-700';
            if (isActive) {
              styleClass =
                'bg-sky-600 border-sky-400 text-white ring-2 ring-sky-400/40';
            } else if (isDoubtful) {
              styleClass =
                'bg-amber-500/20 border-amber-500 text-amber-200 hover:bg-amber-500/30';
            } else if (isAnswered) {
              styleClass =
                'bg-emerald-600/25 border-emerald-500 text-emerald-200 hover:bg-emerald-600/35';
            }

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => onSelectQuestion(idx)}
                aria-label={`Soal nomor ${idx + 1}${isActive ? ', aktif' : isDoubtful ? ', ragu-ragu' : isAnswered ? ', sudah dijawab' : ', belum dijawab'}`}
                className={`h-10 rounded-lg border text-sm font-mono tabular-nums font-semibold flex flex-col items-center justify-center transition-colors ${styleClass}`}
              >
                <span>{idx + 1}</span>
                {ans?.selectedOption && (
                  <span className="text-[10px] leading-none opacity-85">
                    {ans.selectedOption}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Legend */}
      <div className="pt-3 border-t border-slate-800 grid grid-cols-2 gap-y-2 gap-x-3 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded bg-sky-600 border border-sky-400 shrink-0" />
          <span>Nomor Aktif</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded bg-emerald-600/40 border border-emerald-500 shrink-0" />
          <span>Sudah Dijawab</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded bg-amber-500/30 border border-amber-500 shrink-0" />
          <span>Ragu-ragu</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded bg-slate-800 border border-slate-700 shrink-0" />
          <span>Belum Dijawab</span>
        </div>
      </div>
    </aside>
  );
};
