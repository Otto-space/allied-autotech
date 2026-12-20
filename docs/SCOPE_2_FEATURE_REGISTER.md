# Allied AutoTech — Scope 2 feature register

Assessment: 8 December 2026. Candidate `d9b9eb5b48a7c9dc333d1c93d97e51a34aec0761`, PR #163, not merged. Draft release-control record; not authorization to enable features. Governing document: `docs/PRODUCT_SCOPE_AND_RELEASE_STRATEGY.md`.

Integrated source, business approval, hosted enablement and acceptance are separate. Current live configuration has not been independently retrieved. Historical production evidence records `browse_enquiries`; do not assume it remains current. No provider or database changes performed.

## Release register

19 December purchasing decision: new parts purchases and purchasing quotations
are account-only. Guest API routes and legacy purchase pages are retired; public
browsing and enquiries remain. Historical guest records and internal financial
closure are retained. Independent live-payment and policy gates remain unchanged.
Current uncommitted candidate evidence is recorded in the site completion tracker;
the historical assessment SHA above is not exact-candidate CI evidence.

| Capability | Scope / disposition | Intended availability | Evidence / control | Remaining gate |
|---|---|---|---|---|
| Public site, service/parts/vehicle catalogues | 1 KEEP + IMPROVE | Public | Public launch middleware; historical catalogue release | Exact-candidate responsive and public smoke |
| Accounts, garage, enquiries and complaints | 1 KEEP | Customer and authorized staff | `PUBLIC_LAUNCH_MODE`, identity/support routes; historical accounts/enquiries acceptance | Verify hosted mode and role journeys |
| Booking and inspection requests | 1–2 KEEP | Staff-confirmed; no guaranteed slot on request | `BOOKING_REQUESTS_ENABLED`, full mode; service operations routes | Confirm current calendar and approval, staging request-to-confirm |
| Quotations, cancellation and reschedule | 2 KEEP + SIMPLIFY | Authorized customer/staff | Service operations and booking actions; policy review | Exact accepted quotation/version, cancellation and capacity checks |
| Booking deposit 20% | 2 KEEP, activation held | Staging test only currently; eventual approved production release | `BOOKING_DEPOSIT_TEST_ENABLED`, staging/full/test Paystack/no reconciliation required | Production-specific guarded design, written finance approval, hosted charge and invoice credit, refund and concurrency acceptance |
| Invoice visibility / Zoho balance | 2 CONSOLIDATE | Customer-owned invoices, authorized staff; workshop balance in Zoho | Staging tracker records synthetic invoice-link acceptance; hosted booking-to-invoice pending | Confirm real handoff and prevent duplicate accounting; no claim of automated Zoho sync |
| Parts purchasing and collection | 2 KEEP, activation held | Compatibility and availability before payment; collection only | `PRODUCT_PURCHASES_ENABLED`, full mode, payment and policy gates; owner policy record | Financial policy approval and actual provider acceptance |
| Vehicle marketplace | 1 KEEP | Listings, enquiries, inspections | Vehicle routes and booking/inspection controls | Verify paid reservation and vehicle transaction writes remain closed even if parts checkout enabled |
| Midnight dashboards | 2 IMPROVE | Customer/staff/Admin/Super Admin authorized workspaces | Signed source, 60/80/288 geometry, 1024 breakpoint; Admin terminology | Exact CI and authenticated staging review |
| Essential workforce, notifications, care | 2 KEEP + SIMPLIFY | Assigned responsibilities and existing approved channels | Workforce routes, role/access registry, support routes | Actual account mappings, access and notification delivery verification |
| Financial records, refunds, disputes | 2 KEEP safeguards | Authorized operational review; no unauthorized transfers | Payment and policy routes; separate approval requirements | Confirm identities, approval separation and real provider operations before activation |
| Operational reporting | 2 KEEP | Existing permitted summaries | Overview routes | Verify truthful metrics and access |
| Advanced resources / procurement | 3 DEFER expansion | Preserve current essential authorized resource review | Owner-only workshop policies; do not remove safety checks | Distinguish essential resource settings from optional optimization; no blanket disable |
| WhatsApp vehicle intake | 3 DEFER | No new intake until approval | `WHATSAPP_VEHICLE_INTAKE_ENABLED` defaults false; webhook/photo gate; list/detail admin routes | Verify disabled-state list/detail handling, retention and no provider calls |
| Google Drive import | 3 DEFER | No picker activation | `GOOGLE_DRIVE_PICKER_ENABLED` and validated config | Verify hosted configuration and direct route/alternate import paths; preserve manual vehicle authoring |
| Allie AI, live chat, learning | 3 DEFER expansion | Preserve already approved existing care only | `HELP_LEARN_ENABLED`, `HELP_LEARN_GUIDES_ENABLED`, `HELP_LEARN_PRACTICE_ENABLED`, `HELP_LEARN_AI_ENABLED`, `SUPPORT_LIVE_CHAT_ENABLED` | Inventory actual live status and backend gates; do not disable approved existing features blindly |
| Vehicle paid reservations/transactions, handover, delivery | 4 DEFER | Enquiries and collection only | Shared purchasing middleware includes vehicle transactions; additional domain controls need inspection | Prove separate server-side denial before enabling parts purchases; retain existing records |
| Mobile application and enterprise expansion | 4 DEFER | Separate future release | Preserve source/history | No initial release dependency |
| Security, audit, migrations and recovery | Cross-scope KEEP | Mandatory | AGENTS.md and existing database/release procedures | Actual target ledger, backup/restore, role and deployment verification |

