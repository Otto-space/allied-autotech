# ALLIED AUTOTECH
# Financial and Commercial Operations Policy
**Version 1.2.2 | Management approval reported; staging implementation baseline | 17 December 2026 | Africa/Lagos**

**Status:** Management approval has been communicated by the project coordinator. Staging implementation and publication remain pending. This document is not a production release authorization.  
**Brand / trading name:** Allied AutoTech.  
**Registered legal entity, registered address, CAC number and NRS Tax ID:** To be verified and inserted by the authorized Managing Director and Accounts officer before statutory invoice issuance.  
**Management roles:** Chinwi Osaro — Managing Director; Chider Mbachu — Accounts; Newworld Orlu — Operations Supervisor; Michael Enoch — Technical acknowledgement.  
**Staging effective date:** The timestamp of successful staging publication. **Production effective date:** Not set; requires separate production go/no-go after company identity, tax, merchant, statutory invoicing and operational release gates pass.

> This revision supersedes v1.2.1 to correct statutory section references and record the current operating decisions. The project coordinator reports that Chinwi Osaro (Managing Director) and Chider Mbachu (Accounts) verbally approved the financial policy principles and directed implementation. No wet signatures or separate written approval references were requested. This is a record of the approval as communicated to the project coordinator; it does not represent that either person personally signed this document or authenticated the application publication. The actual staging publisher must be recorded by the application. This policy does not authorize production activation.

## Revision history

| Version | Change |
|---|---|
| v1.0 | Original 38-section management review draft. |
| v1.1 | Added decision schedule and management / Accounts review instruments. |
| v1.2 | Introduced standalone financial operations and statutory VAT invoice controls. |
| v1.2.1 | Replaced external accounting synchronization with a company-owned official ledger and manual reconciliation; retained QA-only controls. |
| v1.2.2 | Records the management decisions communicated for staging implementation; confirms company-owned Zoho Books as the official ledger, Paystack as primary website payment provider, Monnify deferred, VAT-exclusive prices and line-level tax classification; corrects Nigeria Tax Act 2025 references to the edited 1 January 2026 National Assembly text; separates staging policy approval from statutory invoice and production readiness. |

## 1. Purpose and scope

This policy governs customer quotations, service bookings, spare-parts sales, vehicle enquiries, payments, refunds, discounts, tax, invoices, financial records, reconciliation, reporting, staff authority and related customer communications.

It applies to all Allied AutoTech personnel and to every company-controlled website, payment, operational and financial process. It is intended to protect company funds, provide accurate customer balances, prevent unauthorized transactions, preserve an audit trail and support compliance with applicable Nigerian law.

This policy records the management decisions communicated to the project coordinator. Items explicitly marked **Deferred / not configured** remain disabled; no numeric fee, deadline, discount ceiling, warranty period or refund threshold is invented by this revision. Staging publication does not make statutory invoices or live payment operations production-ready.

## 2. Confirmed management decisions and financial principles

The following operating decisions are approved for staging implementation as reported by the project coordinator:

1. **Official accounting platform:** The company's own Zoho Books organization is the official company ledger. The personal Zoho test organization previously used by the project coordinator is excluded from all Allied AutoTech accounting, integration and reconciliation. Do not create further Allied entries in that personal organization.
2. **Website payment provider:** Paystack is the primary website payment provider. Staging uses Paystack TEST mode only. Monnify is deferred and must remain disabled for the initial release.
3. **Operational records:** Allied PostgreSQL remains the operational transaction subledger for quotations, invoices, payment attempts, verified payments, provider references, refunds, credits, balances and audit events.
4. **Accounting handoff:** Initial reconciliation is manual. Accounts exports Allied records and matches them to actual Paystack transaction/settlement reports and company bank credits, then records the appropriate entries in the company's own Zoho Books organization. No Zoho API integration is required for this initial scope.
5. **Prices and VAT:** Customer prices are VAT-exclusive. Apply discounts before VAT. Apply 7.5% VAT only to supplies classified as standard-rated and taxable. Zero-rated and exempt supplies remain separate categories.
6. **Rounding:** Store money in integer kobo and round half-up to the nearest kobo using one consistent calculation path.
7. **Service payment sequence:** Live booking deposits remain disabled. The staging 20% deposit is synthetic QA only. Materials/parts are separately priced and paid under the accepted quotation before procurement/commitment; workmanship is charged after completion and before vehicle collection. Do not introduce a live 20% booking deposit through this policy.
8. **Parts:** Verify stock, vehicle compatibility and availability before requesting payment. Initial fulfilment is collection-only. Nationwide delivery and interstate shipping remain disabled.
9. **Vehicles:** Vehicle listings support browsing, enquiries and inspection requests only. Paid vehicle reservations and online vehicle checkout remain disabled.
10. **Synthetic records:** Staging test payments, simulated settlements, test invoices and synthetic bookings are never company revenue, bank receipts, receivables, refunds, VAT remittances or official ledger entries.
11. **Production boundary:** Staging policy publication and successful tests do not by themselves authorize live payments, statutory invoice issuance or production release.

