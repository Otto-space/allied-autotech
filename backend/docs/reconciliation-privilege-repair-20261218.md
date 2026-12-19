# Reconciliation privilege repair — 18 December 2026

## Repository integrity

Verified branch `codex/financial-operations-completion-v1.2.2-20261217` and HEAD
`d19a59b2e25d2a29c3908c7ff5ba2d83181a746f`. Existing financial implementation
changes were preserved. Repair changes cover the reconciliation test, a separate
test schema connection helper, example configuration and a PowerShell runner.
No commit, push, reset, stash, migration or deployment was performed by this repair.

## Root cause and remediation

The raw schema fixture previously selected DB_HOST, DB_PORT, TEST_DB_NAME,
DB_USER and DB_PASSWORD. It therefore used the application role for CREATE
SCHEMA. Prisma also uses DB_USER/DB_PASSWORD. Runtime restrictions were correct.
The fixture now uses TEST_DB_ADMIN_USER/TEST_DB_ADMIN_PASSWORD, with an explicit
matching TEST_DB_PORT. Before DDL the helper verifies both actual connections,
database name, literal loopback endpoint, role identity, database CREATE,
non-ownership of the database and absence of administrative role attributes.
The synthetic fixture and financial assertions are preserved. Transaction
rollback and connection cleanup remain mandatory.

## User-executed evidence

The supplied output from `AAT-Reconciliation-Repair-20261218-163312.log` verifies:

- Host 127.0.0.1, port 5432; database
  `aat_financial_readiness_20261218_104131_52260be9ee77_test`.
- Setup role `aat_finance_setup_dbbe875f8c8a`: database CREATE true,
  SUPERUSER/CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS false.
- Runtime login `aat_finance_runtime_acceptance_20261218`: database CREATE false;
  helper identity and attribute checks passed. This separate login inherits the
  existing restricted runtime role; its existing password was not reset.
- Stage B: 1 passed, 27 filtered out. Original schema/backfill test passed.
- Stage C: 23 passed, 5 failed, 0 skipped.
- Stage D: not executed because Stage C failed.
- Free space: 29.70 GiB before, 29.68 GiB after, above the 25 GiB minimum.

One Stage C failure was an import regression introduced during this repair:
PgClient was still needed by the concurrent lock test. Its import was restored;
focused lint and diff checks passed. This correction has not yet been rerun
against PostgreSQL.

The other four failures concern global due selection and reused run windows.
The retry test selected a 2002 period instead of its own 2014 fixture; the fixed
1900-period test received attempt 4 rather than attempt 1. The fixture uses
random periods, leaves committed synthetic data and queries a provider-wide due
queue. These observations establish fixture interference in the reused target,
not a demonstrated reconciliation business-logic defect. A clean isolated
baseline and appropriate fixture isolation must be established before rerunning
the complete acceptance sequence. Do not clear existing history, relax assertions
or modify the worker to select a convenient fixture.

## Limits

The original runtime role's non-administrative attributes, no database/schema
CREATE and no database/public-object ownership were supplied as catalog output
before provisioning. A complete post-run ownership/TRUNCATE/CRUD acceptance test
has not run. The original runtime-role test creates a temporary role through its
Prisma connection; its compatibility with a restricted execution connection still
requires review without weakening its assertions.

Database execution was performed by the user outside this sandbox. This session
could not independently connect. No staging or production resource was accessed
by this repair. Production remains on HOLD. Financial acceptance is incomplete.
## Fresh baseline continuation

The runner now accepts `-FreshBaseline` with the separate acceptance login.
It prompts for the existing local postgres provisioner, creates a uniquely named
database from template0, refuses a name already present, invokes the existing
empty-target migration verification and db:check, then grants access on that new
database only. Prior databases and their history are retained. It does not reset
or change the original runtime role's password or permissions. If any step fails,
the new database is retained for inspection and testing stops.

Eight mocked safety-boundary unit tests passed locally. Focused lint, Windows
PowerShell parser checks and syntax checks of all three embedded JavaScript
programs passed. Free disk at completion was 29.70 GiB. New database provisioning
and PostgreSQL tests await execution outside the sandbox with the user's local
credentials. A fresh baseline diagnoses historical contamination; it does not
establish that within-file fixture interference is repaired. Stage D remains
blocked on a passing Stage C.

