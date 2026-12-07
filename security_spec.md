# ABMS — Firestore Security Specification & Payload TDD

## 1. Data Invariants
1. **Strict Multi-Shop Isolation**: Every inventory item, customer, supplier, invoice, purchase, purchase order, stock loss, credit note, shipment, payment reminder, employee code, and payment proof lives strictly under `/shops/{shopId}/...`. A shop user can only read/write documents inside a `shopId` where `shops/{shopId}.ownerUid == request.auth.uid`.
2. **Confidential Admin-Allow Gated Screens (`khataEntries`, `cashAccounts`, `notRefundedExpenses`)**: Records in `/shops/{shopId}/khataEntries/{entryId}`, `/shops/{shopId}/cashAccounts/{accountId}`, and `/shops/{shopId}/notRefundedExpenses/{expenseId}` are restricted to the verified Super Admin / Owner (`isSuperAdmin()` -> `ahmer.iqbal.khan@gmail.com` with `email_verified == true`), OR to a user explicitly granted `true` for that screen in `shops/{shopId}.screenPermissions[uid][screenKey]` (`hasScreenAllow`). Non-admins cannot modify `screenPermissions` on `/shops/{shopId}` and cannot write confidential ledger/cash/expense records.
3. **Verified Super Admin Authority**: Only an authenticated user with verified email `ahmer.iqbal.khan@gmail.com` (`request.auth.token.email_verified == true`) holds `isSuperAdmin()` privileges to view all shops, approve/reject subscription payments, grant free access, extend days, toggle customer access & per-user Admin Allow screen permissions, manage `cashAccounts` & `notRefundedExpenses`, inspect Khata entries, or create `creditNotes` against locked invoices.
4. **Anti-Privilege Escalation**: Regular users cannot create or update `/users/{userId}` with `role == 'super_admin'`, nor create or update `/shops/{shopId}` with `plan != 'trial'` or `subscriptionStatus != 'trial'` (except `isSuperAdmin()`).
5. **Immutable Dispatched Invoices (Terminal State Locking)**: Once an invoice transitions to `status == 'DISPATCHED'` and `locked == true`, NO user (not even Super Admin) may update or delete the original invoice document. Corrections happen strictly via Admin-created `/shops/{shopId}/creditNotes/{noteId}`.
6. **PII Isolation**: User records (`/users/{userId}` containing phone, email, PIN hash) and customer/supplier/shipment/PO records under shops are strictly gated by UID/owner/Super Admin checks. No blanket `isSignedIn()` reads or list queries.
7. **Temporal & Structural Integrity**: All `create` writes enforce `createdAt == request.time`, `updatedAt == request.time`, strict `keys().hasAll(...) && keys().hasOnly(...)`, bounded string and array `.size()` checks, and `isValidId()` regex guards (`^[a-zA-Z0-9_-]+$`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Shop Read/Write**: Shop A user tries reading `/shops/shopB/inventory/item1` -> Denied by `isShopOwner('shopB')`.
2. **Confidential Khata Access by Non-Owner**: Non-owner / regular user queries `/shops/{shopId}/khataEntries` -> Denied (strictly `isSuperAdmin()`).
3. **Unverified Super Admin Spoof**: Token with `email: "ahmer.iqbal.khan@gmail.com"` and `email_verified: false` -> Denied by `email_verified == true`.
4. **Self-Assigned Super Admin Role**: New signup sends `{ role: "super_admin", ... }` to `/users/{uid}` -> Denied by create rule.
5. **Self-Activated Paid Plan**: Shop user creates/updates `/shops/{shopId}` with `{ plan: "lifetime_pro", subscriptionStatus: "active" }` -> Denied on non-admin write.
6. **Shadow Ghost Field Injection**: Client sends `{ ..., isApproved: true }` on `/shops/{shopId}/purchaseOrders/{poId}` or `/shipments/{id}` -> Denied by `keys().hasOnly(...)`.
7. **Edit Locked Dispatched Invoice**: Client sends `update` to `/shops/{shopId}/invoices/{invId}` where `existing().locked == true` -> Denied (`allow update: if existing().locked == false && existing().status == 'PENDING' ...`).
8. **Admin Edit Locked Dispatched Invoice**: Super Admin attempts `update` on locked invoice -> Denied (`locked` terminal state lock applies universally).
9. **Non-Admin Credit Note Creation**: Regular shop user attempts `create` on `/shops/{shopId}/creditNotes/{noteId}` -> Denied (requires `isSuperAdmin()`).
10. **Non-Admin Customer AllowAccess Override**: Non-admin user updates `allowAccess: false` on `/shops/{shopId}/customers/{id}` -> Denied (`affectedKeys().hasOnly(...)` excludes `allowAccess` for non-admin).
11. **Path ID Poisoning**: 500-char string or `/` character in `{poId}` or `{shipmentId}` -> Denied by `isValidId()`.
12. **Oversized Array / Denial-of-Wallet**: `PurchaseOrder.items` > 200 items or `Shipment.payments` > 100 items or > 500 chars notes -> Denied by `.size()` bounds.
