# Financial readiness execution report v1.2.2

## Candidate

Baseline `d19a59b2e25d2a29c3908c7ff5ba2d83181a746f` is the HEAD of the existing execution branch. This batch changes only the quotation VAT integration fixture and this report. There are no migrations, new endpoints, frontend routes, permission changes or generated contract changes.

The quotation test checks that an unclassified service is rejected and leaves no quote. It then sets the synthetic service's standard VAT category and review timestamp and exercises the existing 20-kobo and 6-kobo rounding cases, replacement, and issuance assertions.

## Initial gap matrix

| Area | Status | Evidence and continuation |
| --- | --- | --- |
| Internal and statutory numbering | Implemented, acceptance unverified | Billing has separate allocators. Verify concurrency, transaction failure, duplicates and void preservation against PostgreSQL. |
| Quote VAT classification | Implemented, regression verification pending | Service operations reads the catalogue category and rejects unclassified lines. The corrected scenario still needs the complete isolated database run. |
| Invoice documents and balances | Implemented in part, acceptance unverified | Billing and document snapshot modules provide the starting point. Trace issuance, deposit and partial payment allocations, correction links, and staff/customer downloads end to end. |
| Payments and refunds | Existing controls, acceptance unverified | Payment and refund modules and the administrator workspaces are the starting point. Verify limits, idempotency, separation, evidence and final outcomes with database tests. |
| Accounts reporting | Partially implemented | Workforce finance provides scoped payment selection, filters and projection. The Accounts overview, registers, aggregates, QA exclusion and CSV/PDF exports remain undelivered. |
| Provider reconciliation | Existing worker, acceptance unverified | Provider observations and due-state models are present. Preserve this worker while adding the Accounts workflow. |
| Manual Accounts reconciliation | Missing from inspected workflow | Implement statement imports and private evidence, durable matches and exceptions, independent review, audited closure and results export. |
| Policy publication | Existing application flow, staging acceptance pending | The policy service has a finance capability check and an existing publication route. Verify MFA, expected version, publisher attribution, history and statutory readiness before publication. |

This is an initial source inventory. The complete Phase 0 audit and remaining implementation are open.

## Verification

- Focused invoice identifier and booking invoice unit suites passed with 14 tests. The owner booking integration file loaded, with all 17 tests skipped because database execution was disabled.
- Backend `npm run typecheck` passed before the final fixture review timestamp was added.
- `npm run check:openapi` initially failed on missing database environment configuration. It passed for 478 paths with local test placeholders.
- PostgreSQL on loopback port 5432 rejected the repository's test-default login. No isolated database was created or used. Migration replay, target integrity checks and database security acceptance remain unverified.
- The required disk preflight script was absent at its configured path. C: had approximately 21.7 GiB available during inspection, below the 25 GiB default preflight threshold. No dependency install, Docker build, or production build was attempted.
- Full backend checks, contract regeneration, frontend checks, build and staging verification remain outstanding.

## Staging and production

No deployment, policy publication, application database write or financial transaction was performed. Continue with a newly created isolated local test database using authorized test credentials and complete the booking integration file first. Prepare a verified staging candidate before publication. On that build, an authenticated staff member with verified MFA and `FINANCE_POLICY_APPROVE` must publish through the existing workflow using the current expected version, then read back the version and audit event. Record the reported management approval basis and the actual application publisher.

Statutory and production gates remain open, including verified supplier identity and tax details, time-of-supply and fiscalisation evidence, catalogue classification, company bank and merchant verification, recoverability checks and separate production authorization.

## Payment register filter batch

The existing `GET /api/v1/staff/workforce/finance` endpoint now accepts `from`, `to`, `provider` and `customerId` alongside its existing status and purpose filters. The date pair covers up to 366 Africa/Lagos payment creation days, with an exclusive UTC upper boundary. Provider filtering uses the settled attempt when present and any recorded attempt before settlement. Filters are combined with existing `FINANCE_READ` branch scope and cursor pagination, and structured filter values are recorded in the read audit.

The OpenAPI artifact, endpoint handbook and generated frontend API types were regenerated. This batch introduces no migration, endpoint, permission or frontend screen. It does not classify synthetic records for company reporting and must not be used as an accounting export.

Eight filter unit tests passed. Focused lint passed, and OpenAPI validation passed for 478 paths. The initial type check rejected a nested filter audit value, which was replaced with flat fields. Working-tree diff validation is blocked because Git cannot read baseline blob `d751932c0ff486a08761115e57cb8e909afe1efb` for the workforce finance workspace.

Continue with the register UI and source-backed Accounts reports, exports and persistent statement reconciliation. The focused tests establish validation and query construction. Database authorization, audit persistence, result correctness and migration acceptance still need an isolated integration run.

## Invoice issuance and documentary evidence

The staff issuance transition now requires a valid original snapshot with complete line-level VAT evidence before allocating a statutory number. It checks net, base, rate, VAT and gross consistency and reconciles the standard-rated VAT bucket. Historical read paths retain their legacy treatment. Older drafts without complete tax evidence are blocked at issuance and require a reviewed correction path. Order payment settlement follows a separate transition and still requires explicit acceptance coverage.