The management approval reported above covers the financial policy principles and operating arrangement. It does not create missing company identity, Tax ID, CAC, bank ownership, merchant settlement or NRS fiscalisation evidence. Those remain factual production gates, not prerequisites to implementing the policy safely in staging.

No unprovided numeric terms are invented. Where quotation validity, appointment hold, diagnostic fees, refund response targets, refund amount thresholds, discount ceilings, stock-hold duration, collection deadline, voluntary return period or warranty periods are not already established in an approved current configuration, keep the relevant charge or automation disabled and escalate exceptions to the MD. Do not silently adopt proposed figures from an earlier draft.

## 3. Definitions

- **Operational financial record:** A quotation, invoice, payment attempt, payment confirmation, refund, credit, balance or audit event held by Allied's application.
- **Official company ledger:** The company-owned accounting books/system expressly named and authorized by management, controlled by Accounts. It is not a personal account or an unapproved test organization.
- **Settlement:** Funds actually received into the company's approved bank account after provider processing. A payment status or screenshot alone is not settlement evidence.
- **Tax point / time of supply:** The legally determined time at which a supply is treated as made for VAT purposes under the applicable tax law.
- **QA / synthetic record:** A non-production record created solely for testing. It must be visibly labelled and excluded from actual company financial reporting.
- **Authorized approver:** A person whose identity, role, limits, delegation and effective system permission have all been verified.

## 4. Roles and separation of duties

### Managing Director
The Managing Director approves this policy, its effective date, company banking arrangements, payment providers, commercial terms, material exceptions, refund and discount authority, delegated limits and production financial activation. The MD retains decisions expressly reserved to management.

### Accounts
The authorized Accounts officer verifies company identity and tax records, bank and merchant settlement accounts, invoice and VAT treatment, payment receipts, settlements, refunds, credits, daily reconciliation, financial exports and official-ledger entries. Accounts independently verifies a refund before approval and does not certify information merely because it appears in the application.

### Operations Supervisor
Operations coordinates bookings, customer orders, service administration, complaints and approved operational exceptions. Operations may approve only the financial decisions and limits expressly delegated in writing by the MD.

### Workshop Supervisor
Workshop verifies technical requirements, labour and parts estimates, additional work, completion, quality checks and vehicle readiness. Workshop cannot confirm bank settlement or independently approve its own refund.

### Sales and Customer Service
Sales and Customer Service provide accurate product and service information, assist with quotations and bookings, communicate updates, receive complaints and route refund requests. They cannot independently approve refunds, confirm unverified payments or alter completed financial records.

### Technical / IT
Technical personnel maintain system availability, security, payment integrations, audit trails, exports and approved policy configuration. Technical access is not financial approval authority and does not authorize movement of money, tax certification or commercial policy decisions.

### Separation rule
No individual may independently request, approve, execute and confirm the same refund or financial adjustment. If staffing does not permit adequate separation, escalate to the MD and record the exception; do not bypass the control.

## 5. Accepted payment methods and payment verification

For website checkout, Paystack is the primary provider. Only the company-owned Paystack merchant account may be used for live transactions. The staging environment must use Paystack TEST credentials and test webhooks only. Monnify is deferred and must not be offered as a checkout option in the initial release.

Direct bank transfer, POS and cash may be accepted only through company-controlled channels and a documented receipt/cash-up process. Do not display any bank account or merchant settlement destination until Accounts has verified ownership and the MD has authorized it. Customers must never be asked to pay an employee's personal account.

A payment is confirmed only when the provider's authenticated server-side verification confirms success and the expected amount, currency, order and reference, or Accounts independently confirms receipt in the approved company bank account. A screenshot, customer assertion, browser redirect or client-side status is insufficient.

