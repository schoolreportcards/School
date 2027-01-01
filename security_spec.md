# Security Specification — School Report Card Portal

## 1. Data Invariants
1. **Default-Deny Baseline**: Every path outside `/schools/{schoolId}`, `/schools/{schoolId}/learners/{learnerId}`, and `/schools/{schoolId}/results/{resultId}` is denied.
2. **Developer Exclusivity**: Only verified accounts matching `schoolreportc@gmail.com`, `startechsolutions88@gmail.com`, `kingsbridgetuitioncenter@gmail.com`, or `levaskamwajo@gmail.com` (`request.auth.token.email_verified == true`) can create or delete schools, list all schools, or modify `adminEmail` / `linkedUid`.
3. **Zero Plaintext Passwords**: School documents NEVER store passwords. Passwords are sent exclusively to Firebase Authentication via a secondary app instance.
4. **Strict Multi-Tenant Isolation**: A school account can read or write ONLY the school where `request.auth.uid == school.linkedUid` OR (`request.auth.token.email_verified == true` AND `request.auth.token.email.lower() == school.adminEmail`).
5. **Master Gate on Subcollections**: Every read/write on `learners` and `results` verifies ownership against the parent `/schools/{schoolId}` document via `get()`.
6. **Immutability & Field Tiers**:
   - School accounts can update only `name`, `location`, `phone`, `motto`, `headTeacher`, `updatedAt`. They cannot alter `adminEmail`, `linkedUid`, or `createdAt`.
   - Learners and results lock `schoolId` (and `learnerId` for results) plus `createdAt` after creation.
7. **Orphan Prevention**: Creating an assessment result requires `exists()` on the referenced `/schools/{schoolId}/learners/{learnerId}` document.
8. **Score & Bounds Integrity**: `score >= 0`, `maxScore > 0`, `maxScore <= 10000`, `score <= maxScore`, and all strings/IDs enforce exact `maxLength` and safe regex checks.
9. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Email Spoof**: Auth `{ email: 'schoolreportc@gmail.com', email_verified: false }` attempts `LIST /schools` -> `PERMISSION_DENIED`.
2. **Unverified School Email Spoof**: Auth `{ uid: 'evil', email: 'bursar@alpha.edu', email_verified: false }` attempts `GET /schools/alpha` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: School Alpha user attempts `GET /schools/beta/learners/l1` -> `PERMISSION_DENIED`.
4. **Cross-Tenant Result Write**: School Alpha user attempts `CREATE /schools/beta/results/r1` -> `PERMISSION_DENIED`.
5. **Shadow Password Field**: Super Admin attempts `CREATE /schools/alpha` with extra key `password: 'secret1234'` -> `PERMISSION_DENIED` (blocked by `hasOnly`).
6. **School Privilege Escalation (adminEmail)**: School Alpha attempts `UPDATE /schools/alpha` changing `adminEmail` -> `PERMISSION_DENIED`.
7. **School Privilege Escalation (linkedUid)**: School Alpha attempts `UPDATE /schools/alpha` changing `linkedUid` -> `PERMISSION_DENIED`.
8. **School Self-Delete**: School Alpha attempts `DELETE /schools/alpha` -> `PERMISSION_DENIED`.
9. **Orphaned Result**: School Alpha attempts `CREATE /schools/alpha/results/r9` with non-existent `learnerId: 'ghost123'` -> `PERMISSION_DENIED`.
10. **Score Exceeds MaxScore**: School Alpha attempts `CREATE /schools/alpha/results/r2` with `{ score: 120, maxScore: 100 }` -> `PERMISSION_DENIED`.
11. **ID Poisoning**: Attempt `CREATE /schools/bad$id!with*symbols` or 200-char ID -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Attempt `CREATE /schools/alpha/learners/l2` with client `createdAt: '2020-01-01'` instead of `request.time` -> `PERMISSION_DENIED`.
