# Guest purchasing retirement — execution checkpoint

Date: 19 December 2026, Africa/Lagos. **Incomplete; production NO-GO.**

## Source and preservation

Branch: codex/financial-operations-completion-v1.2.2-20261217.
Local/remote baseline verified: bda3c4c78d2720ac225b41d48ce73ddfcd6e2169.
Existing uncommitted retirement and financial changes were preserved. No reset,
database deletion, applied-migration edit, production/staging connection, provider
transaction, commit, push, merge or deployment was performed. Missing disk-script
preflight was explicitly waived by the owner; measured free space remained above
34 GiB in this continuation. SSH signing uses an ssh-ed25519 public key.

## Corrections in this continuation

- payments.service.ts: guest intent creation, initialization and guest-triggered
  verification now fail with 410 regardless of purchasing feature flags. Active
  web routes were already retired, but these alternate service callers remained
  open. Existing internal webhook/settlement/refund processing is preserved.
- tests/api/guest-purchasing-retired.test.ts: three direct-service cases require
  refusal before database/provider use; an injected proxy fails on DB access.
  The complete retirement API/direct-service file has 33 passing cases.
- tests/helpers/aftercare.ts: newly created synthetic approved products explicitly
  use STANDARD_7_5 and taxReviewedAt. Saved historical order amounts are unchanged.
  The account-only suite explicitly resets taxCategory to UNCLASSIFIED and clears
  taxReviewedAt in its negative test; that protection was not weakened.
- Three guide assertions now pin financial-policy-work v11, retaining existing
  agreement, invoice, VAT and permission checks; the provenance capability is
  explicitly asserted. The obsolete positive guest API-contract test was replaced
  with active guest-route/authority exclusion and retained customer checkout checks.
- purchase-retirement.spec.ts adds nine legacy-page/cart routing cases.
  playwright.runtime.config.ts registers them and replaces guest document modal
  selection with authenticated invoice/sharing regressions, preserving unrelated
  selections. The old mixed suites remain present pending complete reconciliation.
- playwright.purchase-retirement.config.ts provides focused loopback HTTP checks
  and an account-financial regression selection. It retains the full runtime
  configuration's HTTPS/cross-browser gates; it does not claim they passed.
- Product scope, scope register, Help/Learn content register, UI quality register,
  financial execution report and site tracker were updated. API artifacts/types
  and the coverage inventory were regenerated from the active schema.

## Actual validation

| Check | Result |
| --- | --- |
| Backend lint/typecheck | PASS |
| Fresh backend unit/API run | 153 files; 1,365 passed; zero failed/skipped |
| Backend JSON evidence | backend/.tmp/guest-retirement-unit-api.json, success independently verified |
| Initial backend run | Seven failures, corrected; not counted as passing evidence |
| OpenAPI export/validation | PASS, 465 paths |
| Mounted route coverage | PASS, 545 operations and four explicit infrastructure routes |
| Repository secret guard | PASS, 4,242 non-ignored files at execution |
| Frontend API types/inventory | PASS, 545 operations |
| Full frontend format/lint/typecheck | PASS |
| Frontend unit tests | 252 files passed; two skipped; 1,709 tests passed and 12 skipped |
| Frontend skips | Conditional visual-audit files; no skipped case counted as passed |
| Frontend optimized build/postbuild | PASS |
| Focused retirement HTTP E2E | Nine cases emitted PASS; runner teardown did not finish and was interrupted; not a clean completed run |
| Full shared browser harness | Failed before tests: local OpenSSL TLS helper exited 3221225794 |
| Authenticated browser regression selection | Authored/retained, not executed in this continuation |
| New isolated DB acceptance | NOT RUN; required credentials unavailable in this tool session |
| Complete database/financial contracts on current diff | NOT RUN locally; no new exact-diff CI run |

The frontend visual-audit skips are in home-audit-isolated.test.tsx and
visual-audit-isolated.test.tsx, conditional on RUN_VISUAL_AUDIT_COMPONENTS.
Browser fixtures use synthetic API responses and do not prove authenticated
staging acceptance. Account-cookie cart selection proves routing only.

The owner authorized the previously rejected telemetry disclosure. Validation
resumed after that authorization; no automatic approval rejection was bypassed.

## CI evidence and signing

