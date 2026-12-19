# Financial Batch 2 — candidate implementation and release review

Review date: 18 December 2026, Africa/Lagos. Production recommendation: **NO-GO**.

**Current status, 22:57:** Batch 2 implementation and isolated local acceptance are
VERIFIED LOCALLY. All 25 provenance database/API cases passed with zero failures
or skips. The local JSON evidence was independently read and confirms success.
Earlier pending/failure checkpoints below are retained history, superseded by the
final acceptance entry. Exact-candidate CI, hosted acceptance and production gates
remain outstanding; this is not production or company approval.

The transactional provenance implementation is present in source, including the
Accounts screen. Batch 2 is **not accepted as complete** until its new isolated
PostgreSQL acceptance passes. A collected/skipped test is not passing evidence.
Earlier reports and tracker checkpoints remain historical evidence; this document
supersedes their descriptions of missing source, not their recorded test results.

## Candidate identity and preservation

Branch: `codex/financial-operations-completion-v1.2.2-20261217`.
HEAD: `d19a59b2e25d2a29c3908c7ff5ba2d83181a746f`.
The worktree remains dirty with the financial candidate, Batch 1 CI corrections
and Batch 2 additions. Nothing was committed, pushed, merged, reset, stashed,
cleaned or deployed. Linked worktrees, including missing/prunable registrations,
were inspected and retained. No application database or retained evidence was
deleted. No staging/production connection or provider transaction was performed.
The status inventory appended below describes the whole candidate, not solely
changes authored during this continuation.

## Provenance implementation

`src/modules/organization/provenance.service.ts` uses the existing Prisma client,
session/account lock, workforce policy, storage adapter and AuditLog architecture.
Every operation checks the default-off publication flag, reloads active persisted
account/session/MFA state and requires FINANCE_READ plus the independent
FINANCIAL_PROVENANCE_REVIEW capability. Branch scopes apply to both records and
evidence; another branch cannot read metadata, history or bytes. There is no bulk
decision endpoint and the strict request schema rejects arrays and unknown fields.
No existing account is granted this new capability automatically.

Evidence registration chooses upload and sealed object keys on the server and
binds the registry to one existing payment or invoice. Confirmation is restricted
to the uploader. It reads actual bounded bytes, verifies exact size, SHA-256 and
PDF/PNG/JPEG signature, writes a server-only sealed object and verifies that copy.
Decision and download operations rehash the sealed bytes and recheck current
authorization, expiry and revocation. Downloads proxy private bytes with no-store
and attachment headers; no reusable download URL or sealed key is returned.
The upload response necessarily contains a temporary signed PUT URL for the
unsealed upload object. It contains no application or privileged database secret.

Evidence expiry currently has a technical 24-hour ceiling; management must approve
the actual evidence retention/access policy before publication. Expiry and
revocation block future evidence use; they do not erase prior decisions. Object
storage writes cannot join a SQL transaction: a failed confirmation can leave an
unreferenced sealed copy. It is never usable without committed verified metadata.
No automatic cleanup or evidence deletion was introduced.

For decisions, the service locks the selected financial record, compares expected
scope and latest decision identity, validates the preserved transition rules,
verifies registered evidence for that exact record, then inserts the existing
AuditLog event, appends the decision and updates only reportingScope in one SQL
transaction. Any write failure must roll back all three. A command UUID replays
only for identical input from the same reviewer; conflicting reuse is refused.
Rejections append history without report inclusion. Reversals append a linked
decision restoring UNCLASSIFIED. SYNTHETIC_QA transitions are always refused;
draft invoices cannot be verified as company invoices. Amounts, invoice snapshots,
payment observations and refund history are not changed by this service.

`prisma/schema.prisma` and the new forward migration
`20261218203000_financial_provenance_review/migration.sql` add durable evidence and
decision tables, audit/evidence foreign keys, command and subject-version uniqueness,
append-only decision triggers, immutable evidence identity and no-truncate guards.
Payment/Invoice classification UPDATE guards require a matching decision in the
same database transaction and prohibit changing synthetic QA classification.
Subject existence and previous-decision linkage are checked by the locked service;
the polymorphic recordType/recordId pair is not a payment/invoice foreign key.
The controls defend the application workflow; they are not a substitute for
protecting runtime credentials from arbitrary SQL access or privileged administrators.
The migration was statically inspected, not executed. Existing migration files
were not edited by this continuation. Client generation is complete; database
schema compatibility for this new migration remains unproven until acceptance.

