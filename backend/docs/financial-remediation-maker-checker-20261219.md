# Financial provenance maker-checker and reporting correction

Date: 19 December 2026
Candidate base: `d19a59b2e25d2a29c3908c7ff5ba2d83181a746f`
Branch: `codex/financial-operations-completion-v1.2.2-20261217`

## Decision confirmed by project owner

The technical maker-checker control is confirmed:

- The evidence submitter cannot approve or reject that same evidence.
- A decision reviewer must have the ordinary `FINANCIAL_PROVENANCE_REVIEW`
  capability, active MFA-backed session, `FINANCE_READ`, and matching branch scope.
- Reversal additionally requires `FINANCIAL_PROVENANCE_REVERSE` and the reviewer
  must differ from the reviewer who made the decision being reversed.
- Evidence revocation is also treated as a separately authorized action. The
  evidence submitter and the reviewer who made the latest decision using that
  evidence cannot revoke it; a different reversal-capable reviewer must act.
- Reversal decisions append history and do not mutate or delete prior decisions.

This is a project-level engineering confirmation. It is not a substitute for
written company policy approval by the Managing Director and Accounts authority.
No employee capability is granted by this change; the authorized administrator
must explicitly grant both capabilities to named accounts.

## Evidence retention

The previous implementation assigned sealed evidence a fixed 24-hour expiry.
That was an upload-link-style TTL incorrectly applied to retained financial
supporting evidence.

The correction separates the short-lived upload URL expiry from sealed-evidence
retention. `FINANCIAL_PROVENANCE_EVIDENCE_RETENTION_DAYS` is now an explicit,
optional server setting (1–3650 days). Registration fails closed with HTTP 503
until a company-approved retention period is configured. No retention period is
selected by engineering in this patch. The publication flag remains off by default.

The existing evidence metadata and decision history remain append-only. Expiry or
revocation prevents future use/access but does not delete prior decision history.
The S3-compatible provider still does not expose WORM/object-version guarantees;
backup/restore and privileged-storage-administrator controls remain separate gates.

## Finance summary consistency

The previous summary grouped `SUCCEEDED` payments with a `VERIFIED` settled attempt
but did not explicitly compare the verified capture amount and currency with the
payment's server-owned amount and currency. The Accounts detailed report already
uses those equality checks.

The summary query is changed to aggregate only rows where:

- Payment status is `SUCCEEDED` and reporting scope is `VERIFIED_COMPANY`.
- A settled attempt belongs to that payment and is `SUCCESSFUL` / `VERIFIED`.
- `verifiedAmountKobo` equals `Payment.amountKobo`.
- `verifiedCurrency` equals `Payment.currency`.
- The payment is not a vehicle-transaction payment and one of its source paths
  is within the actor's current finance branch scope.

The query remains bounded by the requested Lagos calendar date range and returns
`bankSettlement: UNAVAILABLE`; a provider capture is not represented as bank
settlement confirmation.

## Company identity check

The static company identity values in `backend/src/config/company-identity.ts`
were compared with the supplied CAC Certificate of Incorporation and CAC Status
Report:

- Legal name: ALLIED AUTOTECH LIMITED.
- RC number: 9550095.
- Registered address: Plot 133, Stadium Road, Port Harcourt, Rivers State, Nigeria.
- TIN: 2623223727857.

The supplied CAC documents match these values. No identity-file change is required.
This check does not independently verify tax registration status beyond the supplied
certificate or establish tax/legal advice.

## Focused tests added or changed

- Submitter cannot approve or reject their own evidence.
- A different authorized reviewer can inspect and decide on submitted evidence.
- Reversal requires the separate reversal capability.
- The original decision-maker cannot reverse their own decision, even when holding
  the reversal capability.
- A second authorized reversal reviewer can append the reversal.
- The evidence submitter and the latest decision-maker cannot revoke supporting
  evidence; a different reversal-capable reviewer can revoke it.
- Evidence registration fails before upload/storage writes when retention is not
  configured.
- Workforce finance summary acceptance asserts the exact verified capture amount,
  currency, branch scope, and unavailable bank-settlement status.

## Validation status

The source archive was reviewed read-only. This remediation is a proposed patch
against the user's current uncommitted candidate. It has **not** been applied to
the user's Windows working tree and has **not** been compiled or executed in this
container because the complete repository and its dependencies are not present here.

Required validation after applying the patch:

1. Backend typecheck and focused lint for provenance service, capability schema,
   workforce finance summary and integration tests.
2. Run only `tests/integration/financial-provenance.test.ts` on the established
   isolated `_test` database with the approved temporary runtime/setup roles.
3. Run only the focused `tests/integration/workforce-finance.test.ts` acceptance
   mode that verifies the finance summary fixture; preserve its evidence files.
4. From `backend`, run `npm run openapi:export` then `npm run check:openapi`.
5. From `frontend`, run `npm run api:types` then the focused typecheck/lint.
6. Re-run the two passing Accounts browser cases only if the generated frontend
   contract or UI implementation changes their relevant imports or behavior.
7. Run exact-candidate GitHub CI only after the owner authorizes a signed commit/push.

No database migration is required for these code changes. No migration was run.
No production/staging database was accessed. No commit, push, merge or deployment
was made. Admin, Customer and Workshop acceptance remain deferred. Zoho remains
excluded, Paystack remains test-only and Monnify remains deferred. Production stays
NO-GO until company approval, authenticated staging acceptance, exact-SHA CI,
backup/restore, monitoring and migration/recovery gates are evidenced.
