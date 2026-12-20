# Financial remediation batch 1 — 18 December 2026

## Current checkpoint

Branch and HEAD verified against the requested baseline. Existing modifications,
untracked files, worktrees and evidence retained. Disk was approximately 29.41 GiB.
No dependency install, Docker execution, migration, provider transaction, commit,
push, merge, deployment or production connection occurred.

## CI compatibility correction — implemented, PENDING CI

The old workflow enabled schema-safety using application PostgreSQL credentials
and ran reconciliation as postgres without TEST_DB_ADMIN credentials/TEST_DB_PORT.
Those invocations are replaced by a dedicated financial-fixture-contract job.
Its newly created PostgreSQL service uses the exact fresh-name/loopback/port
contract required by the helpers. Migration replay/db:check use provisioning
credentials only. Runtime has CONNECT, public USAGE, ordinary DML and sequence
usage; no ownership, database CREATE, schema CREATE, TRUNCATE or admin attributes.
Schema fixture role has CONNECT/database CREATE only; privileged rollback-only
safety work uses a separate connection. No repository/deployment secrets are
referenced. External email/SMS/providers remain disabled.

The job runs both database-safety cases, the reconciliation file and focused
Accounts/guard tests. Existing unrelated workflow steps remain. YAML parsing,
presence of the new job and credential separation checks passed; Git diff check
passed. This is configuration validation, not GitHub execution. Exact-SHA CI is
still pending. Other historical workflow steps using postgres remain outside this
narrow correction and are not described as restricted-runtime acceptance.

## Reporting provenance — BLOCKED implementation / PENDING APPROVAL

Current behavior remains unchanged: SYNTHETIC_QA for nonproduction writes,
UNCLASSIFIED for production/default history, VERIFIED_COMPANY-only reports.
No record was classified. No safe promotion endpoint was added at this checkpoint.
The following design is a required implementation specification, not a delivered
workflow or an approval record.

Add append-only FinancialProvenanceDecision with subject type/id, prior/new scope,
reviewer, decision time, expected subject version, evidence document reference and
digest, reason, decision kind and reversal-of-decision reference. Use separate
invoice/payment FKs or a checked exactly-one relation rather than unchecked UUIDs.
Preserve amounts, payment observations and document snapshots. Scope changes and
decision/audit append must share one transaction under a subject row lock.

Require an independent FINANCIAL_PROVENANCE_REVIEW grant, active verified account,
MFA, CSRF and permitted branch; management must approve this grant's eligibility.
Expose one-record POST decisions and GET history, no bulk promotion. Reject
SYNTHETIC_QA -> VERIFIED_COMPANY unconditionally; reject missing/expired/wrong-owner
evidence, stale versions, duplicate replays with different input and unsupported
transitions. Use idempotency keys scoped to reviewer/subject/body fingerprint.
Return safe business references, never private storage keys. A reversal appends
a linked decision and changes only current eligibility; earlier classification
history/audits remain immutable. Historical-as-of reports need an explicit policy
before claiming past eligibility can be reconstructed from current scope alone.

Before activation obtain approved evidence types/retention, reviewers, dual-control
requirements, rejection/reversal authority and staging QA procedure. Implement
forward schema migration, authorization, learning definitions, backend and Accounts
review UI together in a bounded follow-up. Keep publication disabled until approved.
Tests must cover concurrency, unauthorized branches, synthetic rejection, evidence
expiry, replay, reversal, immutable audit and unchanged financial amounts.

## Manual bank reconciliation — implementation specification, BLOCKED delivery

Reuse payment/invoice references, verified provider observations, existing anomaly
investigation, workforce FINANCE_READ scoping and audit machinery. Provider
confirmation is an observation, not proof of a bank credit. Do not mutate confirmed
payment amounts or post a second capture when matching a bank entry.

Data model: StatementBatch (bank-account business reference, period, currency,
source digest, import profile/version, uploader, state); StatementLine (batch,
source line identity, booking/value dates, signed minor-unit amount, currency,
reference, restricted description, normalized fingerprint); ReconciliationMatch
(line/payment links, allocation amount, decision/reviewer/evidence, version);
ReconciliationDecision append-only approval/reversal history. Separate bank account
ownership evidence from balances. Add DB uniqueness on batch source digest/profile
and source line identity; flag ambiguous cross-batch fingerprints for review rather
than silently dropping legitimate repeated credits.

API: POST batches/preview, POST batches/import, GET batches/lines/candidates,
POST matches, POST matches/:id/reverse, POST batches/:id/approve, GET reports and
CSV. Preview validates without posting. Import requires explicit approval of
normalized rows; all mutations require CSRF/MFA, scoped independent grants and
idempotency. Keep import/match/approval duties distinct where management requires.
No bank credentials, scraping or live integration are introduced.

Format: obtain an actual redacted bank export and approve delimiter, encoding,
decimal/grouping/sign convention, date formats/timezone, booking versus value date,
currency and stable bank transaction identifier. Reject ambiguous dates, floating
point conversion, mixed currency and malformed rows atomically. Document size/row
limits and UTF-8 CSV formula protection. Retain original source privately with
digest, ACL/expiry, retention and audit; never put raw statements in logs.

Candidate matching is advisory: same currency, exact reference where available,
integer amount and approved date window. Default tolerance is zero until Accounts
approves another rule. Distinguish UNMATCHED, CANDIDATE, MATCHED, UNDERPAYMENT,
OVERPAYMENT, DUPLICATE_CANDIDATE, MISSING_BANK_ENTRY, UNIDENTIFIED_CREDIT,
DISPUTED and REVERSED. Allow split/aggregate allocations only under an approved
rule; row locks and unique active allocations prevent double matching. Require
human rationale/evidence and independent approval. Every import/decision/reversal
gets an immutable audit event. No automatic financial posting.

Accounts UI: batch preview with row errors and duplicates, scoped candidate drawer,
explicit match allocation, discrepancy queue, approval summary, private evidence,
history and CSV. State clearly whether amounts are provider captures or verified
bank credits. Reports reconcile imported credits, allocations and unresolved
differences by currency without inventing opening bank balances.

Acceptance: real redacted format mapping, duplicate import/retry, ambiguous entries,
duplicate receipts, under/overpayments, unidentified credits, missing entries,
split cases if approved, role/revocation/branch/CSRF/MFA checks, simultaneous matches,
reversals, approval separation, unchanged captures, audit persistence, export safety,
private document expiry and populated recovery. Accounts must decide eligible bank
accounts, cutoff/date windows, fees/settlement-net treatment, tolerances, matching
authority, dual approval and operational sign-off procedure.

## Remaining release gates

VERIFIED LOCALLY: prior 342-case financial evidence and synthetic Accounts browser
acceptance; do not rerun merely for another count.
PENDING CI: new job and exact reviewed candidate checks; live branch protection and
CODEOWNERS remain unverified after earlier network failure.
BLOCKED: provenance implementation and manual reconciliation delivery are not
complete. This specification is not substitute implementation evidence.
PENDING APPROVAL: company provenance/reconciliation rules and actual financial
policy approval; PENDING STAGING: authenticated Accounts/report/PDF acceptance.
BLOCKED: production backup/populated restore, migration/recovery and operational
monitoring evidence until verified for the actual target.

Zoho excluded, Paystack test only, Monnify deferred; Admin/Customer/Workshop
acceptance owner-deferred. No live activation. **Production NO-GO.**