The server calculates payable amounts. Client-submitted amounts, provider callback parameters and browser state must not override the server's invoice balance. Provider + provider-reference uniqueness, webhook idempotency and duplicate settlement protection remain mandatory.

## 6. Company bank and merchant accounts

Before live payment activation, the MD and Accounts must verify:
- Legal account name and account ownership.
- Bank name and account currency.
- Approved settlement account and any authorized alternative.
- Merchant account legal owner and business verification status.
- Paystack / Monnify merchant identity, live-mode status, settlement destination and authorized administrators, where used.
- Provider fees, settlement timing, chargeback process, refund capabilities and support escalation route.

Sensitive account numbers, API secrets, tax identifiers and bank statements must be exchanged only through the company's approved secure channel. Do not place full credentials or bank details in the shared acceptance register.

Changing a settlement destination requires independent verification and MD authorization, followed by an audited change and a controlled low-value verification.

## 7. Service bookings, quotations and diagnostics

A quotation must identify the customer, vehicle where relevant, requested work, parts, labour, tax classification, tax, total payable, payment sequence, exclusions and any configured validity period. It must be versioned and preserved when revised.

Additional chargeable work discovered during repairs requires a clear written explanation and customer approval before work is performed. Preserve the original quotation and the customer's approval of the revision.

Do not invent quotation validity, appointment-hold duration or diagnostic fees. Use an existing approved configuration where one is already present; otherwise do not impose an expiry charge, diagnostic fee or appointment penalty. A payment already received must be reconciled and the customer offered an appropriate alternative or refund if the appointment cannot be provided.

## 8. Service payment stages and outstanding balances

Live booking deposits are **disabled**. The 20% deposit / 80% balance exercised in staging is a synthetic QA scenario only and is not authority to collect a live booking deposit.

The approved service payment sequence is:

1. The accepted quotation identifies materials/parts and workmanship separately where applicable.
2. Materials/parts are paid under the accepted quotation before procurement or commitment.
3. Workmanship is charged after the work is completed and before the vehicle is collected.
4. Each payment is allocated once to the correct customer, booking, quotation or invoice.
5. The customer statement shows the full supply value, applicable tax, payments received and remaining balance.

The application must not treat an already received payment as unpaid, double-charge VAT on the same supply value, or treat a provider payment success as proof of bank settlement. Any future deposit arrangement requires a separate prospective policy change and tax-point treatment; it is not enabled by this revision.

A vehicle must not be released until the agreed balance is settled or an expressly authorized alternative arrangement is recorded.

## 9. Cancellation, rescheduling and failure to attend

Customers may request cancellation or rescheduling through a recorded channel. Staff record the request time, reason, booking, work performed, parts committed, customer communications and decision.

Do not automatically forfeit a payment or impose an undisclosed, retrospective or unconfigured fee. Refund the unearned amount, subject only to reasonable, documented, disclosed and legally recoverable costs that were accepted by the customer. If Allied cannot provide the agreed service, offer an alternative appointment or refund the applicable unearned payment.

A cancellation or rescheduling transaction must be successfully recorded before an appointment slot is released. A rescheduling or no-show charge must not be applied unless a specific customer-facing term is already approved, disclosed and configured. Customer statutory rights prevail over inconsistent company terms.

## 10. Spare-parts purchasing, fulfilment and returns

Spare-parts orders are collection-only at initial launch. Confirm stock availability, vehicle compatibility, specification, final price, tax classification, collection location and applicable terms before requesting payment. Payment must not be requested before final compatibility and availability checks.

Do not introduce delivery, interstate shipping or nationwide fulfilment in this release. Do not invent stock-hold, collection-deadline or voluntary-return periods. Any special-order terms, warranty and cancellation conditions must be disclosed before payment. Statutory remedies for faulty, unsafe, misdescribed, incorrect or undelivered goods remain unaffected.

A product supplied incorrectly despite accurate customer vehicle information must be replaced or refunded without an unfair additional charge. A customer must approve any substitute or price difference.

## 11. Refunds and financial adjustments

Refunds may arise from cancelled bookings, overpayments, duplicate payments, unavailable or incorrect products, failed transactions where funds were received, approved returns, incomplete services and other authorized adjustments.

