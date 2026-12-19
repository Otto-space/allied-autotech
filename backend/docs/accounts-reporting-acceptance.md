# Accounts reporting acceptance

| Requirement | Implementation | Evidence |
| --- | --- | --- |
| Financial provenance | New local and staging invoices and payments are marked synthetic. Existing rows and new production records default to unclassified. Company queries require positive verification. | Prisma client generation and schema validation passed. Migration replay and historical classification review remain open. |
| Verified capture summary | `GET /api/v1/staff/workforce/finance/summary` groups successful verified company captures by currency, using the recorded success timestamp and a bounded Lagos date range. It reports bank settlement evidence as unavailable. | Type checking and OpenAPI validation passed. Database aggregation and authorization tests remain open. |
| Payment register | Existing endpoint accepts an optional verified-company scope alongside prior filters. | Nine focused tests passed for validation and query construction. |
| Access and audit | Existing enrolled-workforce access, branch scope and `FINANCE_READ` apply. The summary writes a read audit within the access transaction. Finance responses use private, no-store caching. | Source inspection and focused lint. Runtime authorization and audit persistence remain unverified. |
| Accounts dashboard, remaining registers and reports | Pending. | Frontend API types regenerated. No new frontend view or CSV/PDF export. |

The forward-only migration is `20261217130000_financial_reporting_scope`. It adds two provenance columns and preserves historical classifications as unclassified. This candidate has no company-verification workflow, so its summary is intentionally empty until a separately reviewed evidence-based workflow exists. Unknown records must never be promoted automatically.

Database integration remains blocked by the previously observed local PostgreSQL authentication failure. Staging verification and Accounts approval remain open. Git diff validation is blocked by the missing baseline object previously recorded in the readiness report.

## Phase 1 continuation — local staging candidate

Branch `codex/financial-operations-completion-v1.2.2-20261217`, HEAD
`d19a59b2e25d2a29c3908c7ff5ba2d83181a746f`. Changes remain in the working tree.

| Area | Implemented | Acceptance evidence |
| --- | --- | --- |
| Overview | Issued invoice gross, current balances for the selected invoice cohort, verified captures by month and provider, initiated failure counts, open exceptions, pending and completed refund activity, recorded VAT categories. Bank receipts show evidence unavailable. | Mocked aggregation and Lagos boundary tests. Database and staging verification open. |
| Transactions and payments | One row per attempt in Transactions, one row per payment in Payments. Includes recorded fees, verification, provider references, permitted invoice links, refund references and stored provider reconciliation status where present. | Type checks and mocked query tests. Database results and provider evidence checks open. |
| Invoices and outstanding | Business references, issued and due dates, recorded invoice and VAT amounts, scope-checked original-invoice links, verified direct and order allocations, refund references, current ageing and existing invoice PDF rendering. Voids appear in the invoice register outside monetary totals. Credits without matching verified deposit evidence produce unknown balances. | Partial allocation, mismatch, exact arithmetic and overdue unit coverage. Database fixtures, document permissions and monetary reconciliation open. |
| Refunds | Original payment and permitted invoice links, recorded reason and approval, lifecycle and completion date. Completed activity requires both the successful state and a persisted processing timestamp. | Mocked aggregation and existing settlement-evidence unit suites. No execution or posting. |
| Reports | Transaction, invoice, payment, balances, refund, recorded VAT and customer statement exports. Statements take an exact invoice reference to locate the customer, then show only authorized invoices issued in the selected period. They show current verified allocations, with no opening balance or bank ledger. | CSV formula/escaping and precision tests, one-page PDF generation, API anonymous denial, mocked scoped authorization and audit outcomes. Independent reconciliation and multiformat staging sample review open. |
| Accounts workspace | Existing /admin/workforce/finance page links to /admin/workforce/finance?view=accounts. Tabs cover Overview, Transactions, Invoices, Payments, Outstanding, Refunds and Reports. Date, search, relevant status and provider filters, 25-row pages, details, exports and invoice downloads use authenticated routes. | jsdom rendering, filtering, pagination and denied export, with legacy finance units. Two browser cases are discoverable for 320 and 1280 pixels. Rendered responsive, accessibility, successful browser download and staging checks remain open. |
| Audit and access | Workforce enrollment and FINANCE_READ required, even for an administrator. Permitted branches and VERIFIED_COMPANY are enforced for the report and invoice document. Private no-store reads, rate-limited downloads, audited authenticated report/export outcomes, actor and request context. Date, provider, status, format and page entered in audit. Free-text search is represented by presence to avoid retaining customer search values. | HTTP authentication tests plus mocked service authorization and audit checks. Real assignment, revocation and persisted audit acceptance open. |

The routes use `GET /api/v1/staff/workforce/finance/accounts` (JSON),
`GET /api/v1/staff/workforce/finance/accounts/csv` (UTF-8 CSV with formula
protection) and `GET /api/v1/staff/workforce/finance/accounts/pdf` (branded
report PDF; an `invoice` business reference on that route requests the
existing invoice document format). Responses and exports exclude internal
record IDs. Search and paging never make excluded records eligible.
Reports limit source sets to 2,000 entries and PDF output to 200 report rows.
Dates cover up to 366 Africa/Lagos business days. Full export totals cover
matching rows across all pages and keep currencies separate.

### Documentary and operational gaps

- The local v1.2.2 policy is original repository text recording the management
  approval reported by the coordinator. Management approval of this candidate
  and authenticated staging policy publication are unverified.
- Admin Acceptance Registers revisions 15 and 16, earlier policies and approval
  instruments, CAC incorporation/status/Memorandum and Articles, NRS portal and
  registration letter, SCUML certificate, original quotation QT-000207, VTpass /
  PHED receipt, and the original staging booking and provider records were not
  located in the repository. The local readiness report and policy contain
  transcriptions, extracts and stated dispositions. The PDF issuer identity reuses
  the recorded company configuration. Documentary and statutory verification remain open.
- There is no reviewed, evidence-backed provenance promotion workflow in this
  candidate. No historical rows were classified. Company reports can legitimately
  be empty. The original provenance migration remains
  `20261217130000_financial_reporting_scope`. This continuation adds no schema
  change or migration and does not modify that migration.
- No authorized bank-credit evidence, settlement linkage or manual reconciliation
  register was found. Provider observation state cannot certify bank settlement.
  Financial exceptions are reported as scoped counts. Dedicated credit-note,
  immutable as-of balances, bank ageing and reconciliation workflows require
  separate evidence and acceptance.
- The prior loopback PostgreSQL login failed. This continuation had no verified
  empty isolated database available and made no database connection for integration
  or changes to credentials. Migration replay, Prisma database assertions and
  target db:check were not run. Staging and production were untouched.
- The specified disk script was missing. C: had approximately 32 GiB free
  during inspection. No dependency installation, Docker operation or build was
  performed. Whole-tree Git diff validation remained blocked by missing baseline
  objects. Existing work was preserved.

### Local verification

Backend typecheck and focused Oxlint passed. The selected Accounts report,
authorization and HTTP boundary, finance filter, financial document, and refund
evidence suites passed 55 tests across six files. Frontend typecheck and focused
ESLint passed. Accounts and legacy finance frontend unit suites passed seven tests
across two files. OpenAPI validation passed for 482 paths. Playwright discovered
two responsive cases. Live browser acceptance, database integration, staging
verification and management acceptance remain open.

After suppressing internal account and source identifiers in Accounts invoice PDFs,
the backend typecheck and focused lint passed again. The selected document,
report and access regression rerun passed 30 tests across three files. The final
frontend API type regeneration and typecheck passed.
