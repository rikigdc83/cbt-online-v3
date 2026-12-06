import React, { useEffect, useState } from 'react';
import { Clock, AlertTriangle } from 'lucide-react';
import { computeRemainingSeconds, formatCountdown } from '../../lib/cbt-rules';

interface CountdownTimerProps {
  startTimeIso: string;
  durationMinutes: number;
  onTimeUp: () => void;
}

export const CountdownTimer: React.FC<CountdownTimerProps> = ({
  startTimeIso,
  durationMinutes,
  onTimeUp,
}) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    computeRemainingSeconds(startTimeIso, durationMinutes, Date.now())
  );

  useEffect(() => {
    setSecondsLeft(computeRemainingSeconds(startTimeIso, durationMinutes, Date.now()));
    let fired = false;

    const interval = window.setInterval(() => {
      const next = computeRemainingSeconds(startTimeIso, durationMinutes, Date.now());
      setSecondsLeft(next);
      if (next <= 0 && !fired) {
        fired = true;
        window.clearInterval(interval);
        onTimeUp();
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [startTimeIso, durationMinutes, onTimeUp]);

  const isCritical = secondsLeft < 300;

  return (
    <div
      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-mono tabular-nums transition-colors ${
        isCritical
          ? 'bg-red-950/60 border-red-500/60 text-red-300'
          : 'bg-slate-900 border-slate-700 text-slate-100'
      }`}
      aria-label={`Sisa waktu ujian ${formatCountdown(secondsLeft)}`}
    >
      {isCritical ? (
        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
      ) : (
        <Clock className="w-4 h-4 text-slate-400 shrink-0" />
      )}
      <span>{formatCountdown(secondsLeft)}</span>
      {isCritical && <span className="text-xs font-sans font-medium text-red-300">Kritis</span>}
    </div>
  );
};