Every refund must follow the existing separated workflow and capabilities: requester, independent verifier, approver, processor/transfer operator and independent confirmer. No individual may request, approve, execute and confirm the same refund. Use the original payment method wherever supported; a refund to an unrelated third-party account requires exceptional MD authorization and verified ownership.

The application must prevent refunds above the legitimately refundable amount, prevent duplicate execution using idempotency and provider references, preserve original invoices and transaction history, and record every actor, reason, evidence, provider reference and timestamp. Use credit notes or refund notes where required; never erase history.

No numeric refund threshold or service-level deadline is introduced by this revision. Until an explicit delegated amount matrix is configured, route refunds through the existing authorized approval capability and escalate unusual, disputed, suspicious or high-risk cases to the MD after Accounts review. A refund is not complete merely because it is approved or initiated; provider/bank outcome must be observed and recorded.

Synthetic QA bookings, invoices, test deposits and simulated settlements are excluded from the company ledger and customer-facing refund queues. In particular, cancelled staging booking `#0293D3B0` and its simulated ₦8,600 settlement remain synthetic evidence only: preserve records and audit history; create no real receipt, revenue, receivable, tax remittance, refund or credit note from that test.

## 12. Pricing, discounts and payment-processing charges

Customer-facing prices are VAT-exclusive. The customer must see the taxable base, approved discount, VAT rate, VAT amount and final gross amount before confirming a purchase. Apply a permitted discount before calculating VAT. Do not add VAT to an already VAT-inclusive price.

Discounts may be applied only through an existing authorized promotion or staff capability. Every discount records the reason, approver, campaign where applicable and tax calculation. Do not invent or expand percentage delegation ceilings; if a requested discount exceeds the currently configured authority, route it to the MD. Discount stacking is disabled unless an approved campaign expressly permits it.

Normal payment-provider fees are borne by the company and recorded as a processing expense unless a separately approved, lawful and clearly disclosed customer charge is configured. Do not add an undisclosed customer surcharge.

All amounts are stored and calculated in integer kobo. Use consistent half-up rounding to the nearest kobo.

## 13. VAT, tax classification and statutory invoices

### 13.1 VAT rate and supply classification

The Nigeria Tax Act 2025 sets VAT at **7.5% on taxable supplies**, subject to statutory exemptions and zero-rating. The relevant standard-rate provision is section 147 of the National Assembly edited text of the Nigeria Tax Act 2025 (edited 1 January 2026). The policy applies 7.5% to every Allied AutoTech product or service that is properly classified as standard-rated and taxable.

Every sellable product and service line must carry a versioned Accounts-reviewed tax category:
- **STANDARD_7_5** - taxable at 7.5%.
- **ZERO_RATED_0** - taxable but chargeable at 0% where the statutory conditions apply.
- **EXEMPT** - exempt from VAT under the Act.
- **UNCLASSIFIED** - not available for sale or invoicing until reviewed.

Do not use a blanket category for every catalogue item. The application must calculate tax at line level and preserve the category/rate used at the time of the transaction. The Act contains exempt supplies and a distinct list of zero-rated taxable supplies. Do not infer that a vehicle, electric vehicle, spare part or service is exempt or zero-rated merely because of its description; Accounts must map each relevant SKU and service category to the actual statutory schedule and current NRS guidance.

### 13.2 Price presentation and VAT calculation

Management has approved VAT-exclusive customer prices. The customer must see the taxable base, discount, VAT rate, VAT amount and final payable amount clearly before confirming.

For a taxable line with a tax-exclusive base:
- VAT = taxable base x 7.5%.
- Gross = taxable base + VAT.

VAT-inclusive prices are not the approved customer-price basis for new transactions. If a historical or imported VAT-inclusive amount must be reconciled, Accounts must identify that basis and extract the VAT component using the applicable statutory calculation; do not use the inclusive-price formula for new Allied prices.

Example: NGN 10,000 net + NGN 750 VAT = NGN 10,750 gross. A 7.5% rate must not be added again to an already VAT-inclusive price.

Apply an approved discount to the taxable base where the applicable tax rules permit. The final invoice must show the taxable base, discount, rate, VAT amount and gross amount. Keep exempt and zero-rated lines distinct.

### 13.3 Time of supply, deposits and credits

