# Accounts and management approval — provenance and bank reconciliation

Status: approval requested, NOT approved. No company record has been classified.

SYNTHETIC_QA is test activity and cannot be promoted. UNCLASSIFIED is excluded
pending review. VERIFIED_COMPANY means the selected record's company provenance
was reviewed against private evidence; it does not certify bank settlement, tax
compliance or that an invoice has been paid. Existing amount/lifecycle filters
continue to govern reports. Rejection leaves records unclassified; reversal is
a new linked decision restoring exclusion without deleting earlier history.

The project owner has confirmed the technical maker-checker control: the evidence
submitter must not approve or reject their own evidence. A reversal requires the
separately granted FINANCIAL_PROVENANCE_REVERSE capability and a reviewer different
from the original decision-maker. This engineering control decision is not a
substitute for written company policy ratification.

Management must name eligible submitters/reviewers/approvers/reversal authorities,
approve acceptable documentary evidence, the retention/expiry period, discrepancy
escalation and publication policy. Technical access requires an active verified
account/MFA, FINANCE_READ branch assignment and a separately granted
FINANCIAL_PROVENANCE_REVIEW capability. No existing Accounts title automatically
grants either capability. The reversal capability must be explicitly granted by
the authorized administrator. Publication remains off until company policy
approval and acceptance. Evidence registration remains blocked until the approved
retention period is configured.

Reviewer procedure: the submitter selects one record, reads its exclusion reason
and history, registers/uploads private evidence and confirms the uploaded bytes.
A different reviewer signs in, inspects the sealed evidence, provides a specific
rationale and submits VERIFY or REJECT against the latest decision identifier.
A reversal is performed only by a different reviewer with the separately granted
FINANCIAL_PROVENANCE_REVERSE capability, never by the original decision-maker.
On conflict refresh and review; do not force a second decision. Investigate
discrepancies rather than fabricate evidence or alter payment amounts. Record
access, reviewer identity, SHA-256, timestamps and request correlation must remain
auditable. Expired/revoked evidence cannot support a new decision; historical
decision records remain append-only and unchanged.

The storage port has no object-version API. The technical design seals uploads
under a server-only random object key and rehashes it at decision/access time.
This prevents browser upload substitution but is not provider WORM retention or
protection from privileged storage administrators. Approve access/retention controls
and a backup/restore procedure for evidence and its database metadata.

## Bank reconciliation decisions required

Approve a redacted actual bank statement sample and map date/reference/currency,
debit-credit signs, decimal precision, encoding and stable transaction identifiers.
Approve bank-account ownership, booking/value date rules, statement cutoff and
duplicate-batch/duplicate-line handling. Specify matching date windows and amount
tolerance (no nonzero tolerance assumed), treatment of fees/net settlement and
whether split/aggregate allocation is allowed. Define unmatched/duplicate credits,
underpayments, overpayments, missing bank entries and escalation/disposition rules.
Name import, investigation, matching and independent approval authorities, report
cadence and audit retention. A match must never create a second payment capture or
rewrite a confirmed amount. See the Batch 1 specification for models/API/UI and
acceptance scenarios; manual reconciliation product implementation is separate.

## Sign-off (names and dated approval evidence; no signature required)

MD — Chinwi Osaro: pending. Accounts authority — named appointee: pending.
Approved reviewer/grant policy: pending. Evidence standard and retention: pending.
Rejection/reversal and discrepancy procedure: pending. Bank format and matching
rules: pending. Publication authorization/evidence reference: pending.
Engineering/staging acceptance evidence: pending completion; production NO-GO.
