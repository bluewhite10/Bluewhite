# BLUEWHITE School Security Specification (Payload-First TDD)

## 1. Data Invariants
1. A `students/{studentId}` document can only be created or read by the authenticated user whose `request.auth.uid == studentId` (or an admin) with `email_verified == true`.
2. PII fields (`phone`, `email`, `docNumber`, `birthDate`) exist exclusively inside `students/{studentId}` and are never exposed in `talentPool` or public queries.
3. Every `assessments/{assessmentId}` document under `students/{studentId}` requires the parent `students/{studentId}` document to exist (`exists(...)`), and `uid` must match `studentId` and `request.auth.uid`.
4. `certificates/{certificateCode}` allows single-document `get` for QR code authenticity verification by employers, while `list` queries are strictly restricted to the certificate owner (`studentUid == request.auth.uid`) or admins.
5. All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
6. All string fields enforce explicit bounded `.size()` limits and path IDs enforce `^[a-zA-Z0-9_-]+$`.

## 2. Adversarial "Dirty Dozen" Payloads Tested Against Rules
1. Unauthenticated write to `/students/user1` -> `PERMISSION_DENIED`
2. Authenticated user `user2` reading `/students/user1` (PII leak) -> `PERMISSION_DENIED`
3. Creating `/students/user1` with shadow field `{ ..., isAdmin: true }` -> `PERMISSION_DENIED`
4. Creating `/students/user1` with forged `uid: "other_user"` -> `PERMISSION_DENIED`
5. Creating `/students/user1` with forged `createdAt` in the past -> `PERMISSION_DENIED`
6. Updating `/students/user1` to change immutable `uid` or `createdAt` -> `PERMISSION_DENIED`
7. Updating `/students/user1` with 200KB `fullName` string -> `PERMISSION_DENIED`
8. Unverified email user attempting to create `/students/user1` -> `PERMISSION_DENIED`
9. Creating `/students/user1/assessments/a1` when parent `/students/user1` does not exist -> `PERMISSION_DENIED`
10. Listing `/students` without owner filter -> `PERMISSION_DENIED`
11. Listing `/certificates` as another user -> `PERMISSION_DENIED`
12. Modifying `/certificates/BW-123` as a non-owner user -> `PERMISSION_DENIED`