Accounts and the tax adviser must approve the tax-point rules for each supply type under section 146 of the Nigeria Tax Act 2025. The general rule considers the earliest applicable invoice or receipt, delivery or making goods available, or payment due or received, whichever occurs first, subject to the statutory rules for periodic, progressive and instalment supplies.

Do not infer the statutory date of supply from a database creation timestamp or payment timestamp alone. Do not assume a deposit is always outside the VAT calculation or always a separate taxable supply. Configure and test the correct tax point and deposit treatment for service repairs, parts and special orders before live issuance.

The invoice must show deposits and later payments as payment allocations / credits separately from the supply value and VAT calculation. Do not tax the same value twice.

### 13.4 VAT invoice requirements

For each taxable supply, the statutory invoice process must support the fields required by section 152:
- A dedicated sequential invoice number.
- Supplier Tax ID.
- Supplier name and address.
- Supplier incorporation / business registration number, where applicable.
- Date of supply.
- Purchaser / client name.
- Gross transaction amount.
- VAT charged and VAT rate.

Under section 152, the VAT invoice is issued on supply whether or not payment has been made at that time. The system must not delay a required VAT invoice solely because the customer has not paid in full.

Internal UUIDs and order IDs are not a substitute for a sequential statutory invoice number. The fiscal number allocator must be atomic under concurrency, monotonic within its approved series, non-reusable, auditable and resilient to retries. If a number is voided, preserve the number and record the reason; never recycle it. Do not retrofit historical invoice identifiers or rewrite already issued customer references.

Each issued invoice must preserve an immutable snapshot of supplier identity, customer, supply date, line descriptions, quantity, taxable base, tax category, rate, tax amount, gross amount, discount, deposit credits and payment status. Historical invoices must remain reproducible.

### 13.5 NRS fiscalisation / electronic invoicing

Section 157 of the Nigeria Tax Act 2025 addresses fiscalisation of supplies. The NRS Merchant Buyer Solution (MBS) publishes onboarding, invoice schema, implementation timeline and exemption guidance.

Before production statutory issuance, Accounts must determine the company's current annual turnover band, NRS taxpayer segment, whether an NRS notice applies, any exemption and the required portal / API fiscalisation path. Keep dated evidence of the applicable NRS notice and onboarding decision. Do not assume the company is exempt or that a general rollout date overrides a later notice. If MBS integration is required, it is a separate tax-compliance integration and must pass NRS sandbox, validation and production onboarding before use.

### 13.6 Tax administration

Accounts owns tax classification, return preparation, remittance monitoring and supporting records. The system must provide a tax summary by period, tax category, taxable base, output VAT, credit notes and refunds. Input VAT claims and output VAT remittance are company accounting decisions and must be supported by valid source records and applicable law.

## 14. Official company ledger and daily reconciliation

The company's own **Zoho Books organization** is the official accounting ledger. The project coordinator's personal Zoho test organization is excluded and must not be connected, used for company postings or treated as company books. Monnify is deferred; Paystack is the initial website payment provider.

Allied PostgreSQL is the operational transaction subledger. It records quotations, invoices, payment attempts, verified payments, provider references, webhooks, refunds, credits, balances and audit events. Zoho Books remains the company's accounting system. No automatic external accounting synchronization is required for the initial launch.

Accounts performs a controlled daily manual reconciliation:

1. Export the Allied transaction register for the business day.
2. Obtain Paystack transaction/settlement reports and the corresponding company bank statement or bank credits.
3. Match by original invoice/order, provider, provider reference, amount, currency and settlement date.
4. Match POS and cash receipts to numbered receipts and cash-up evidence where those channels are enabled.
5. Match refunds to the original payment, approval, provider refund reference and final provider/bank outcome.
6. Record gross collections, VAT, discounts, provider fees, net settlement, refunds, credits and outstanding balances separately in the company Zoho Books organization.
7. Investigate unmatched, duplicate, reversed, pending and partially settled items. Do not silently write off discrepancies.
8. Record the preparer, independent reviewer, reconciliation date, exceptions and resolution evidence.

Example: if Allied records ₦500,000 gross and Paystack settles ₦492,500 after ₦7,500 fees, Accounts records ₦500,000 gross collection, ₦7,500 processing expense and ₦492,500 net settlement. The provider fee is not an unpaid customer balance.

Accounts provides a weekly exception summary and monthly management close report. Full company bank details, Zoho credentials, API keys and Tax IDs remain in the company's restricted systems, not the shared acceptance register.

