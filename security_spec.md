# Security Specification & Hardening Checklist

## Data Invariants
1. **Identity & Role Isolation**: Only verified admin accounts (`isBootstrappedAdmin()` or `/admins/{uid}` with `email_verified == true`) can read or mutate CBT master records (`institution_settings`, `exams`, `questions`, `participants`, `exam_results`) in Firestore.
2. **Master Gate Relational Integrity**: Questions under `/exams/{examId}/questions/{questionId}` require the parent `/exams/{examId}` document to exist and `examId` to remain immutable. Answers under `/exam_sessions/{sessionId}/answers/{answerId}` require the parent `/exam_sessions/{sessionId}` document to exist and not be locked (`isCompleted == false` unless admin).
3. **Strict Key & Size Boundaries**: Every write validates exact required/allowed keys (`hasAll` + `hasOnly`), string `.size()` bounds, regex-safe document IDs (`^[a-zA-Z0-9_-]+$`), and server-verified timestamps (`request.time`).
4. **No Blanket Authenticated Reads**: No `allow list: if isSignedIn();` rules exist; all list and get queries are strictly gated by `isAdmin()` or explicit document ownership.

## Adversarial Test Cases ("Dirty Dozen" Payloads)
1. Unauthenticated read on `/participants/p1` -> `PERMISSION_DENIED`
2. Unauthenticated write on `/exams/exam1` -> `PERMISSION_DENIED`
3. Unverified email spoof (`email == adminEmail`, `email_verified == false`) -> `PERMISSION_DENIED`
4. Shadow update adding ghost field (`isSuperAdmin: true`) to `/exams/exam1` -> `PERMISSION_DENIED`
5. Self-escalation creating `/admins/{uid}` by non-bootstrapped user -> `PERMISSION_DENIED`
6. Oversized document ID (`1500` chars) on `/exams/{id}` -> `PERMISSION_DENIED`
7. Orphan question write referencing non-existent `/exams/missing` -> `PERMISSION_DENIED`
8. Mutating immutable `createdAt` or `examId` during update -> `PERMISSION_DENIED`
9. Client-forged timestamp (`updatedAt != request.time`) -> `PERMISSION_DENIED`
10. Invalid `correctAnswer: "Z"` outside enum `['A','B','C','D','E']` -> `PERMISSION_DENIED`
11. Oversized `questionText` (>10,000 chars) denial-of-wallet payload -> `PERMISSION_DENIED`
12. Deleting `/institution_settings/default` -> `PERMISSION_DENIED`