## Fresh baseline result and cleanup blocker

User-supplied output for `aat_reconciliation_20261218_164758_6cd809fe_test`
shows 139 successful migrations and no schema difference. db:check validated the
schema and migration state, then failed deleting its temporary workspace with
EPERM. No PostgreSQL tests started on this database. Disk stayed above 29.65 GiB.

The runner now accepts an explicitly named `-ResumeBaseline`, with no CREATE
DATABASE or migration replay on that path. It verifies local identity and absence
of payment attempts/reconciliation runs before rerunning the complete db:check
gate, configuring acceptance access, and starting Stages A-C. Task TEMP/TMP are
scoped to an ignored backend/.tmp directory and restored afterward. Failed
temporary workspaces are retained; no pre-existing directory is deleted by this
change. Changing the temp location is a mitigation, not a verified diagnosis of
the original Windows EPERM.

Windows PowerShell and all four embedded JavaScript syntax checks passed.
The combined focused run had 11 passes and 2 failures: both junction cleanup
cases were blocked while creating junctions under the sandbox, before cleanup.
The eight schema-connection guard tests passed. Real db:check cleanup verification
and PostgreSQL acceptance on the fresh baseline remain pending external execution.

## Stages A-C accepted; Stage D prepared

Owner-executed log `AAT-Reconciliation-Repair-20261218-165437.log` supersedes
the pending A-C status below: scoped temporary workspace cleanup and db:check
passed on `aat_reconciliation_20261218_164758_6cd809fe_test`. Stage A passed,
Stage B passed 1 test (27 intentionally filtered), Stage C passed all 28 tests
with no failures/skips. Free disk stayed at or above 29.64 GiB. This verifies
the import correction and demonstrates the complete file passing on a clean
baseline; repeated-execution determinism on populated databases is not claimed.

The 34-file financial suite manifest exactly matches the prior V3 execution
JSON. The `-FinancialSuite -FreshBaseline` runner mode provisions an independent
baseline, verifies it, then executes only those files with default and JSON
reporters. Existing provisioned-workspace and privileged schema/role test gates
remain off because their separate prerequisites are absent. Skipped cases remain
outstanding acceptance requirements, not passing security tests. No test
assertions were removed or relaxed. Stage D execution remains pending external
execution with local credentials. PowerShell syntax and manifest validation passed.

## Final standard-suite execution evidence

Owner-supplied Stage D log `AAT-Reconciliation-Repair-20261218-165742.log`
and corresponding `.log.json` report establish:

| Stage | Result |
| --- | --- |
| New isolated database | `aat_reconciliation_20261218_165739_7c4a26d6_test`, local 127.0.0.1:5432 |
| Migration replay | All 139 successful, only on the new database |
| db:check | Passed; schema/history compatible |
| Role separation | Stage A passed before suite execution |
| Stage D files | 27 passed, 7 skipped, 0 failed |
| Stage D tests | 321 passed, 21 skipped, 0 failed, 342 total |
| Free disk | 29.64 GiB before, 29.58 GiB after |

Earlier Stage B passed its original regression and Stage C passed all 28
reconciliation cases. Stage D also passed all 28 reconciliation cases in the
broader suite. The financial worker implementation and financial assertions were
not changed. The original runtime role/password were preserved; separate
acceptance and setup logins were provisioned by the owner through the supplied
local commands. The import regression introduced during repair was corrected
and verified in both passing integration executions.

Skipped requirements remain open:

| File (under tests/integration) | Skipped | Missing prerequisite |
| --- | ---: | --- |
| database-runtime-role.test.ts | 1 | Separate privileged transaction fixture preserving runtime-role probes |
| database-schema-safety.test.ts | 1 | Isolated schema-owner fixture for deliberate rollback-only drift |
| work-finance-policy.test.ts | 3 | Provisioned workspace manifest and required prior state |
| work-payment-exceptions.test.ts | 3 | Provisioned workspace manifest and required prior state |
| work-refund-timing.test.ts | 4 | Provisioned workspace manifest and required prior state |
| work-refunds.test.ts | 4 | Provisioned workspace manifest and required prior state |
| workforce-finance.test.ts | 5 | Provisioned workspace manifest and required prior state |

