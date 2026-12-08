# Púlpito Digital — Security Specification (Phase 0)

## 1. Data Invariants
1. **Owner-Isolated Workspace**: Users may only read, list, create, update, or delete their own `/users/{userId}`, `/presentations/{presentationId}`, `/mediaFolders/{folderId}`, `/mediaItems/{mediaId}`, `/bibleFavorites/{favoriteId}`, and `/bibleCustomVerses/{verseId}` documents.
2. **Master Gate on Subcollections**: Access to `/presentations/{presentationId}/slides/{slideId}` requires verifying that the parent `/presentations/{presentationId}` document exists and its `ownerId == request.auth.uid`.
3. **Private Notes Isolation**: `privateNotes` on `/presentations/{presentationId}` and `/projectionSessions/{sessionId}/privateState/{docId}` are strictly restricted to `ownerId == request.auth.uid` and are NEVER stored in `/projectionSessions/{sessionId}`.
4. **Scoped Projection Remote Control**: A connected remote control may ONLY modify the specific `/projectionSessions/{sessionId}` it joined (`request.auth.uid in existing().authorizedControllers` or `existing().ownerId == request.auth.uid`), and cannot modify `ownerId`, `presentationId`, `sessionPin`, or `createdAt`.
5. **Terminal State Locking**: Once a `/projectionSessions/{sessionId}` reaches `status == 'ended'`, no further updates are permitted.
6. **Temporal & Volumetric Integrity**: All `createdAt` / `updatedAt` timestamps must equal `request.time`, all strings are length-bounded, and all arrays (`slidesSummary <= 100`, `authorizedControllers <= 5`) are bounded.

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant Presentation Read**: User B attempts `get` on User A's `/presentations/{id}`.
2. **Unscoped List Query**: User B attempts `list` on `/presentations` without `where('ownerId', '==', uid)`.
3. **Identity Spoofing on Create**: User B sends `ownerId: userA_uid` when creating `/presentations/{id}`.
4. **Shadow Field Injection**: User A sends `{ ...validPresentation, isAdmin: true }` on create or update.
5. **Orphan Slide Write**: User A creates `/presentations/nonexistent/slides/s1`.
6. **Cross-Tenant Slide Hijack**: User B creates a slide under User A's `/presentations/{id}/slides/s1` even if setting `ownerId: userB`.
7. **ID Poisoning**: User A writes to `/presentations/` + 500-character ID or invalid characters `../admin`.
8. **Timestamp Forgery**: User A creates a presentation with `createdAt` backdated instead of `request.time`.
9. **Terminal State Bypass**: Remote control tries to advance `currentSlideIndex` after `status == 'ended'`.
10. **Remote Privilege Escalation**: Authorized remote controller tries to overwrite `ownerId` or `presentationId` on `/projectionSessions/{sessionId}`.
11. **Public Display Private Notes Read**: Unauthenticated display or non-owner controller tries to read `/projectionSessions/{sessionId}/privateState/notes`.
12. **PII Leak**: User B attempts `get` or `list` on User A's `/users/{userA_uid}` document containing `email`.
