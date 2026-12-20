# Batch 2 — incomplete engineering checkpoint

Current status at 22:57 on 18 December: implementation and isolated local
acceptance VERIFIED LOCALLY, with all 25 provenance database/API cases passed
and zero failed/skipped. See the final entry in
`financial-remediation-batch2-candidate-review-20261218.md` and the tracker.
The incomplete checkpoints below are retained history and must not trigger
duplicate implementation or reruns. CI, staging, company approval and recovery
release gates remain open; production remains NO-GO.

Branch and HEAD match the original baseline. Existing work and Batch 1 workflow
changes were preserved. No commit, push, migration, provider transaction or
deployment occurred. Initial free disk was above 25 GiB.

Implemented `src/modules/organization/provenance-decision.ts` and its unit tests:
strict single-record input, mandatory rationale/evidence reference/digest,
expected scope and prior-decision identity, unconditional synthetic QA refusal,
explicit verification/rejection/reversal transitions and no implicit reversal.
Seven targeted unit cases passed; formatting and lint passed. This pure transition
module does NOT validate that referenced evidence actually exists or is authorized.

**Not delivered:** authorized transactional service, persistent decision history,
immutable audit linkage, concurrency/idempotency enforcement, evidence ACL/expiry,
API routes/OpenAPI/contracts, reporting exclusion updates and company review UI.
No record classification took place. The workflow must remain unavailable until
these are implemented, tested and independently approved for publication.

The final source/security review and fresh lightweight CI validation requested in
Batch 2 are not complete. Batch 1's CI validation cannot stand in for exact-SHA CI.
Bank-reconciliation decision specification remains in the Batch 1 report; a concise
Accounts sign-off document is still required. No production-readiness claim is made.

Remaining gates: BLOCKED provenance workflow completion; BLOCKED remaining
engineering review; PENDING APPROVAL company evidence/reviewer/reversal standards
and bank reconciliation decisions; PENDING CI exact reviewed commit; PENDING
STAGING authenticated Accounts acceptance; BLOCKED target backup/populated restore
and migration/recovery verification. Zoho deferred, Paystack test only, Monnify
deferred; Admin/Customer/Workshop acceptance owner-deferred. Production NO-GO.
## Continuation — evidence byte verification (not workflow completion)

Added provenance-evidence.ts and its focused tests. It uses the existing bounded
storage read port, requires a server-sourced private registry entry, reviewer ACL,
unexpired/unrevoked evidence, a constrained provenance object prefix, exact size
and digest, and hashes actual object bytes with timing-safe comparison. Storage
failures fail closed. Ten tests passed; lint and formatting passed. It is not yet
wired to an authorized persistent registry or transaction service; the caller
must reload/lock ACL and expiry before commit. A request must never supply the
RegisteredProvenanceEvidence object as trusted registry data.

This continuation DOES NOT complete the requested batch. Persistent evidence
registration/ACL model, durable decisions, atomic service/audit integration,
authorization, API/OpenAPI/generated contracts, Accounts handover and remaining
source review are still unfinished. No migration was created or executed, no
record classified, and no accepted suite rerun. Branch/HEAD remain the recorded
baseline; Batch 1/earlier work are retained. Production remains NO-GO.

## Continuation — integrated implementation, targeted DB acceptance pending

The earlier missing-source lists above are historical checkpoints. The persistent
registry, append-only decisions, authorized transactional service, atomic existing
AuditLog integration, evidence verification, API/OpenAPI/generated contracts and
Accounts review screen are now implemented. Source/security review and Accounts/
bank-reconciliation approval handover are recorded in
`financial-remediation-batch2-candidate-review-20261218.md`, with the complete
106-file candidate inventory and actual validation. Do not rebuild these
components from the older lists above.

Six API boundary cases, three screen component cases and one new policy-session
regression passed. Prior transition/evidence helper evidence remains retained.
The 25 new integration cases have only been collected/skipped, not passed against
PostgreSQL. The new forward migration is authored but not applied. The report
contains one isolated local credential-dialog command for that acceptance.
Batch 2 is not accepted complete until the missing actual DB validation passes.
Publication remains off; no classification, commit, push or deployment occurred.
CI, hosted acceptance, company approvals and recovery gates remain outstanding.

## 19 December — guest retirement validation continuation

The original provenance local acceptance remains retained history. Current
account-only retirement work, fresh 1365-case backend unit/API success, frontend
1709 passes/12 skips/build success and unresolved browser/database/legacy-suite
gates are recorded in guest-purchasing-retirement-execution-20261219.md.
No exact-diff commit/CI acceptance is claimed. Production remains NO-GO.