The skipped security tests are not replaced by the connection guard's catalog
checks. Ownership/TRUNCATE/CRUD acceptance still needs those dedicated fixtures.
No staging or production change, Git commit/push/reset/stash, application database
reset, or discarded pre-existing work occurred. Databases and failed temporary
workspaces were retained; no broad cleanup was attempted. Production stays on
HOLD. This completes the requested standard test sequence with explicit skips,
not complete financial/hosted/management acceptance.

## Dedicated safety batch prepared

The two skipped safety cases now separate test-only provisioning operations from
the actual restricted application connection. `database-safety-connection.ts`
accepts TEST_DB_SAFETY_USER/PASSWORD only with explicit local test/safety flags,
matching fresh-baseline naming and actual server/database/role verification.
No elevated privilege is granted to the runtime or schema setup roles. Role
creation and deliberate schema drift still occur only inside rollback transactions
on the separate safety connection. The original assertions remain intact.

The actual application connection is independently checked for role attributes,
database/table ownership, database/schema CREATE and TRUNCATE before and after
the fixture. The runtime-role test additionally exercises ordinary CRUD using
that actual login. These assertions supplement the existing SET LOCAL ROLE probe.
All separate connections disconnect in finally blocks.

Runner option `-DatabaseSafety -FreshBaseline` creates a NEW isolated database,
uses existing migration and db:check gates, then executes only these two files
with their existing safety gate enabled. The local provisioner password is
passed only via separate test-fixture environment variables and restored after
the command. Sixteen guard unit tests, focused lint, formatting, PowerShell
syntax and diff checks passed. No real safety integration execution is claimed
yet. The 19 provisioned-workspace cases remain a separate unfinished batch.

## Safety batch cleanup recurrence

The user supplied `AAT-Reconciliation-Repair-20261218-171831.log`: migration
replay and schema comparison succeeded for
`aat_reconciliation_20261218_171828_07201e49_test`, then cleanup failed with
EPERM under the checkout-local temporary directory. Neither safety case ran.
The temporary-directory relocation alone did not resolve the cleanup problem.

The Prisma CLI wrapper waited for `exit` instead of `close`. It now waits for
stream closure before returning to workspace cleanup. Three new lifecycle tests
plus existing migration-safety and connection guards passed: 39 tests total.
Focused lint, PowerShell syntax and diff checks passed. The change corrects a
real ordering gap, but the external EPERM root cause is still unconfirmed.
Resume of the newly migrated empty baseline is supported for the safety batch,
with db:check still mandatory and no replay or database recreation. No result
for the two safety integration tests is claimed yet.

## Windows cleanup fallback and exact-target verification

The owner retry `AAT-Reconciliation-Repair-20261218-172250.log` still failed
workspace cleanup after successful schema checks; waiting for child close alone
did not resolve it. No safety tests started. The dependency junction was already
absent and copied files remained at the failed directory root.

Cleanup now falls back on Windows native recursive-remover EPERM only: it
explicitly unlinks copied files and removes empty directories, refuses symbolic
links/unknown entries, and propagates failures. Other filesystem errors are not
masked. Database verification is still failed if cleanup does not complete.
Thirty-three focused tests passed, including a simulated native EPERM regression
that removes only the synthetic copied tree and preserves its sibling, an I/O
error preservation test, lifecycle tests and migration-safety tests. Lint passed.

The exact retained copy at
`backend/.tmp/aat-acceptance-343143b65ab74658be95524a12433aa0/aat-migrations-ql0Jvw`
was resolved beneath backend/.tmp, its expected top-level files were checked,
then it was removed successfully with the updated cleanup routine. This was
task-created migration input only; no database or application data was removed.
This confirms exact-workspace cleanup now succeeds, not that the fallback is
necessarily exercised on every retry. The safety runner can resume
`aat_reconciliation_20261218_171828_07201e49_test` without migration replay.
Full db:check plus the two safety integration tests remain pending that execution.

## Database safety accepted; next seven policy cases prepared