Known baseline only:
[Backend database safety run 50493598444](https://github.com/Otto-space/allied-autotech/actions/runs/50493598444)
has financial-fixture-contract SUCCESS and database-contract FAILURE at the old
guest purchasing access step. The three-account CI architecture is retained.
[Secret guard run 50493598446](https://github.com/Otto-space/allied-autotech/actions/runs/50493598446)
is SUCCESS. These results do not validate current uncommitted source.

No signed candidate SHA, new GitHub signature verification or new workflow run
exists for this continuation: signing/push remain gated on complete local checks.
The existing SSH configuration/public algorithm were checked, not a new signature.

## Remaining work and blockers

1. Complete individual legacy guest integration/browser-suite reconciliation,
   migrating unique ownership, historical settlement, refund, idempotency and
   audit cases to authenticated or explicit historical fixtures. Mixed suites
   have not been deleted or indiscriminately skipped for a green result.
2. Obtain approved local runtime/schema/safety credentials through private local
   setup, verify the actual disposable target, and execute the required affected
   integration, migration-integrity and privilege contracts. Do not substitute
   an application, staging or production database. Prior 43-case evidence is
   retained history and does not validate the new shared fixture/service change.
3. Resolve browser-harness startup/teardown limits, obtain completed retirement
   and authenticated financial browser runs, and retain their actual reports.
   Do not disable TLS/security assertions or claim interrupted runs as green.
4. Review the whole remediation diff; only after local gates pass, stage intended
   files, diff-check, sign, verify, push with existing hooks and inspect exact-SHA CI.
5. Review governance/CODEOWNERS, company/Accounts decisions, authenticated staging,
   recoverability, migration/rollback and monitoring gates remain separate release
   requirements. No merge, deployment or live activation is authorized here.

Zoho/Monnify remain deferred; Paystack test-only. **Production remains NO-GO.**

## Current candidate file inventory

Includes preserved pre-existing changes, not solely edits from this continuation.

- `.github/workflows/backend-database-safety.yml` (M)
- `backend/docs/api/allied-autotech.openapi.json` (M)
- `backend/docs/api/endpoint-handbook.md` (M)
- `backend/docs/financial-readiness-execution-report-v1.2.2.md` (M)
- `backend/docs/site-completion-tracker.md` (M)
- `backend/src/modules/learning/learning.content.ts` (M)
- `backend/src/modules/orders/order-pickup.openapi.ts` (M)
- `backend/src/modules/orders/order-supply-exception.openapi.ts` (M)
- `backend/src/modules/orders/orders.service.ts` (M)
- `backend/src/modules/orders/parts-quotes.service.ts` (M)
- `backend/src/modules/orders/purchase.routes.ts` (M)
- `backend/src/modules/payments/payments.service.ts` (M)
- `backend/src/openapi/document.ts` (M)
- `backend/src/routes/index.ts` (M)
- `backend/tests/helpers/aftercare.ts` (M)
- `backend/tests/integration/order-pickup.test.ts` (M)
- `backend/tests/integration/order-supply-exception.test.ts` (M)
- `backend/tests/integration/purchase-review.test.ts` (M)
- `backend/tests/unit/additional-service-quote.test.ts` (M)
- `backend/tests/unit/agreed-service-work.test.ts` (M)
- `backend/tests/unit/catalogue-learning.test.ts` (M)
- `backend/tests/unit/invoice-identifiers.test.ts` (M)
- `backend/tests/unit/openapi-handover.test.ts` (M)
- `backend/tests/unit/public-capabilities.test.ts` (M)
- `backend/tests/unit/purchase-api-contract.test.ts` (M)
- `docs/PRODUCT_SCOPE_AND_RELEASE_STRATEGY.md` (M)
- `docs/SCOPE_2_FEATURE_REGISTER.md` (M)
- `docs/help-learn/CONTENT_REGISTER.md` (M)
- `frontend/app/cart/page.tsx` (M)
- `frontend/app/components/parts-quotations.tsx` (M)
- `frontend/app/components/product-actions.tsx` (M)
- `frontend/app/components/purchase-cart.tsx` (M)
- `frontend/app/components/purchase-quotations.tsx` (M)
- `frontend/app/components/site-footer.tsx` (M)
- `frontend/app/purchase/layout.tsx` (M)
- `frontend/docs/UI_UX_QUALITY_REGISTER.md` (M)
- `frontend/docs/api-coverage.json` (M)
- `frontend/docs/api-coverage.md` (M)
- `frontend/lib/api/generated.d.ts` (M)
- `frontend/playwright.runtime.config.ts` (M)
- `backend/docs/guest-purchasing-retirement-execution-20261219.md` (??)
- `backend/src/modules/orders/purchase-retired.routes.ts` (??)
- `backend/tests/api/guest-purchasing-retired.test.ts` (??)
- `backend/tests/integration/purchase-account-only.test.ts` (??)
- `frontend/playwright.purchase-retirement.config.ts` (??)
- `frontend/tests/e2e/purchase-retirement.spec.ts` (??)
- `backend/docs/financial-remediation-batch2-20261218.md` (M; final cross-reference update)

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
