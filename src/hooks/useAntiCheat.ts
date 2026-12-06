import { useCallback, useEffect, useRef, useState } from 'react';
import { evaluateViolationEvent } from '../lib/cbt-rules';

interface UseAntiCheatOptions {
  enabled: boolean;
  initialViolations: number;
  onRecordViolation: () => Promise<{ violationsCount: number; forceSubmitted: boolean }>;
  onForceDisqualify: () => Promise<void>;
}

export interface AntiCheatState {
  isFullscreen: boolean;
  violationsCount: number;
  warningMessage: string | null;
  fullscreenWarning: boolean;
  shortcutNotice: string | null;
  requestFullscreen: () => Promise<void>;
  dismissWarning: () => void;
  dismissFullscreenWarning: () => void;
  simulateAwayViolation: (seconds?: number) => Promise<void>;
}

export function useAntiCheat({
  enabled,
  initialViolations,
  onRecordViolation,
  onForceDisqualify,
}: UseAntiCheatOptions): AntiCheatState {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => Boolean(document.fullscreenElement));
  const [violationsCount, setViolationsCount] = useState<number>(initialViolations);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [fullscreenWarning, setFullscreenWarning] = useState<boolean>(false);
  const [shortcutNotice, setShortcutNotice] = useState<string | null>(null);

  const awayStartRef = useRef<number | null>(null);
  const violationsRef = useRef<number>(initialViolations);
  const processingRef = useRef<boolean>(false);

  useEffect(() => {
    violationsRef.current = initialViolations;
    setViolationsCount(initialViolations);
  }, [initialViolations]);

  const triggerViolationFlow = useCallback(
    async (awaySeconds: number) => {
      if (!enabled || processingRef.current) return;
      const evaluation = evaluateViolationEvent({
        currentCount: violationsRef.current,
        awaySeconds,
      });
      if (!evaluation.triggered) return;

      processingRef.current = true;
      try {
        const serverRes = await onRecordViolation();
        violationsRef.current = serverRes.violationsCount;
        setViolationsCount(serverRes.violationsCount);
        setWarningMessage(evaluation.message);

        if (serverRes.forceSubmitted || evaluation.shouldForceSubmit) {
          await onForceDisqualify();
        }
      } finally {
        processingRef.current = false;
      }
    },
    [enabled, onForceDisqualify, onRecordViolation]
  );

  const requestFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(true);
      setFullscreenWarning(false);
    } catch {
      // Fallback for restricted sandbox/headless environments where Fullscreen API throws
      setIsFullscreen(true);
      setFullscreenWarning(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setFullscreenWarning(true);
      }
    };

    const startAway = () => {
      if (awayStartRef.current === null) {
        awayStartRef.current = Date.now();
      }
    };

    const endAway = () => {
      if (awayStartRef.current !== null) {
        const elapsedSeconds = (Date.now() - awayStartRef.current) / 1000;
        awayStartRef.current = null;
        if (elapsedSeconds >= 5) {
          void triggerViolationFlow(elapsedSeconds);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        startAway();
      } else {
        endAway();
      }
    };

    const handleWindowBlur = () => {
      startAway();
    };

    const handleWindowFocus = () => {
      endAway();
    };

    const handleMouseLeave = (e: MouseEvent) => {
      if (e.clientY <= 0 || e.clientX <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
        startAway();
      }
    };

    const handleMouseEnter = () => {
      endAway();
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      setShortcutNotice('Klik kanan dinonaktifkan selama ujian berlangsung.');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const blockedCtrl =
        (e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'u', 's', 'p', 'a'].includes(key);
      const blockedDevTools =
        e.key === 'F12' ||
        e.key === 'PrintScreen' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(key));

      if (blockedCtrl || blockedDevTools) {
        e.preventDefault();
        e.stopPropagation();
        setShortcutNotice('Pintasan keyboard dan inspeksi halaman diblokir selama ujian.');
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.documentElement.addEventListener('mouseleave', handleMouseLeave);
    document.documentElement.addEventListener('mouseenter', handleMouseEnter);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.documentElement.removeEventListener('mouseleave', handleMouseLeave);
      document.documentElement.removeEventListener('mouseenter', handleMouseEnter);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [enabled, triggerViolationFlow]);

  useEffect(() => {
    if (!shortcutNotice) return;
    const timer = window.setTimeout(() => setShortcutNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [shortcutNotice]);

  return {
    isFullscreen,
    violationsCount,
    warningMessage,
    fullscreenWarning,
    shortcutNotice,
    requestFullscreen,
    dismissWarning: () => setWarningMessage(null),
    dismissFullscreenWarning: () => setFullscreenWarning(false),
    simulateAwayViolation: async (seconds = 6) => {
      await triggerViolationFlow(seconds);
    },
  };
}