Owner-supplied `AAT-Reconciliation-Repair-20261218-184441.log` records successful
db:check cleanup, Stage A, and 2/2 safety integration tests on the retained
`aat_reconciliation_20261218_171828_07201e49_test` baseline. JSON evidence is
the adjacent `.log.json`. Role creation/grants rolled back; schema drift rolled
back; original and added runtime connection/CRUD assertions passed. Disk stayed
at or above 29.55 GiB. The 19 workspace cases remained separate.

The next isolated batch comprises work-finance-policy (3) and work-refund-timing
(4). A guarded test-only helper creates synthetic owner/admin/customer actors,
checks literal loopback and actual restricted runtime identity before writes,
and uses the existing singleton-owner fixture. The tests retain their financial,
publication/concurrency, CSRF/MFA, audit and preservation assertions. The finance
case seeds a synthetic current policy when absent; new evidence files live only
in the task directory. Historical hardcoded target names/ports and actor manifest
dependencies were replaced with verified fresh local target expectations.
`-FreshBaseline -PolicyWorkspace` enables only these seven cases on a new
database. Five configuration/isolation unit tests passed, as did focused lint,
formatting, PowerShell parser and diff checks. Real policy integration execution
is pending. These synthetic policy actions do not constitute company approval
or hosted policy publication. Remaining workforce cases after this batch would
be 12 only if all seven pass; no pass is claimed yet.

## Policy batch fixture correction

The owner policy run `AAT-Reconciliation-Repair-20261218-184746.log` passed
6 cases and failed 1. Refund timing passed all 4; finance current-policy and
boundary cases passed. Publication received 422 before reaching the expected
403 capability denial because its legacy payload used blanket VAT applicability
and omitted required statutoryInvoiceReady=false. The test now parses synthetic
settings with financeApprovalSettingsSchema, uses LINE_LEVEL, and retains the
original 403/201/409 authorization/publication/replay and preservation assertions.
Server validation, permissions, financial values and business logic were not
changed. Optional identifier omission is explicitly accepted by the schema;
invalid supplied empty/placeholder values remain HTTP 422 assertions. This
corrects an obsolete test expectation and does not relax current policy rules.
Focused lint, formatting and five isolation tests passed. A new isolated policy
batch is needed to verify the corrected integration request, because the previous
database retains its 101-version and bank-calendar fixture history.

## Policy batch accepted; payment exception batch prepared

Owner rerun `AAT-Reconciliation-Repair-20261218-190209.log` passed all 7 policy
cases on fresh local `aat_reconciliation_20261218_190207_f9135de3_test`.
All migration/db:check/role gates passed, free space stayed above 29.46 GiB.
This verifies the v1.2.2 fixture correction. Twelve gated cases remain.

Next are the 3 administrator payment-exception cases, with a fresh synthetic
pending payment and explicit owner/admin/customer/refund-approver staff actors.
Their guard checks local test flags/name/host/port and actual runtime privileges
before any fixture write. The test selects its exact newly created payment,
not an arbitrary historical financial row. Original role-denial, private fields,
CSRF, atomic/concurrent transition, audit and full financial fingerprint
assertions remain. No provider event or financial settlement is fabricated.
`-FreshBaseline -PaymentExceptions` runs only that file with JSON evidence.
Five isolation guards, focused lint/formatting, PowerShell syntax and diff
checks passed. Real integration execution remains pending. The 4 refund and
5 managed-finance cases have not been prepared or executed by this batch.

## Exceptions accepted; refund inspection prepared

Owner execution `AAT-Reconciliation-Repair-20261218-190649.log` passed all 3
exception cases, with migration replay, db:check and separate-role gates passed
on new `aat_reconciliation_20261218_190647_3c7f42d4_test`. Disk remained above
29.43 GiB. Nine original gated cases remain outstanding.

The next 4 refund-inspection tests provision their own synthetic base through
a distinct RUN_REFUND_INSPECTION_TESTS gate, using the previously verified actor
and target checks. The historical WORK_PAYMENT_FIXTURES dependency is replaced
by fresh synthetic actors/customer/branch. Existing refund setup still creates
its manual payment and reviews its synthetic capture through HTTP; amounts,
refund statuses and original privacy/delegation/revocation/CSRF/audit/cancellation
and no-ledger-entry assertions are unchanged. No external provider is called.
The runner explicitly disables historical fixture reuse and writes a fresh
manifest in task TEMP. Seven isolation tests, focused lint, formatting,
PowerShell syntax and diff checks passed. Real 4-case execution is still pending.
The remaining 5 managed-finance cases are not covered by this batch.

