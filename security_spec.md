# Security Specification — Bald Cat Repository

## 1. Data Invariants
### `/comments/{commentId}`
- Documents cannot be updated (`allow update: if false`).
- Deleting comments is restricted strictly to the verified repository owner (`undergroundmethods1@gmail.com` with `email_verified == true`).
- Posting under the reserved owner username (`Denn` / case-insensitive / punctuation-stripped `denn`) is restricted strictly to the verified repository owner.
- Every comment document must have strictly the 4 keys `['name', 'comment', 'date', 'createdAt']`.
- `name`: string (`1..40` chars); `comment`: string (`1..500` chars); `date`: `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`; `createdAt == request.time`.

### `/stats/visitors`
- Only document ID `visitors` is readable/writable (`allow list: if false; allow delete: if false;`).
- Initial creation requires `count == 1` and `updatedAt == request.time`.
- Updates require `affectedKeys().hasOnly(['count', 'updatedAt'])`, `incoming().count == existing().count + 1`, and `incoming().updatedAt == request.time`.

### `/appDownloads/{appId}`
- `appId` must match `isValidId(appId)`.
- `list` is bounded (`request.query.limit != null && request.query.limit <= 50`).
- Initial creation requires strictly `['count', 'updatedAt']`, `count == 1`, and `updatedAt == request.time`.
- Updates require `affectedKeys().hasOnly(['count', 'updatedAt'])`, `incoming().count == existing().count + 1`, and `incoming().updatedAt == request.time`.
- Delete is restricted strictly to the verified repository owner (`isOwner()`).

## 2. Adversarial Payloads Blocked by Rules
1. Impersonation with `"Denn"`, `"denn"`, `"DENN"`, `"D.e.n.n"` while unauthenticated or signed into another email -> denied.
2. Shadow field injection on `/comments`, `/stats/visitors`, or `/appDownloads/{appId}` -> denied by `hasOnly`.
3. Arbitrary counter jump (`count: 999999` or decrement `count - 1`) on `/stats/visitors` or `/appDownloads/{appId}` -> denied by `incoming().count == existing().count + 1`.
4. Creating arbitrary `/stats/other` doc -> denied by `statId == 'visitors'`.
5. Deleting `/stats/visitors` -> denied (`allow delete: if false`).
6. Deleting `/appDownloads/{appId}` by non-owner -> denied by `isOwner()`.
7. Forged `createdAt` or `updatedAt` client timestamp -> denied by `== request.time`.
8. Updating any comment -> denied (`allow update: if false`).
9. Deleting any comment by non-owner -> denied.
10. Write to undeclared collection -> denied by default-deny catch-all.