## Priority gates

1. Exact-head required CI; no merge solely because CI passes.
2. Read-only hosted capability/configuration inventory and current deployment identity. Never expose secrets.
3. Review direct API boundaries for vehicle transactions, WhatsApp intake, learning/support and Drive; reuse existing controls.
4. Reconcile only missing Scope 2 source, preserve deferred work. Keep financial approvals separate from technical integration.
5. Choose controlled initial production availability: preserve verified existing capabilities; enable no additional payment features until their specific release gates pass. Do not claim full Scope 2 acceptance if features are held.
6. Verify live database migration history, compatible forward migrations, off-device backup and restore evidence, rollback and auto-deploy behavior.
7. Exact candidate staging acceptance, guarded production publication, live smoke and then branch cleanup.

## Source evidence

At exact candidate above: `docs/PRODUCT_SCOPE_AND_RELEASE_STRATEGY.md`, `docs/STAGING_BOOKING_DEPOSIT_RELEASE_GATES.md`, `backend/docs/public-launch-policy-decisions.md`, `backend/docs/site-completion-tracker.md`, `backend/src/config/env.ts`, `backend/src/common/middleware/public-launch.ts`, `backend/src/modules/vehicles/vehicle-intake-review.ts`, `backend/src/modules/vehicles/vehicles.routes.ts`, `backend/src/modules/learning/allie.routes.ts`, `backend/src/modules/support/support-live.routes.ts`, `frontend/lib/public-capabilities.ts`, `frontend/lib/google-drive-picker-config.ts`.

Historical policy records contain differing dates and decisions; do not infer current published policy from older entries. Reconcile against later approvals and controlled published snapshots. No live financial settings, provider credentials, database records or branches changed in this assessment.


## Consolidated correction — 8 December 2026

- Workforce booking refresh preserves verified records and drafts during temporary failures while blocking actions.
- Customer profile refresh button has a 45px mobile minimum height; the existing strict 44px regression assertion is unchanged.
- Production vehicle reservations and new online vehicle payments require independent VEHICLE_TRANSACTIONS_ENABLED activation, default false.
- Local and staging acceptance workflows remain available under existing purchasing controls.
- Historical financial records and settlement processing are retained.
- Zoho settlement compatibility with workshop materials and vehicle release clearance remains an activation blocker.
- Initial platform publication must not activate new financial capabilities.
- Formatting and whitespace checks passed locally. Backend unit validation is deferred to CI because local dependencies are unavailable.
- Production configuration, migration ledger and hosted acceptance remain unverified.