## Refund inspection accepted; exact remaining scope

Owner execution `AAT-Reconciliation-Repair-20261218-191105.log` confirms all four
refund inspection tests passed after migration/db:check/role gates on a new local
test database. Free disk remained at least 29.38 GiB. The original 342-case suite
now has passing evidence for 337 distinct cases across separate runs: 321 standard,
2 safety, 7 policy, 3 exceptions, 4 refunds. This does not represent one combined
342-case pass. Five managed-finance workspace cases still need fixture preparation.

Those cases retain dependencies on notification actor, order, and job manifests
from a historical target. A safe replacement must provision the same access and
source topology on a fresh test database, preserve the 33-visible/3-foreign
payment boundary and all pagination/audit/preservation assertions, and explicitly
handle the current reporting-scope rules. No historical company rows may be
reclassified or used to satisfy these synthetic tests. No fixture implementation
or integration pass for these five is claimed by this checkpoint.

## Final managed-finance fixture prepared

The remaining five tests now use provisionWorkforceFinanceFixture instead of old
notification/order/job manifests. Target/role guards run first, and existing
payments/orders/bookings block fixture creation. Current versioned assignments
enroll one scoped accountant and actors with other responsibilities; a suspended
actor covers authentication denial and the original weak-MFA session remains.
Fresh linked order/booking fixtures reproduce the existing own/foreign branches.
All original five test assertions and existing financial fixture amounts remain.
Preservation snapshots are still taken after base provisioning and before the
case-owned payments/invoices/quote, with original/owned hashes, audits and session
cleanup checked after acceptance. No historical records are reclassified.

Runner `-FreshBaseline -WorkforceFinance` records JSON and task-local preservation
evidence; it runs no other test file. Five isolation tests, focused lint,
formatting, PowerShell syntax and diff checks passed. Actual five-case execution
is pending external local credentials. Passing this final batch would establish
separate-run evidence for all 342 original cases; it would not authorize a commit,
push, migration to an existing environment, policy publication or deployment.

## Completed local acceptance — all original cases have passing batch evidence

The owner supplied final log `AAT-Reconciliation-Repair-20261218-191833.log`:
all 5 managed-finance cases passed on NEW isolated local database
`aat_reconciliation_20261218_191831_946431cb_test`. All 139 migrations replayed,
db:check and cleanup passed, and role checks passed. Final batch free space was
29.41 GiB, above the 25 GiB floor. Original source branch/HEAD remain as recorded.

| Acceptance batch | Passed | Evidence log basename |
| --- | ---: | --- |
| Standard financial suite | 321 | AAT-Reconciliation-Repair-20261218-165742.log |
| Database safety | 2 | AAT-Reconciliation-Repair-20261218-184441.log |
| Finance policy/refund timing | 7 | AAT-Reconciliation-Repair-20261218-190209.log |
| Payment exceptions | 3 | AAT-Reconciliation-Repair-20261218-190649.log |
| Refund inspection | 4 | AAT-Reconciliation-Repair-20261218-191105.log |
| Managed finance | 5 | AAT-Reconciliation-Repair-20261218-191833.log |
| Original suite cases with passing evidence | 342 | Separate isolated executions |

Earlier failed attempts remain part of the audit trail. This table means all
original cases have passing evidence across the listed controlled batches,
not that one combined invocation passed 342 tests or that earlier artifacts
describe the exact final working tree. No assertion was bypassed to count a skip
as a pass. The final batch's afterAll preservation assertions passed as part of
Vitest, including original/owned financial hashes, read-audit equality and zero
temporary sessions.

The root task (privilege separation and local financial execution) is complete.
All changes remain uncommitted for review; unrelated pre-existing work was retained.
No payment-worker business logic, application-role password, existing application
database, staging/production migration or live provider operation was changed.
No commit, push, reset or stash was performed. New isolated databases and local
evidence remain retained for review, not automatically deleted. Required release
review/CI, hosted acceptance and documentary/management approvals are separate
open gates. Production remains on HOLD.