The existing storage port has no object-version/WORM API. Server-only sealing and
rehashing prevent browser upload substitution; provider ACL, administrator access,
retention and populated evidence recovery require hosted operational verification.

## API, contracts and Accounts screen

The seven operations under `/api/v1/staff/workforce/finance/provenance` are:

| Method and suffix | Function |
| --- | --- |
| GET /records | Scoped record list, classification filter, exclusion reasons, pagination |
| GET /records/{kind}/{id} | Current record/version, evidence metadata, filtered/paginated history |
| POST /evidence | Single-record registration and temporary private upload |
| POST /evidence/{id}/confirm | Actual-byte verification and sealing |
| POST /evidence/{id}/revoke | Monotonic evidence revocation with audit |
| GET /evidence/{id}/content | Authorized, rehashed private attachment |
| POST /decisions | Atomic verification, rejection or reversal |

Existing authentication, staff authorization, CSRF, sensitive rate limits and
error handling are reused. Request validation and typed OpenAPI response schemas
describe the workflow. The private OpenAPI artifact, endpoint handbook, frontend
API declarations and coverage inventory are regenerated. The Accounts screen at
`/admin/workforce/finance?view=provenance` supports one-record selection, upload,
server confirmation, evidence review/revocation, rationale, explicit confirmation,
stale refusal and decision history. The parent workspace only offers it to the
current review capability plus Finance read scope; backend checks remain decisive.
It is unpublished. New screen evidence is component-level, not real browser or
authenticated hosted acceptance. Existing passing Accounts Playwright tests were
preserved and were not repeated.

## Source and security review

Module paths in this table are relative to backend/src/modules. Source
inspection establishes the stated controls, not universal defect absence or hosted
acceptance. Earlier accepted tests apply to their recorded candidate/executions;
they are not exact-final-head CI evidence.

| Area | Source finding and practical limit | Release state |
| --- | --- | --- |
| Invoice sequence | billing/billing.service.ts serializes operational and statutory allocation with transaction advisory locks; references and per-source identifiers have unique schema constraints. Validation precedes allocation and transaction rollback retains atomicity. | VERIFIED LOCALLY; PENDING CI |
| Duplicate invoices | billing.service.ts source locks, existing-source checks and Invoice orderId/bookingId/additionalQuoteId uniqueness prevent another invoice for the same source. | VERIFIED LOCALLY |
| Snapshot integrity | billing/document-snapshot.ts checks ownership, totals, line arithmetic and VAT classification; documents.service.ts reads saved document data; snapshot guard migration 20261008140000 preserves the saved snapshot. | VERIFIED LOCALLY |
| VAT and quote replacement | policies/policy-money.ts uses integer half-up nearest-kobo arithmetic; document-snapshot.ts rejects unclassified lines and reconciles aggregate VAT. Existing orders/service-operations quotation changes preserve prior drafts and require classified replacement scope. Legal classification and policy authority require company approval. | VERIFIED LOCALLY; PENDING APPROVAL |
| Payment allocation/idempotency | payments.service.ts and payments.repository.ts retain invoice/source relationships, server-controlled amounts, idempotency and verified observation handling; Accounts documents restrict allocation to the selected invoice or eligible unallocated source payments. | VERIFIED LOCALLY; PENDING CI |
| Refund authorization | payments.service.ts requestRefund locks attempts, checks captured limits, disputes, branch and approved policy; decideRefund requires REFUND_APPROVE, current account/session, a different operator and an undecided request. | VERIFIED LOCALLY |
| Refund dispatch/history | payments/refund-dispatch.ts commits a single submission marker before provider dispatch; ambiguous outcomes require investigation rather than blind resubmission. Existing audit events are transactional. No provider refund was executed in this review. | VERIFIED LOCALLY; PENDING STAGING |
| Registers/reporting | organization/accounts-report.ts applies VERIFIED_COMPANY, branch, lifecycle, date and currency restrictions, bounded row sets and separate refund/capture semantics. It explicitly states bank settlement is unavailable and balances are current, not historical as-of balances. | VERIFIED LOCALLY; PENDING STAGING |
| CSV/PDF | organization/accounts-report-export.ts quotes cells and neutralizes spreadsheet formulas, uses integer currency formatting and bounded PDF input. workforce-work.service.ts authorizes report/export reads and records audit outcomes in the existing workflow. Real PDF layout and actual staging data acceptance remain open. | VERIFIED LOCALLY; PENDING STAGING |
| Database authorization | organization/team-access-security.ts reloads persisted account/session state; workforce.policy.ts supplies current branch scope. Provenance adds a distinct capability, not a second authorization system. New persisted authorization cases passed in the 22:57 isolated run. | VERIFIED LOCALLY |
| Private financial documents | billing/documents.service.ts scopes customer/guest ownership and staff Accounts access; provenance uses current private evidence access, digest and expiry checks. Hosted storage ACL, CORS and expiry behavior remain unverified. | VERIFIED LOCALLY; PENDING STAGING |
| Provenance/audit persistence | New service, models and migration implement atomic decisions and existing AuditLog linkage. Real PostgreSQL fault injection for audit, decision and final classification-write failure passed in the 22:57 isolated run. | VERIFIED LOCALLY |
| Finance policy publication | policies/policies.service.ts already requires the independent approval capability, policy evidence and version checks. A genuine missing in-transaction session lock for FINANCE was corrected; the new mocked-lock regression verifies that a session-lock failure stops capability/persistence. Real session/database acceptance remains distinct. This does not supply business approval. | VERIFIED LOCALLY; PENDING APPROVAL |
| Runtime privileges/safety | CI and local runner separate provisioner/schema/runtime credentials, verify actual test identity and restrict runtime DDL/elevation. The new migration and subsequent no-drift/schema/runtime checks passed on the explicitly selected isolated local target after history and backup safeguards. | VERIFIED LOCALLY; PENDING CI |
| Manual bank reconciliation | Batch 1 specification covers statement mapping/import preview, duplicate detection, matching, unmatched receipts, under/overpayments, discrepancies, authorized decisions, immutable history and reporting. Product implementation remains separate, pending approved format and rules. | PENDING APPROVAL |