New snapshots without recorded policy issuer fields use centralized company identity from `backend/src/config/company-identity.ts`. Recorded policy issuer fields retain precedence. Invoice PDFs show per-line taxable base, discount, VAT and gross when recorded. Neither documentary identity nor these changes establish statutory readiness. There are no schema, endpoint or permission changes in this batch.

The VAT and financial-document suites passed with 29 tests after correcting a mock quotation that omitted persisted tax fields. The quotation fixture verifies full standard rating and hypothetical exempt and zero-rated alternatives. It makes no determination about the actual historical classifications. Focused lint passed. Database integration, staging and statutory acceptance remain open.

| Source | Authority and evidence status | Application |
| --- | --- | --- |
| Policy v1.2.2, 17 December 2026 | Local staging baseline. Management approval reported by the coordinator. | Preserve controls and publication provenance. Publication remains pending. |
| Policies v1.0, v1.2 and v1.2.1 and approval package v1.1 | Historical drafts and supporting material. No local source copies identified in the repository. | Superseded terms do not control implementation. |
| Admin Acceptance Registers revisions 15 and 16 | Revision 16 is principal. This report uses the supplied defect and disposition extracts. No local register copies identified in the repository. | Numbering, snapshots, classification and QA exclusion still require acceptance evidence. |
| CAC incorporation, status report and Memorandum and Articles | Primary document facts supplied by transcription. The 16 May 2026 status report records historical standing. | Central issuer identity. Current standing and restricted evidence review remain open. |
| NRS portal evidence, 23 June 2026, and registration letter, 6 July 2026 | Supplied transcription. The earlier screenshot reported active taxpayer status and commencement pending. | Current commencement, VAT obligations, turnover category and fiscalisation require Accounts verification. |
| SCUML certificate, 9 July 2026 | Supplied transcription. No evidenced expiry. | Restricted document storage, review and ongoing compliance acceptance remain open. |
| QT-000207, 20 November 2026 | Expired historical quotation facts supplied by transcription. | Anonymized VAT regression only. |
| VTpass / PHED receipt, 24 October 2026 | Supplied historical sample. Business purpose, payer and recoverability unverified. | Redacted expense QA reference only. No posting. |
| Booking #0293D3B0 acceptance evidence | Supplied staging disposition. Simulated settlement is QA evidence. | Preserve records. Accounts no-posting certification remains outstanding. |
| Later Zoho exclusion | Explicit engineering scope addendum from the project owner. | Keep the operational application independent of Zoho. Any formal policy amendment belongs to management. |

Accounts must still review current documentary evidence, classification, tax-point and fiscalisation requirements, company bank and merchant ownership, and QA reporting exclusion. MD and Accounts acceptance of the staging financial controls remains outstanding. Expenses, the compliance register, manual reconciliation, Accounts dashboards and report exports remain undelivered.

## Phase 1 reporting foundations

Added invoice and payment provenance and a scoped verified-capture summary. The summary distinguishes captured customer funds from bank settlement and does not admit synthetic or unclassified payments. See [Accounts reporting acceptance](accounts-reporting-acceptance.md) for the migration, route, checks and remaining dependencies. No database replay, staging release or financial posting was performed.

## Phase 1 Accounts continuation

Local staging candidate on `codex/financial-operations-completion-v1.2.2-20261217`,
HEAD `d19a59b2e25d2a29c3908c7ff5ba2d83181a746f`. This batch supersedes the
previous Accounts implementation status above. See the [Accounts acceptance
record](accounts-reporting-acceptance.md) for the feature evidence matrix,
original-document gaps, and test results.

The existing enrolled workforce finance workspace links to an Accounts overview,
five operational registers, and Reports at `/admin/workforce/finance?view=accounts`.
The scoped JSON, CSV and PDF GETs live under `/api/v1/staff/workforce/finance/accounts`.
No new migration. The pending provenance migration remains forward-only and
unreplayed. The original payment queue and capture summary remain available.
Captures, fees, refunds and payment allocations reflect recorded operational
evidence. Actual bank receipts require a verified settlement source.

### Tracking this continuation

New source and tests

- `backend/src/modules/organization/accounts-report.ts`
- `backend/src/modules/organization/accounts-report.schemas.ts`
- `backend/src/modules/organization/accounts-report-export.ts`
- `backend/tests/api/accounts-report-boundaries.test.ts`
- `backend/tests/unit/accounts-report-access.test.ts`
- `backend/tests/unit/accounts-report.test.ts`
- `frontend/app/components/workforce-accounts.tsx`
- `frontend/app/components/workforce-accounts.css`
- `frontend/tests/unit/workforce-accounts.test.tsx`
- `frontend/tests/e2e/workforce-accounts.spec.ts`

Extended source, generated artifacts and records