## 15. Downloadable Accounts reports

The authorized Accounts role must be able to export, at minimum:
- Invoice register and invoice detail.
- Receipts and payment allocations.
- Payment attempts, failed / pending / successful states and provider references.
- Provider settlement and fee reconciliation.
- Refund register with approval and execution history.
- Credit notes, adjustments and voided documents.
- Tax summary by period and tax category.
- Customer outstanding balances and ageing.
- Orders, collections and unfulfilled paid orders.
- Discounts and price adjustments.
- Daily reconciliation and exception report.
- Audit log for relevant financial actions.

Exports must support date range, status, payment provider, customer / order and tax filters where appropriate. CSV must preserve exact references, currency, dates and decimal precision. PDF reports must be readable and identify generation time, filters, page numbers and generating user. Access to exports is role-restricted and audited. Totals must reconcile to the source records and a representative sample must be independently checked before acceptance.

## 16. Payment failures, duplicate transactions and suspected fraud

If a customer reports a debit but the application does not confirm payment, investigate the original reference with the provider and bank before requesting another payment.

The system must enforce provider + provider-reference uniqueness, idempotent webhook processing, server-owned amount verification and auditable state transitions. A repeated callback must not create a second payment, invoice settlement or refund.

Suspected fraud, manipulated payment evidence, suspicious refunds, unauthorized settlement changes and account compromise are escalated promptly to the MD and Accounts. Restrict sensitive payment evidence to authorized personnel.

## 17. Vehicle sales and vehicle release

Vehicle listings initially support public browsing, enquiries and inspection requests. Paid vehicle reservations, online vehicle checkout and direct online vehicle settlement remain disabled.

Vehicle descriptions must accurately disclose make, model, year, mileage, condition, known defects, ownership documentation, price and sale conditions. Vehicle payment must use an approved company financial channel and be independently confirmed before release and transfer documentation.

Workshop vehicles may be released only after approved work and quality checks, customer notification, settlement of the agreed balance or an authorized alternative, and confirmation of the authorized recipient. Storage charges and vehicle retention terms require separate management approval and legal review before being applied.

## 18. Complaints, records and customer communications

Customers must have a clear way to report payment, service, product, refund, warranty, vehicle and staff-conduct concerns. Record the complaint, evidence, owner, investigation, decision and customer communications.

No new numeric complaint-response target is adopted by this revision. Acknowledge and track complaints promptly under the existing support workflow, assign an accountable owner, provide a realistic update and preserve the investigation and resolution record. Do not promise a numeric response deadline that is not already approved and configured.

Never disclose internal financial records, another customer's information, private vehicle documents or payment evidence to an unauthorized person. Retain records under the company's approved retention schedule and applicable legal requirements. Corrections must preserve the original record and audit trail.

## 19. Policy changes and exceptions

Only the MD or a properly delegated authority may approve changes to this policy. Every change must identify the prior rule, new rule, reason, approver, approval evidence, effective date and affected system configuration.

Changes normally apply prospectively. Existing customer agreements and completed transactions retain their applicable original terms unless a lawful, properly authorized adjustment is required.

## 20. Financial and commercial activation matrix

| Activity | Staging / initial operating decision | Production boundary |
|---|---|---|
| Public browsing of services and products | Permit | Content and operational controls still apply |
| Vehicle listings and enquiries | Permit | Enquiries and inspections only; no paid reservation or vehicle checkout |
| Service requests and quotations | Permit in staging; use the approved service payment sequence | Live activation only after legal, tax, payment and operational gates |
| Live booking deposits | Disabled | Disabled unless a separate future policy is approved and implemented |
| Materials / parts payment | Separate from workmanship; request only after compatibility and availability checks | Company Paystack merchant and verified settlement account required |
| Workmanship payment | After completion and before vehicle collection | Verified payment and release controls required |
| Parts fulfilment | Collection-only | Nationwide delivery and interstate shipping remain disabled |
| Refund processing | Existing separated capability workflow; synthetic tests only | Verified merchant, role separation, provider refund result and audit required |
| Payment provider | Paystack TEST for staging | Paystack company-owned LIVE merchant only after verification and explicit activation |
| Monnify | Deferred and not offered | Separate future activation decision |
| Official accounting | Company-owned Zoho Books; manual handoff design | Accounts reconciles actual transactions daily; personal Zoho excluded |
| External accounting synchronization | Deferred; not required | Separate company-owned integration project only if later authorized |
| Statutory VAT invoice issuance | Staging documents must be visibly non-statutory until identity/tax fields are verified | Block until supplier legal identity, Tax ID, applicable registration details, date-of-supply, tax classification and NRS fiscalisation obligations are verified and implemented |
| NRS fiscalisation / e-invoicing | Determine applicability; do not invent an exemption | Follow current NRS notice and taxpayer category; complete required onboarding/integration |