No additional financial amount or refund algorithm defect was established by this
review; working algorithms were retained. This is a bounded review, not a claim
that every path is free of defects. The confirmed policy session race and the new
screen's stale/invalid action handling were corrected with focused verification.

## Validation evidence

Previously completed and retained: 342 original financial cases across controlled
runs (321 + 2 + 7 + 3 + 4 + 5), including 28 reconciliation cases; 139 prior
migration replay/schema checks; restricted-role and rollback preservation evidence;
Accounts synthetic API browser acceptance at 320px and 1280px. None proves
authenticated staging, current new migration acceptance or exact-candidate CI.
Those broad suites were not repeated.

New focused evidence: six provenance API-boundary tests passed; three review-screen
component tests passed; one finance-policy persisted-session regression passed.
The seven existing transition and ten evidence-helper tests remain earlier passing
evidence and were not repeated merely for another count. Backend/frontend typing,
script typing, focused lint, OpenAPI validation and generated contracts are checked
in the final validation checkpoint below. Integration test collection succeeded
with all database tests deliberately skipped: **25 skipped is not 25 passed**.
It covers evidence, invoices/payments, real persisted authorization, duplicate and
stale decisions, reversal/rejection, history pagination, report inclusion, immutable
triggers and transaction rollback using actual PostgreSQL and an in-memory storage
port. Live object storage is deliberately not contacted by those tests.

No usable provisioner/runtime credentials are available to this tool session.
The runner uses local credential dialogs, never chat or checked-in secrets. Run
the following once in the owner's PowerShell to obtain the missing DB evidence:

```powershell
& 'C:\Users\PC\Desktop\allied-autotech-finance-signing\backend\scripts\run-reconciliation-acceptance.ps1' `
    -RuntimeUser 'aat_finance_runtime_acceptance_20261218' `
    -ResumeBaseline 'aat_reconciliation_20261218_171828_07201e49_test' `
    -ProvenanceAcceptance
