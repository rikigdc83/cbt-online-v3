import { useCallback, useEffect, useRef, useState } from 'react';
import type { OptionKey } from '../lib/cbt-rules';
import type { ExamResultSummary, StudentSessionPayload } from '../types/cbt';

export interface LocalAnswerItem {
  selectedOption: OptionKey | '';
  isDoubtful: boolean;
  updatedAt: string;
}

type AnswerRecordMap = Record<string, LocalAnswerItem>;

const STORAGE_PREFIX = 'cbt_offline_cache_v1_';

export function useExamSession(
  initialPayload: StudentSessionPayload | null,
  onCompleted: (result: ExamResultSummary) => void
) {
  const [answersMap, setAnswersMap] = useState<AnswerRecordMap>(() => {
    if (!initialPayload) return {};
    const map: AnswerRecordMap = {};
    for (const a of initialPayload.answers) {
      map[a.questionId] = {
        selectedOption: a.selectedOption,
        isDoubtful: a.isDoubtful,
        updatedAt: a.updatedAt,
      };
    }
    try {
      const cachedRaw = localStorage.getItem(`${STORAGE_PREFIX}${initialPayload.session.id}`);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as AnswerRecordMap;
        for (const [qId, item] of Object.entries(cached)) {
          if (!map[qId] || item.updatedAt > map[qId].updatedAt) {
            map[qId] = item;
          }
        }
      }
    } catch {
      // Ignore storage read failures
    }
    return map;
  });

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<'synced' | 'pending' | 'offline'>('synced');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const answersRef = useRef<AnswerRecordMap>(answersMap);
  const syncTimerRef = useRef<number | null>(null);
  const payloadRef = useRef<StudentSessionPayload | null>(initialPayload);

  useEffect(() => {
    payloadRef.current = initialPayload;
    if (!initialPayload) {
      setAnswersMap({});
      answersRef.current = {};
      return;
    }
    const map: AnswerRecordMap = {};
    for (const a of initialPayload.answers) {
      map[a.questionId] = {
        selectedOption: a.selectedOption,
        isDoubtful: a.isDoubtful,
        updatedAt: a.updatedAt,
      };
    }
    try {
      const cachedRaw = localStorage.getItem(`${STORAGE_PREFIX}${initialPayload.session.id}`);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as AnswerRecordMap;
        for (const [qId, item] of Object.entries(cached)) {
          if (!map[qId] || item.updatedAt > map[qId].updatedAt) {
            map[qId] = item;
          }
        }
      }
    } catch {
      // Ignore storage read failures
    }
    answersRef.current = map;
    setAnswersMap(map);
  }, [initialPayload]);

  const persistLocal = useCallback((sessionId: string, nextMap: AnswerRecordMap) => {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${sessionId}`, JSON.stringify(nextMap));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const flushSync = useCallback(async () => {
    const active = payloadRef.current;
    if (!active) return;

    const payloadAnswers = Object.entries(answersRef.current).map(([questionId, val]) => ({
      questionId,
      selectedOption: val.selectedOption,
      isDoubtful: val.isDoubtful,
    }));

    if (payloadAnswers.length === 0) {
      setSyncStatus('synced');
      return;
    }

    try {
      const res = await fetch('/api/student/session/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${active.token}`,
        },
        body: JSON.stringify({ answers: payloadAnswers }),
      });
      if (!res.ok) {
        setSyncStatus('offline');
        return;
      }
      setIsOnline(true);
      setSyncStatus('synced');
    } catch {
      setIsOnline(false);
      setSyncStatus('offline');
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void flushSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushSync]);

  const scheduleSync = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    setSyncStatus(navigator.onLine ? 'pending' : 'offline');
    syncTimerRef.current = window.setTimeout(() => {
      void flushSync();
    }, 650);
  }, [flushSync]);

  const selectOption = useCallback(
    (questionId: string, option: OptionKey) => {
      const active = payloadRef.current;
      if (!active) return;
      const prev = answersRef.current[questionId];
      const next: AnswerRecordMap = {
        ...answersRef.current,
        [questionId]: {
          selectedOption: option,
          isDoubtful: prev?.isDoubtful ?? false,
          updatedAt: new Date().toISOString(),
        },
      };
      answersRef.current = next;
      setAnswersMap(next);
      persistLocal(active.session.id, next);
      scheduleSync();
    },
    [persistLocal, scheduleSync]
  );

  const toggleDoubtful = useCallback(
    (questionId: string) => {
      const active = payloadRef.current;
      if (!active) return;
      const prev = answersRef.current[questionId];
      const next: AnswerRecordMap = {
        ...answersRef.current,
        [questionId]: {
          selectedOption: prev?.selectedOption ?? '',
          isDoubtful: !(prev?.isDoubtful ?? false),
          updatedAt: new Date().toISOString(),
        },
      };
      answersRef.current = next;
      setAnswersMap(next);
      persistLocal(active.session.id, next);
      scheduleSync();
    },
    [persistLocal, scheduleSync]
  );

  const recordViolation = useCallback(async () => {
    const active = payloadRef.current;
    if (!active) return { violationsCount: 0, forceSubmitted: false };
    try {
      const res = await fetch('/api/student/session/violation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${active.token}`,
        },
      });
      if (!res.ok) return { violationsCount: 1, forceSubmitted: false };
      const data = await res.json();
      if (data.forceSubmitted && data.result) {
        try {
          localStorage.removeItem(`${STORAGE_PREFIX}${active.session.id}`);
        } catch {
          // ignore
        }
        onCompleted(data.result as ExamResultSummary);
      }
      return {
        violationsCount: Number(data.violationsCount || 0),
        forceSubmitted: Boolean(data.forceSubmitted),
      };
    } catch {
      return { violationsCount: 1, forceSubmitted: false };
    }
  }, [onCompleted]);

  const submitExam = useCallback(
    async (disqualified = false) => {
      const active = payloadRef.current;
      if (!active || isSubmitting) return;
      setIsSubmitting(true);
      try {
        const payloadAnswers = Object.entries(answersRef.current).map(([questionId, val]) => ({
          questionId,
          selectedOption: val.selectedOption,
          isDoubtful: val.isDoubtful,
        }));
        const res = await fetch('/api/student/session/submit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${active.token}`,
          },
          body: JSON.stringify({ answers: payloadAnswers, disqualified }),
        });
        if (!res.ok) {
          throw new Error('Gagal mengirim jawaban. Periksa koneksi internet Anda.');
        }
        const data = await res.json();
        try {
          localStorage.removeItem(`${STORAGE_PREFIX}${active.session.id}`);
        } catch {
          // ignore
        }
        if (data.result) {
          onCompleted(data.result as ExamResultSummary);
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, onCompleted]
  );

  return {
    answersMap,
    isOnline,
    syncStatus,
    isSubmitting,
    selectOption,
    toggleDoubtful,
    recordViolation,
    submitExam,
    flushSync,
  };
}
