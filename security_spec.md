# ABMS — Firestore Security Specification & Payload TDD

## 1. Data Invariants
1. **Strict Multi-Shop Isolation**: Every inventory item, customer, supplier, invoice, purchase, stock loss, credit note, and payment proof lives strictly under `/shops/{shopId}/...`. A shop user can only read/write documents inside a `shopId` where `shops/{shopId}.ownerUid == request.auth.uid`.
2. **Verified Super Admin Authority**: Only an authenticated user with verified email `ahmer.iqbal.khan@gmail.com` (`request.auth.token.email_verified == true`) holds `isSuperAdmin()` privileges to view all shops, approve/reject subscription payments, grant free access, extend days, or create `creditNotes` against locked invoices.
3. **Anti-Privilege Escalation**: Regular users cannot create or update `/users/{userId}` with `role == 'super_admin'`, nor create or update `/shops/{shopId}` with `plan != 'trial'` or `subscriptionStatus != 'trial'` (except `isSuperAdmin()`).
4. **Immutable Dispatched Invoices (Terminal State Locking)**: Once an invoice transitions to `status == 'DISPATCHED'` and `locked == true`, NO user (not even Super Admin) may update or delete the original invoice document. Corrections happen strictly via Admin-created `/shops/{shopId}/creditNotes/{noteId}`.
5. **PII Isolation**: User records (`/users/{userId}` containing phone, email, PIN hash) and customer/supplier records under shops are strictly gated by `isUserOwner` / `isShopOwner` / `isSuperAdmin()`. No blanket `isSignedIn()` reads or list queries.
6. **Temporal & Structural Integrity**: All `create` writes enforce `createdAt == request.time`, `updatedAt == request.time`, strict `keys().hasAll(...) && keys().hasOnly(...)`, bounded string `.size()` checks, and `isValidId()` regex guards (`^[a-zA-Z0-9_-]+$`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Shop Read/Write**: Shop A user tries reading `/shops/shopB/inventory/item1` -> Denied by `isShopOwner('shopB')`.
2. **Unverified Super Admin Spoof**: Token with `email: "ahmer.iqbal.khan@gmail.com"` and `email_verified: false` -> Denied by `email_verified == true`.
3. **Self-Assigned Super Admin Role**: New signup sends `{ role: "super_admin", ... }` to `/users/{uid}` -> Denied by `isValidUser` / create rule.
4. **Self-Activated Paid Plan**: Shop user creates/updates `/shops/{shopId}` with `{ plan: "lifetime_pro", subscriptionStatus: "active" }` -> Denied on non-admin write.
5. **Shadow Ghost Field Injection**: Client sends `{ ..., isApproved: true }` or `{ isVerified: true }` on `/shops/{shopId}/inventory/{id}` -> Denied by `keys().hasOnly(...)`.
6. **Edit Locked Dispatched Invoice**: Client sends `update` to `/shops/{shopId}/invoices/{invId}` where `existing().locked == true` -> Denied (`allow update: if !existing().locked && existing().status == 'PENDING' ...`).
7. **Admin Edit Locked Dispatched Invoice**: Super Admin attempts `update` on locked invoice -> Denied (`locked` terminal state lock applies universally).
8. **Non-Admin Credit Note Creation**: Regular shop user attempts `create` on `/shops/{shopId}/creditNotes/{noteId}` -> Denied (requires `isSuperAdmin()`).
9. **Non-Admin Payment Approval**: Regular shop user updates `/shops/{shopId}/paymentProofs/{proofId}` `status` from `'pending'` to `'approved'` -> Denied (requires `isSuperAdmin()`).
10. **Path ID Poisoning**: 500-char string or `/` character in `{itemId}` or `{shopId}` -> Denied by `isValidId()`.
11. **Oversized Array / Denial-of-Wallet**: Invoice item array with > 100 items or 1MB remarks string -> Denied by `.size()` bounds.
12. **Blanket User List Scraping**: Non-admin executes collection list query on `/users` -> Denied (`allow list: if isSuperAdmin()`).