```

This mode verifies actual local target identity/history and runtime privileges,
refuses other pending migrations or full replay, uses the established guarded
migration command with its required backup, applies only the new migration and
runs only financial-provenance.test.ts. It retains fixtures and JSON/log evidence.
Stop on any identity, backup, history, privilege or test failure. Do not bypass
checks or substitute staging/production credentials. No passing result is assumed.

## CI and controlled integration

Repository release instructions require **Frontend release checks**, **Backend
database safety**, and **Redacted repository secret guard** for the exact reviewed
integration commit. Backend/schema changes require the database contract and the
financial-fixture-contract job; frontend changes require frontend release checks;
all changes require the secret guard. Backend workflow source now includes the
new PostgreSQL provenance acceptance and focused boundary/session checks. Separate
setup/runtime roles, explicit isolated targets and disabled email/SMS/payment
delivery are retained. Local YAML inspection is not a GitHub workflow execution.

No `.github/CODEOWNERS` exists in this checkout. Live branch-protection/required-
review configuration and actual GitHub checks remain unverified. These must be
resolved before integration. Dirty source cannot obtain exact-commit CI until a
reviewed commit exists; committing/pushing still requires the owner's separate
authorization. Old HEAD CI cannot validate these uncommitted changes. Do not
submit unrelated work merely to trigger CI; review the inventory and candidate
diff first. No commit or push was made.

## Hosted acceptance, approvals and production gates

| Requirement | State | Evidence required |
| --- | --- | --- |
| Provenance PostgreSQL acceptance | VERIFIED LOCALLY | 25/25 passed in 225644 log/JSON; 140 migrations current, no drift, restricted runtime verified, zero pending migrations and no replay |
| Exact candidate source approval/CI | PENDING CI | Reviewed diff, approved signed commit, required exact-SHA workflows, branch protection/review ownership |
| Reviewer/evidence/policy rules | PENDING APPROVAL | Named Accounts/management authority, acceptable evidence, retention/expiry, own-evidence/dual-control rules, rejection/reversal/discrepancy policy |
| Written financial policy approval | PENDING APPROVAL | Actual dated company approval/evidence; legal supplier/tax/statutory readiness where applicable; no fabricated publication |
| Authenticated Accounts acceptance | PENDING STAGING | Approved gateway login/MFA; actual scoped dashboard, invoice/payment/refund registers, filters, details, reports, CSV/PDF and negative authorization checks |
| Provenance hosted acceptance | PENDING STAGING | Authorized publication in staging only after approval, approved non-company fixture procedure, actual private uploads/CORS/expiry/digests, audit correlation/history and revocation boundaries |
| Worker/notification health | PENDING STAGING | Fresh candidate API readiness, relevant workers/queues, no unauthorized sends or dead-letter replay |
| Bank reconciliation disposition | PENDING APPROVAL | Approved format, matching/duplicate rules, fees, cutoffs, discrepancy ownership and whether implementation is required for this release |
| Recoverability | BLOCKED | Actual target encrypted off-device backups, retention/PITR evidence and populated restore of database plus private evidence into separate targets |
| Migration/recovery plan | BLOCKED | New migration isolated acceptance; later authorized empty replay, target compatibility/db:check, approved rollout and compatible application rollback; no reverse migration/data loss |
| Monitoring acceptance | PENDING APPROVAL | Named alert destination/owner and acknowledged controlled acceptance evidence |
| Production deployment/post-checks | BLOCKED | All preceding gates satisfied and explicit publication authorization, then exact image/source health, worker, permissions, exports and business verification |

Use the approved staging gateway; never bypass authentication or put gateway or
database credentials in the frontend. Actual staging writes remain unauthorized
in this task. Admin, Customer and Workshop acceptance remain owner-deferred and
are not added as Finance close-out blockers. Zoho Books and Monnify remain
deferred; Paystack remains test-only; no live payment activation is authorized.

Next sequence: obtain isolated DB acceptance; resolve any genuine failure narrowly;
review the final source/inventory and management handover; obtain authorization
for signed candidate submission and exact-head CI; obtain company decisions and
approved staging acceptance scope; verify staging through the gateway; establish
target recovery/migration/monitoring evidence; reassess production authorization.
**Production remains NO-GO. Batch 2 is not declared complete without DB evidence.**

## Working-tree inventory

The following status snapshot is appended mechanically after this report is
written. M means tracked modification; ?? means untracked. Generated contracts,
source, tests, schema/migrations, CI and evidence documents are kept distinct in
the accompanying category column. This inventory records preservation, not
approval to commit every item together.

| Status | Category | Path |
| --- | --- | --- |
| M | CI | `.github/workflows/backend-database-safety.yml` |
| M | Configuration | `backend/.env.example` |
| M | Generated API contracts | `backend/docs/api/allied-autotech.openapi.json` |
| M | Generated API contracts | `backend/docs/api/endpoint-handbook.md` |
| M | Documentation / evidence | `backend/docs/site-completion-tracker.md` |
| M | Schema / migration | `backend/prisma/schema.prisma` |
| M | Safety / tooling | `backend/scripts/lib/database-safety.ts` |
| M | Safety / tooling | `backend/scripts/validate-openapi.ts` |
| M | Configuration | `backend/src/config/env.ts` |
| M | Application source | `backend/src/modules/billing/billing.repository.ts` |
| M | Application source | `backend/src/modules/billing/billing.service.ts` |
| M | Application source | `backend/src/modules/billing/document-pdf.ts` |
| M | Application source | `backend/src/modules/billing/document-snapshot.ts` |
| M | Application source | `backend/src/modules/billing/documents.service.ts` |
| M | Application source | `backend/src/modules/learning/learning.content.ts` |
| M | Application source | `backend/src/modules/orders/orders.service.ts` |
| M | Application source | `backend/src/modules/organization/workforce-finance-workspace.ts` |
| M | Application source | `backend/src/modules/organization/workforce-work.service.ts` |
| M | Application source | `backend/src/modules/organization/workforce.openapi.ts` |
| M | Application source | `backend/src/modules/organization/workforce.routes.ts` |
| M | Application source | `backend/src/modules/organization/workforce.schemas.ts` |
| M | Application source | `backend/src/modules/payments/payments.repository.ts` |
| M | Application source | `backend/src/modules/payments/payments.service.ts` |
| M | Application source | `backend/src/modules/policies/independent-capabilities.ts` |
| M | Application source | `backend/src/modules/policies/policies.openapi.ts` |
| M | Application source | `backend/src/modules/policies/policies.service.ts` |
| M | Application source | `backend/src/modules/service-operations/service-operations.service.ts` |
| M | Application source | `backend/src/openapi/document.ts` |
| M | Tests / fixtures | `backend/tests/integration/database-runtime-role.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/database-schema-safety.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/finance-access.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/owner-booking-policy.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/parts-quotation-journey.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/payment-reconciliation.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/phase5-flow.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/service-payment-stages.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/work-finance-policy.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/work-invoice-detail.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/work-payment-exceptions.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/work-refund-timing.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/work-refunds.test.ts` |
| M | Tests / fixtures | `backend/tests/integration/workforce-finance.test.ts` |
| M | Tests / fixtures | `backend/tests/unit/additional-service-quote.test.ts` |
| M | Tests / fixtures | `backend/tests/unit/agreed-service-work.test.ts` |
| M | Tests / fixtures | `backend/tests/unit/catalogue-learning.test.ts` |
| M | Tests / fixtures | `backend/tests/unit/financial-documents.test.ts` |
| M | Tests / fixtures | `backend/tests/unit/invoice-identifiers.test.ts` |
| M | Tests / fixtures | `backend/tests/unit/vat-calculator.test.ts` |
| M | Documentation / evidence | `docs/help-learn/CONTENT_REGISTER.md` |
| M | Application source | `frontend/app/components/workforce-finance.tsx` |
| M | Documentation / evidence | `frontend/docs/UI_UX_QUALITY_REGISTER.md` |
| M | Generated API contracts | `frontend/docs/api-coverage.json` |
| M | Generated API contracts | `frontend/docs/api-coverage.md` |
| M | Application source | `frontend/lib/api/capability-schemas.ts` |
| M | Generated API contracts | `frontend/lib/api/generated.d.ts` |
| M | Application source | `frontend/lib/api/workforce-schemas.ts` |
| M | Tests / fixtures | `frontend/tests/fixtures/workforce-finance.ts` |
| ?? | Documentation / evidence | `backend/docs/accounts-provenance-approval-20261218.md` |
| ?? | Documentation / evidence | `backend/docs/accounts-reporting-acceptance.md` |
| ?? | Documentation / evidence | `backend/docs/financial-readiness-execution-report-v1.2.2.md` |
| ?? | Documentation / evidence | `backend/docs/financial-remediation-batch1-20261218.md` |
| ?? | Documentation / evidence | `backend/docs/financial-remediation-batch2-20261218.md` |
| ?? | Documentation / evidence | `backend/docs/financial-remediation-batch2-candidate-review-20261218.md` |
| ?? | Documentation / evidence | `backend/docs/reconciliation-privilege-repair-20261218.md` |
| ?? | Schema / migration | `backend/prisma/migrations/20261217130000_financial_reporting_scope/migration.sql` |
| ?? | Schema / migration | `backend/prisma/migrations/20261218203000_financial_provenance_review/migration.sql` |
| ?? | Safety / tooling | `backend/scripts/check-provenance-migration-target.ts` |
| ?? | Safety / tooling | `backend/scripts/financial-integration-and-accounts-tests.txt` |
| ?? | Safety / tooling | `backend/scripts/run-reconciliation-acceptance.ps1` |
| ?? | Configuration | `backend/src/config/company-identity.ts` |
| ?? | Application source | `backend/src/modules/organization/accounts-report-export.ts` |
| ?? | Application source | `backend/src/modules/organization/accounts-report.schemas.ts` |
| ?? | Application source | `backend/src/modules/organization/accounts-report.ts` |
| ?? | Application source | `backend/src/modules/organization/financial-reporting-scope.ts` |
| ?? | Application source | `backend/src/modules/organization/provenance-decision.ts` |
| ?? | Application source | `backend/src/modules/organization/provenance-evidence.ts` |
| ?? | Application source | `backend/src/modules/organization/provenance.openapi.ts` |
| ?? | Application source | `backend/src/modules/organization/provenance.routes.ts` |
| ?? | Application source | `backend/src/modules/organization/provenance.service.ts` |
| ?? | Tests / fixtures | `backend/tests/api/accounts-report-boundaries.test.ts` |
| ?? | Tests / fixtures | `backend/tests/api/provenance-boundaries.test.ts` |
| ?? | Tests / fixtures | `backend/tests/helpers/database-safety-connection.ts` |
| ?? | Tests / fixtures | `backend/tests/helpers/payment-exception-workspace.ts` |
| ?? | Tests / fixtures | `backend/tests/helpers/policy-workspace.ts` |
| ?? | Tests / fixtures | `backend/tests/helpers/test-schema-connection.ts` |
| ?? | Tests / fixtures | `backend/tests/helpers/workforce-finance-fixture.ts` |
| ?? | Tests / fixtures | `backend/tests/integration/financial-provenance.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/accounts-report-access.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/accounts-report.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/database-safety-connection.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/finance-policy-session-lock.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/migration-cleanup-fallback.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/payment-exception-isolation.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/policy-workspace-isolation.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/prisma-process-lifecycle.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/provenance-decision.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/provenance-evidence.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/test-schema-connection.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/workforce-finance-filters.test.ts` |
| ?? | Tests / fixtures | `backend/tests/unit/workforce-finance-isolation.test.ts` |
| ?? | Application source | `frontend/app/components/workforce-accounts.css` |
| ?? | Application source | `frontend/app/components/workforce-accounts.tsx` |
| ?? | Application source | `frontend/app/components/workforce-provenance.tsx` |
| ?? | Tests / fixtures | `frontend/tests/e2e/workforce-accounts.spec.ts` |
| ?? | Tests / fixtures | `frontend/tests/unit/workforce-accounts.test.tsx` |
| ?? | Tests / fixtures | `frontend/tests/unit/workforce-provenance.test.tsx` |

Inventory: 106 modified/untracked files; no staged commit was created. Available C: 32.97 GiB at this checkpoint, above the 25 GiB minimum.

## Final lightweight validation checkpoint

PASS: backend application typing; script typing; standalone integration-test typing;
frontend typing; focused backend lint and formatting; focused frontend lint;
three screen component cases; one policy session-lock regression. The six API
boundary passes remain this batch's earlier evidence. PASS: OpenAPI export and
validation (491 paths), generated frontend types, operation inventory (575),
repository secret guard (4,237 non-ignored files), PowerShell runner syntax,
static non-destructive SQL guard, and CI YAML/credential separation/disabled
delivery checks. The new migration encloses its DDL in BEGIN/COMMIT; no SQL
execution or PostgreSQL syntax/behavior acceptance is claimed. Diff whitespace
validation passed after removing only a trailing blank line in the updated tracker.

OpenAPI generation used the existing test setup with disabled external delivery;
it did not connect to a database. No dependency installation or build was needed.
No GitHub workflow, authenticated staging acceptance or new database test has
passed here. Final identity recheck matched the recorded branch/HEAD: zero staged
files, 106 modified/untracked files and 32.98 GiB free on C:.

## Owner execution continuation — 22:50, 18 December 2026

Owner-provided log `AAT-Reconciliation-Repair-20261218-225030.log` supersedes the
earlier unexecuted-migration status: the single new migration applied successfully
on the explicitly selected isolated local database, after target/role verification
and a verified backup receipt. Migration history reports 140 migrations. This is
not an empty replay, production migration or populated restore rehearsal.

Schema verification then failed before tests because the SQL unique-index name
was longer than PostgreSQL's 63-byte identifier limit. PostgreSQL retained
`FinancialProvenanceDecision_recordType_recordId_recordVersion_k`, whereas Prisma
expected `FinancialProvenanceDecision_recordType_recordId_recordVersi_key`.
The uniqueness columns and financial data were not reported as differing.

The correction explicitly maps Prisma's existing compound uniqueness declaration
to the actual physical index name. It preserves the already-applied migration
and requires no DDL, index recreation, new migration or history adjustment. An
offline assertion checks the mapping against the original SQL's PostgreSQL
truncation and the reported name. Resume the same provenance acceptance command:
the history guard permits zero pending migrations, so the applied migration is
not replayed. Successful db:check and the 25 targeted database tests remain
unproven until the resumed command passes. Production remains NO-GO.

## Owner execution continuation — 22:53, 18 December 2026

`AAT-Reconciliation-Repair-20261218-225314.log` confirms zero pending migrations,
140 applied migrations, successful safe migration verification and db:check,
no schema difference, and restricted runtime verification. Those local schema
gates are now VERIFIED LOCALLY. The new database tests did not run: beforeAll
failed and all 25 cases were skipped because the fixture generated mfaVerifiedAt
before the database's later default createdAt, violating aat_session_mfa_valid.

Only `tests/integration/financial-provenance.test.ts` was corrected: explicit
createdAt/lastRotatedAt and MFA timestamps use one clock; idle/absolute expiry share
one later timestamp. All existing database security checks remain intact. The
isolated HTTP app also now installs the existing cookie-parser middleware, matching
authenticate's req.cookies requirement. This prevents an unrelated authenticated
API harness failure on the next run. No runtime authentication change, migration
edit, data cleanup or broad suite execution was performed. Resume the same narrow
provenance command; real transactional/API test success is still pending.

## Final isolated acceptance — 22:57, 18 December 2026

Owner execution `AAT-Reconciliation-Repair-20261218-225644.log` and its JSON report
confirm **25 tests passed, zero failed, zero skipped**, in the provenance integration
file. The local JSON file was read independently: success=true, numPassedTests=25,
numFailedTests=0, numPendingTests=0 and file status=passed. No suite rerun is needed
merely to obtain another green result.

The same run confirms 140 migrations current, zero pending migrations, no schema
diff, db:check/safe migration verification success and runtime_create=false with
all elevated role flags false. No migration replay or additional migration was
performed. The existing isolated target and prior evidence remain preserved.
The accepted cases prove real PostgreSQL decision/audit persistence and rollback,
authorization, evidence verification, history, concurrency, idempotency, rejection,
reversal, synthetic QA refusal, reporting inclusion and API boundaries using the
bounded in-memory storage test port. They do not prove hosted S3 ACL/CORS, real
Accounts authentication, staging reporting/PDF layout or operational recovery.
Only new synthetic fixtures in the isolated test database were classified.

The pg client emitted a query-concurrency deprecation warning. It did not fail
acceptance; it remains a compatibility review item before a future pg@9 upgrade.
Do not rerun tests or change working transaction behavior solely to hide it.

Batch 2 implementation/local acceptance is now VERIFIED LOCALLY. The remaining
release sequence is source/diff review and authorized exact-commit CI submission,
company evidence/reviewer/policy and bank-reconciliation decisions, authenticated
Accounts staging through the approved gateway, target backup/populated recovery,
migration/rollback and monitoring gates, then separately authorized publication.
Publication remains off; no company approval, live payment activation, commit,
push, merge or deployment is implied. Production remains NO-GO.
