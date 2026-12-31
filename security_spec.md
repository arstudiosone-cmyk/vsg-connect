# VSG Connect Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Baseline**: Every path not explicitly matched under `/databases/{database}/documents` is denied (`allow read, write: if false`).
2. **PII Isolation**: User records in `/users/{userId}` contain emails and phone numbers; `get` is restricted strictly to the owning user (`request.auth.uid == userId`), Superadmin (`isAdmin()`), or active staff with explicit `users: ['view']` permission. Saved businesses under `/users/{userId}/saved/{businessId}` are strictly private to the owner.
3. **Zero Self-Assigned Privileges & Isolated Staff Storage**: A user creating their own `/users/{userId}` document can only initialize `role == 'resident'` and `status == 'active'`. Staff roles and granular permissions live strictly in `/staff_memberships/{uid}` and `/staff_roles/{roleId}`, writable ONLY by verified Superadmins (`isAdmin()`). Staff members cannot modify their own `staff_memberships` permissions, roles, or status, nor write `/admins/{adminId}` or elevate `/users/{uid}.role`.
4. **Database-Enforced Granular Staff RBAC**: Active staff members (`status == 'active'`) receive only the module/action access explicitly listed in `/staff_memberships/{request.auth.uid}.permissions`. For example, a `News Editor` can create/edit/publish `/news` and `/events`, but cannot write `/site_config`, `/users`, `/staff_memberships`, `/staff_roles`, or `/admins`.
5. **Immutable Audit & Activity Logs**: `/audit_logs/{logId}` and `/staff_activity_logs/{logId}` are strictly append-only (`allow update, delete: if false`) and require `actorUid == request.auth.uid` / `staffUid == request.auth.uid`.
6. **Business Approval Gate**: New business submissions under `/businesses/{businessId}` must start with `status == 'pending'`, `isFeatured == false`, and `ownerUid == request.auth.uid`. Only a verified Superadmin or authorized staff with `businesses: ['approve']` can approve listings.
7. **Moderation & Publishing Gates**: Gallery & reviews require `status == 'pending'` on resident creation; only Superadmin or staff with `approve` permission can set `approved`/`rejected`. News & events require `publish` permission to set `isPublished == true`.
8. **Temporal & Structural Integrity**: All documents validate exact allowed keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), string `.size()` bounds, ID regex (`^[a-zA-Z0-9_\-]+$`), immutable ownership/creation fields, and server timestamps (`request.time`).
9. **Voluntary Team Application PII Isolation & Anti-Tampering**: Public applicants can submit `/team_applications/{applicationId}` without creating a user account or granting privileges, provided `status == 'new'`, `acceptedVoluntaryTerms == true`, `confirmedAccuracy == true`, no prefilled `adminNotes`, and valid field bounds. Only verified Superadmins (`isAdmin()`) may read, list, update status/notes, or delete applications.
10. **Team Profiles & Page Builder Isolation**: Public visitors may read only published `/team_members` (`isPublished == true`) and live `/page_configurations/{pageId}`. Unpublished `/page_configuration_drafts/{pageId}` and all writes to team profiles/page builder configurations are restricted strictly to `isAdmin()`.
11. **Media, URL & Email Format Enforcement**: Every URL field (`photoURL`, `coverImageUrl`, `logoUrl`, `mediaUrl`, `imageUrl`, `targetUrl`, `website_url`, `portfolioUrl`, `socialLinks.*`) enforces safe `http(s)://` or single-slash relative paths (`/`) at the rule boundary; data-URI image uploads (`logo_url`, `photoUrl`) allow raster PNG/JPEG/WebP/GIF only and strictly reject `data:image/svg+xml`. Email fields enforce valid format regex, and `areasOfInterest` / `permissions` / `sectionKey` / `draftKey` validate strict allowlists.
12. **Authenticated Diagnostic Gate**: `/test/connection` diagnostic reads require `isSignedIn()` and are never exposed to unauthenticated anonymous traffic.

## 2. Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Role Escalation**: Authenticated non-admin creates `/users/{uid}` with `role: "superadmin"` or `/staff_memberships/{uid}` with `permissions: { staff: ["manage"] }`.
2. **Staff Self-Escalation**: Active `news_editor` updates `/staff_memberships/{ownUid}` to add `cms: ["publish"]` or change `status: "active"`.
3. **News Editor CMS Tampering**: Active `news_editor` attempts to update `/site_config/appearance` or `/staff_roles/custom_1`.
4. **Audit Log Deletion / Tampering**: Staff or user attempts to delete or alter an entry in `/audit_logs/{id}` or `/staff_activity_logs/{id}`.
5. **Suspended Staff Access**: Suspended staff member (`staff_memberships/{uid}.status == "suspended"`) attempts to create `/news/{id}`.
6. **PII Scraping (`list /users`)**: Non-admin signed-in resident or `news_editor` without `users: ['view']` attempts `getDocs(collection(db, "users"))`.
7. **Email Spoofing (`email_verified: false`)**: Attacker token has Superadmin email string with `email_verified == false` and tries to write `/site_config/home`.
8. **Orphaned Enquiry Creation**: User creates `/enquiries/{id}` referencing a non-existent `businessId: "fake_id_999"`.
9. **Unapproved Gallery Self-Publish**: Resident submits `/gallery/{id}` with `status: "approved"`.
10. **Rating Out-of-Bounds / Review Tampering**: Resident creates `/reviews/{id}` with `rating: 99` or `status: "approved"`.
11. **ID Poisoning**: User tries to create `/businesses/<1500-char-invalid-id>` with slashes or oversized key.
12. **Permanent Owner Revocation**: Admin attempts to delete or demote `/users/{ownerUid}` or `/admins/{ownerUid}` for `arstudiosone@gmail.com` or `visitshaviyanigoidhoomv@gmail.com`.
13. **Public Application Pre-Approval**: Unauthenticated or resident user submits `/team_applications/{id}` with `status: "accepted"` or injected `adminNotes`.
14. **Application PII Harvesting**: Signed-in resident or staff member attempts `getDocs(collection(db, "team_applications"))` or reads `/page_configuration_drafts/home`.
15. **Unpublished Team Profile Leak**: Public reader attempts to read an unpublished `/team_members/{id}` (`isPublished: false`).
16. **Unauthorized Page Order Tampering**: Non-Superadmin attempts to write `/page_configurations/home` or `/team_members/{id}`.
17. **SVG Data-URI / Script Scheme Injection**: Admin or resident submits `logo_url: "data:image/svg+xml;base64,..."`, `photoUrl: "javascript:alert(1)"`, or `portfolioUrl: "//evil.example"`.
18. **Unauthenticated Diagnostic Probe**: Anonymous visitor attempts `getDoc(doc(db, "test", "connection"))`.