- `backend/src/modules/billing/documents.service.ts`
- `backend/src/modules/billing/document-pdf.ts`
- `backend/src/modules/organization/workforce-work.service.ts`
- `backend/src/modules/organization/workforce.routes.ts`
- `backend/src/modules/organization/workforce.schemas.ts`
- `backend/src/modules/organization/workforce.openapi.ts`
- `backend/scripts/validate-openapi.ts`
- `backend/docs/api/allied-autotech.openapi.json`
- `backend/docs/api/endpoint-handbook.md`
- `frontend/app/components/workforce-finance.tsx`
- `frontend/lib/api/generated.d.ts`
- `backend/docs/accounts-reporting-acceptance.md`
- `backend/docs/financial-readiness-execution-report-v1.2.2.md`
- `backend/docs/site-completion-tracker.md`
- `frontend/docs/UI_UX_QUALITY_REGISTER.md`

The previous working-tree provenance, invoice and VAT changes and new files
remain part of the candidate. No commit, push, merge, release, staging or
production modification, provider activation, refund execution, financial posting
or external accounting integration took place.

## 19 December — account-only retirement validation continuation

Backend unit/API: 1365 passed, zero failed/skipped, 153 files. Lint and typing
passed. New guest payment service guard closes alternate callers before persistence
or providers. Shared synthetic aftercare products carry Accounts tax classification;
historical financial amounts and applied migrations remain untouched. OpenAPI
465 paths, route coverage 545 operations, secret guard 4242 files passed.
Frontend types/inventory regenerated. Full frontend pipeline, browser regression
and isolated database/legacy-suite reconciliation remain unfinished. No signed
candidate submitted, no new CI run, no merge/deployment or live activation.
Baseline financial-fixture-contract succeeded in run 50493598444; database-contract
failed there. Baseline success does not accept the uncommitted candidate.
See the latest site completion tracker checkpoint. Production remains NO-GO.

## 20 December 2026 — local regression and pre-signing source review

Evidence from the isolated local candidate before this review's additional
corrections: 171/171 purchasing and supply regression tests (11 files, no
skips); restricted runtime/schema safety 2/2, reconciliation 28/28 and
persistent provenance 30/30 on the earlier dedicated reconciliation target.
Backend unit/API 1,365/1,365 (153 files), schema and migration history,
secret guard, typechecks, lint, OpenAPI, route coverage and compilation
passed. Frontend 1,709 passed (252 files); 12 opt-in visual audit tests
were skipped by configuration, not counted as passed; lint, typecheck and
production build passed. Completed focused HTTP retirement browser run:
11/11; ten selected authenticated browser regression cases passed across
two runs after fixture repair. Full TLS/cross-browser and hosted staging
acceptance remain separate. Git diff whitespace passed. Whole-candidate
validation passed 15 of 17 commands; backend formatting reported 45
files (10 already changed, 35 unchanged from baseline), frontend formatting
reported two generated documentation files. Final formatting is open.

Source review of archive SHA256
1edc0e69a755c2b5a8183ef27b73b9e2a442d7cc36dce046d5259e96d27ce75e
at baseline bda3c4c78d2720ac225b41d48ce73ddfcd6e2169 identified a second
cancellation refund caller and a CI coverage gap. The proposed closure
centralizes the buyer-cancellation evidence requirement in the shared
helper, retains worker manual-review escalation, extends the existing
negative supply and historical account tests to cover direct retries, and
restores the six rewritten purchasing suites to isolated CI. The changed
synthetic reference privacy assertion tracks the new unique prefix.

Five obsolete guest-only browser suites are replaced with explicit
retirement assertions; the account-cookie routing test and separate
authenticated payment, invoice, order, quotation, aftercare and supply
regressions are retained. Both retirement project selections include the
rewritten suites. These corrections must be compiled and rerun before
claiming acceptance of the new diff. No test results are carried forward
as evidence for an unexecuted correction. No migration, policy publication,
live provider operation or production/staging change is authorized.

Final signed commit, exact-SHA CI, CODEOWNERS/review governance, full
authenticated staging acceptance and explicit release authorization remain
pending. Production remains NO-GO.

## 20 December 2026 - local source-closure acceptance

After the shared refund authority check was centralized, the isolated loopback
purchasing/supply run completed at 19:10 Africa/Lagos: 11 files, 171 tests passed,
zero failed or skipped (426.84 s). Staff cancellation retry and historical account
missing-buyer-audit regression cases passed. Secret guard passed for 4,284
non-ignored files. Earlier same-candidate unit/API run: 1,365/1,365; frontend
1,709 ordinary tests plus 12 opt-in visual audits passed across runs; expanded
retirement Playwright project 26/26. Backend and frontend builds passed.
Whole-candidate formatting, lint, typing and script validation passed after
formatting cleanup; Git whitespace validation passed. The 34 baseline formatting
targets were verified against Prettier output from the reviewed HEAD (33 content
diffs, one normalization-only entry). Earlier isolated financial acceptance:
runtime/schema safety 2/2, reconciliation 28/28, persistent provenance 30/30.

These are local results across completed runs, not a GitHub CI or hosted staging
approval. Full TLS/cross-browser, exact signed-commit CI, review governance,
authenticated staging and separate production authorization remain outstanding.
Root-generated node_modules caches are excluded. Production remains NO-GO.
