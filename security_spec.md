# Security Specification — الكراسة الصفرا (Al-Korassa Al-Safra)

## 1. Data Invariants
1. **Default Deny**: All Firestore paths are denied unless explicitly permitted.
2. **Subscription Activation Integrity**: Customers submit `/subscriptionRequests/{requestId}` strictly with `status == 'pending'`, valid plan/amount, compressed receipt <= 350KB, and server `request.time`. Customers cannot read, list, update, or delete `/subscriptionRequests`, nor write to `/subscriptions/{clientKey}`.
3. **Per-Merchant Account Isolation**: Each merchant's business ledger (`/merchants/{clientKey}/...`) is isolated behind their unguessable high-entropy `clientKey` (24–64 chars `[a-zA-Z0-9_-]`), with `allow list` on `/merchants` restricted strictly to admins so no user can enumerate other merchants' accounts.
4. **Strict Validation Blueprints**: All merchant writes (`categories`, `products`, `customers`, `invoices`, `payments`, `returns`, `salesReps`) validate exact field keys (`hasAll` + `hasOnly`), types, array bounds, and string size caps.
5. **Cryptographic Account Recovery**: `/accountRecovery/{lookupId}` stores only SHA-256 keyed lookup hashes `(identifier + PIN)`, hashed security question answers (`answerHash`), and `clientKey` reference to an existing merchant doc; `allow list` is strictly admin-only and no raw PINs or plaintext answers are stored.
6. **Admin Authority**: Only verified admins (`elhosam77@gmail.com` or active `/adminEmails/{email}`) can read/manage subscription requests, activate/cancel/delete subscriptions, or update `/appConfig/paymentInfo`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Non-admin attempting `list` on `/merchants` to discover merchant `clientKey`s.
2. Accessing `/merchants/{shortKey}` with a `clientKey` shorter than 24 chars.
3. Creating `/merchants/{clientKey}/products/{id}` with an extra ghost field `discountOverride: true`.
4. Creating `/merchants/{clientKey}/invoices/{id}` with `items.size() > 200` (array overflow).
5. Creating `/merchants/{clientKey}/products/{id}` with `unit: 'invalid_unit'`.
6. Non-admin attempting to `get` or `list` `/subscriptionRequests`.
7. Customer creating `/subscriptionRequests/{id}` with `status: 'active'`.
8. Customer creating `/subscriptionRequests/{id}` with `planType: 'annual', amount: 1`.
9. Non-admin writing directly to `/subscriptions/{clientKey}`.
10. Non-admin listing `/subscriptions` collection.
11. Non-admin adding their email to `/adminEmails/{email}`.
12. Non-admin attempting `list` on `/accountRecovery` or creating `/accountRecovery/{invalidId}` without a matching 64-char hex SHA-256 ID and existing merchant document.