## 21. Remaining factual production verification

The following are not prerequisites to implementing the approved operating policy in staging, but remain mandatory before statutory invoice issuance or live financial activation:

- Exact registered legal entity name and registered/invoice address.
- CAC registration number and current company status evidence.
- NRS Tax ID and VAT/tax registration status.
- Approved company bank account and Paystack merchant ownership/settlement destination.
- Current NRS Merchant Buyer Solution (MBS) taxpayer category, applicable rollout notice and required fiscalisation path.
- Accounts-reviewed tax category for each sellable SKU and service line, including standard-rated, zero-rated, exempt and unclassified items.
- Production customer-facing terms and any numeric quotation, appointment, diagnostic, refund, discount, warranty or collection settings not already configured and approved.

Do not enter placeholders, infer a legal identity, invent a Tax ID, assume a bank account, or claim NRS exemption. Keep statutory issuance and live payment activation blocked until the relevant factual checks pass.

## 22. Management approval basis and publication record

**Management approval basis:** The project coordinator reports that the Managing Director, **Chinwi Osaro**, and Accounts officer, **Chider Mbachu**, verbally approved the financial policy principles and operating arrangement in this revision and instructed the team to proceed. No wet signatures or separate written approval references were requested. This statement records the approval as communicated to the project coordinator; it is not a claim that either officer personally authored or signed this document.

**Approved operating scope recorded here:** company-owned Zoho Books as official ledger; Allied PostgreSQL as operational subledger; manual daily reconciliation; Paystack as primary website provider; Monnify deferred; VAT-exclusive prices; 7.5% on applicable standard-rated taxable supplies; discounts before VAT; half-up nearest-kobo rounding; line-level tax categories; live booking deposits disabled; materials paid separately before procurement/commitment; workmanship after completion and before vehicle collection; parts compatibility/availability before payment; collection-only fulfilment; controlled refunds with separation of duties; synthetic QA records excluded from company accounts.

**Accounts factual-verification boundary:** Management approval does not itself prove the registered company name, CAC details, Tax ID, VAT registration, bank ownership, merchant settlement destination, product-by-product tax classification or NRS fiscalisation category. Those facts remain production gates.

**Application publication:** The policy may be published to staging only through the existing authenticated `FINANCE_POLICY_APPROVE` capability and MFA-protected application workflow. The application must record the actual publisher's user ID, timestamp, policy version and approval-basis text. Do not impersonate the MD or Accounts, do not set their user IDs as the publisher unless they actually authenticate and perform the action, and do not claim a digitally signed approval. Read back the published version and its audit event.

**Production authorization:** This policy does not authorize live Paystack credentials, statutory invoice issuance, NRS fiscalisation bypass, production database changes or a production deployment. Those require the separate production go/no-go after factual and technical gates pass.

## Legal and implementation references

The section numbers below follow the National Assembly's edited Nigeria Tax Act 2025 text dated 1 January 2026. Earlier copies and secondary summaries may carry different numbering; use the edited National Assembly text for this policy baseline.

- Nigeria Tax Act 2025: section 146 (time of supply), section 147 (VAT rate), section 152 (VAT invoice and sequential numbering), section 157 (fiscalisation), section 185 (exempt supplies) and section 186 (taxable supplies chargeable at zero per cent).
- NRS Merchant Buyer Solution (MBS): official onboarding, invoice schema, rollout timeline and exemption guidance. Accounts must use the current notice applicable to Allied AutoTech.
- This policy is an internal operating control document and is not legal or tax advice. Obtain professional advice for uncertain classifications, supply timing, exemptions, fiscalisation and statutory filing obligations.


---

**Document control:** v1.2.2 supersedes v1.2.1 for staging implementation. Any later correction must preserve this revision and its approval-basis history. **Current state: management approval reported; staging publication and technical implementation pending; production HOLD.**