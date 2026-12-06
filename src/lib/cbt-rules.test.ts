import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateExamScore,
  computeRemainingSeconds,
  deterministicShuffle,
  evaluateViolationEvent,
  formatCountdown,
  parseKaTeXSegments,
} from './cbt-rules';

test('calculateExamScore computes weighted score and passing status', () => {
  const questions = [
    { id: 'q1', correctAnswer: 'A' as const, scoreWeight: 2 },
    { id: 'q2', correctAnswer: 'B' as const, scoreWeight: 1 },
    { id: 'q3', correctAnswer: 'C' as const, scoreWeight: 1 },
  ];
  const answers = [
    { questionId: 'q1', selectedOption: 'A' as const },
    { questionId: 'q2', selectedOption: 'D' as const },
    { questionId: 'q3', selectedOption: '' as const },
  ];

  const result = calculateExamScore(questions, answers, 50, false);
  assert.equal(result.totalQuestions, 3);
  assert.equal(result.totalCorrect, 1);
  assert.equal(result.totalWrong, 1);
  assert.equal(result.totalEmpty, 1);
  assert.equal(result.finalScore, 50);
  assert.equal(result.passingStatus, 'Lulus');

  const disq = calculateExamScore(questions, answers, 50, true);
  assert.equal(disq.passingStatus, 'Dicurigai Curang');
});

test('evaluateViolationEvent ignores <5s and disqualifies on 3rd violation', () => {
  const shortLeave = evaluateViolationEvent({ currentCount: 0, awaySeconds: 4.2 });
  assert.equal(shortLeave.triggered, false);
  assert.equal(shortLeave.newCount, 0);

  const first = evaluateViolationEvent({ currentCount: 0, awaySeconds: 6 });
  assert.equal(first.triggered, true);
  assert.equal(first.newCount, 1);
  assert.equal(first.shouldForceSubmit, false);
  assert.match(first.message, /6 detik/);

  const second = evaluateViolationEvent({ currentCount: 1, awaySeconds: 7 });
  assert.equal(second.triggered, true);
  assert.equal(second.newCount, 2);
  assert.equal(second.shouldForceSubmit, false);

  const third = evaluateViolationEvent({ currentCount: 2, awaySeconds: 5 });
  assert.equal(third.triggered, true);
  assert.equal(third.newCount, 3);
  assert.equal(third.shouldForceSubmit, true);
});

test('deterministicShuffle produces consistent order for identical seed', () => {
  const items = [1, 2, 3, 4, 5, 6];
  const a = deterministicShuffle(items, 'p1:exam1');
  const b = deterministicShuffle(items, 'p1:exam1');
  const c = deterministicShuffle(items, 'p2:exam1');
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('parseKaTeXSegments splits inline and block math cleanly', () => {
  const parsed = parseKaTeXSegments('Energi $E = mc^2$ dan kuadrat: $$x = \\frac{-b}{2a}$$ selesai.');
  assert.equal(parsed.length, 5);
  assert.deepEqual(parsed[0], { type: 'text', content: 'Energi ' });
  assert.deepEqual(parsed[1], { type: 'inline', content: 'E = mc^2' });
  assert.deepEqual(parsed[2], { type: 'text', content: ' dan kuadrat: ' });
  assert.deepEqual(parsed[3], { type: 'block', content: 'x = \\frac{-b}{2a}' });
  assert.deepEqual(parsed[4], { type: 'text', content: ' selesai.' });
});

test('formatCountdown and computeRemainingSeconds stay accurate', () => {
  assert.equal(formatCountdown(299), '04:59');
  assert.equal(formatCountdown(-5), '00:00');
  const start = '2026-12-05T10:00:00.000Z';
  const now = Date.parse('2026-12-05T10:15:30.000Z');
  assert.equal(computeRemainingSeconds(start, 60, now), 44 * 60 + 30);
});
