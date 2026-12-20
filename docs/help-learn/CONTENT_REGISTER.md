### 14 November: actual buyer cancellation recovery

Refund-work v12, financial-aftercare v6 and administrator order-sourcing v11 explain
the existing full remaining pre-confirmation recovery, original account/verified-
guest cancellation evidence and separate financial duties. No staff cancellation
is presented as buyer consent; broader terms remain unapproved. Existing targets,
eligibility and feature flags stay. See the
[recovery checkpoint](SUPPLY_CANCELLATION_RECOVERY_20261114.md).

### 14 November: current provider-observed cancelled-payment review

Customer parts-collection v7, staff-parts-collection v6, administrator order-sourcing
v10 and restricted refund-work v11 explain failed/abandoned status versus actual
current provider evidence, pending/reversal holds and later conflicting money.
Existing gates, targets and feature flags remain. See the
[implementation checkpoint](PROVIDER_NEGATIVE_OBSERVATION_20261114.md).

### 13 November: cancelled original reconciliation (prepared source)

Customer parts-collection v6, staff-parts-collection v5, administrator order-sourcing
v9 and restricted refund-work v10 distinguish no captured payment recorded from
actual full return of every capture, preserve unknown bank evidence and separate
replacement acceptance. Eligibility, semantic targets and feature flags remain.
See [reconciliation checkpoint](CANCELLED_SUPPLY_RECONCILIATION_20261113.md).

### 13 November: distinct no-goods financial closure (source)

Customer parts-collection v5, staff-parts-collection v4, admin order-sourcing v8
and restricted refund-work v9 explain actual financial closure separately from
physical handover and stock returns. Original amounts and independent financial
duties remain; guide targets, eligibility and publication flags are unchanged.
See [closure checkpoint](NO_GOODS_FINANCIAL_CLOSURE_20261113.md) for actual evidence,
unchanged permissions and remaining reconciliation/acceptance gates.

### 13 November: remaining-goods learning checkpoint (source)

Customer parts-collection v4, staff-parts-collection v3, administrator
order-sourcing v7 and restricted
refund-work v8 now explain current resolved refund coverage, exact remaining goods,
private partial collection and preservation of original money/physical history.
Audience checks, guide targets and publication flags remain unchanged. See
[remaining-goods checkpoint](RESOLVED_SUPPLY_FULFILMENT_20261113.md) for evidence,
acceptance boundaries and the distinct unfinished financial-closure paths.

### 13 November: integrated supply resolution review verified; D17 remains active

Runtime source 3746fe79290c22f8c11e6788cc07a2e2cdd3f106 preserves master 6e910f9b,
including Parts, People, reminders, mobile scrollbar and saved-item focus fixes.
Final held deployment dpl_8CevpHYqk1LwqQN52dTMWWXEuNER is READY; no custom public
alias was promoted. Both apex/www still resolve to dpl_EdMgppUipQ81msnEmHCef4jZxx6m
(the www alias redirects to apex). Desktop owner's hero edit remains untouched.

Backend runtime is unchanged from integrated 173cce6d: all 134 native cases/11 files,
120-migration empty replay/schema diff/db:check and restricted-runtime checks pass.
Its owned tmpfs database was removed. Correcting the synthetic anomaly resolver
identity fixed the earlier fixture failure; the other case passes with unchanged
30-second limits. All 17 frontend units, 35 backend/learning units, source and focused
test types, scoped lint/formatting, OpenAPI 471 paths/mounted 554 operations plus 4
infrastructure routes and secret guard 4019 files pass. Canonical types regenerated.

Rendered source 173cce6d passed 10/10 Chromium fixture cases: account/guest 320/1440,
admin concern 320/1440, refund 390 and resolution 320/768/1440. Visual review removed
the redundant old refund-request prompt for an already reconciled case. Final
source 3746fe79 then passed 3/3 affected resolution journeys at 320/768/1440 with the
new absence assertion, saved refresh, exact amounts/quantities, scoped Axe and no
page overflow. Screenshots were visually inspected. The initial new-browser run
failed because PowerShell input encoded the naira test literal as a question mark;
the test now uses its exact Unicode escape, preserving the currency assertion.
Browser plugin unavailable; existing Playwright was used. These are intercepted
synthetic APIs and emulated sizes, not actual role/provider/bank/device acceptance.

Receipts under TEMP/aat-d03-service-payments-20261109/:

- native-supply-resolution-final.log (134/134;120 migrations; owned cleanup)
- resolution-held-browser-final.log (10/10 on173cce6d)
- resolution-final-held-browser.log (3/3 on3746fe79)
- resolution-final-held-results/.../supply-resolution-320.png and1440.png
  Temporary held-access cookie files were removed after the runs. No real money,
  application database, role/grant, policy activation or public-domain change.

Remaining implementation: connect current verified resolution to net original
financial coverage and exact remaining pickup/fulfilment/closure; handle actual
zero-capture/cancelled and technical-reversal reconciliation distinctly. Generic
cancelLocked restocks CONSUMED reservations for confirmed cancellations, so it
must not be reused blindly for refunded supply goods. Future SQL must preserve
legacy physical rows while admitting only proved unfulfilled refunded gaps.
A cancelled replacement must not erase its historical accepted original refund;
unknown/late money and technical cases remain review. No fee, fake handover,
automatic stock return, forced credit or general returns/warranty is approved.

The D01-D17 status snapshot is in owner-decision-checklist.md. Before publication,
finish that independent D17 work and obtain actual invoice/operating/account facts,
provider/role acceptance, exact-master GitHub checks and guarded backup/restore/
migration/release evidence. Booking readiness is separate from purchasing readiness.
The full goal stays active; this verified resolution batch is not launch completion.

### 13 November: actual supply settlement and disposition review (source)

Order-sourcing v6 remains administrator-only; refund-work v7 retains explicit
refund-duty eligibility. The new order resolution action independently requires
current administrator MFA and CSRF. Learning never grants that authority.
Review requires the exact original affected refund, successful independent checking
or verified provider evidence and its canonical debit. The immutable event derives
unfulfilled/previously handed-over ranges from actual history. Unused pickup codes
are revoked; active pickup review must be reconciled first. It returns no stock,
does not invent physical collection and does not itself clear payment/collection.
Current financial and physical proof must be rechecked before later clearance.
Actual wrong/used/installed technical assessments remain distinct; no general
returns/warranty terms, fees, credit or policy publication are introduced.
UI, types, native and rendered verification for this batch are tracked in the
site completion tracker; publication flags remain unchanged.

### 10 November: alternative acceptance verified in the integrated held build

Current runtime source04f23adf preserves masterb1222a11 confirmation/recovery focus
repairs, earlier service-card sizing and vehicle fields. Backend117-migration empty
replay, empty schema diff, db:check and restricted runtime pass. All112 native cases
across9 files pass: actual account/guest alternative acceptance and explicit-version
rejection, current-session SQL proof, exact original refund caps, late-capture
retention, cancellation/revised offers, ordinary guest quotes, pickup and vehicle
regressions. Owned tmpfs target was removed; only shared BuildKit remains.
Receipt: TEMP/aat-d03-service-payments-20261109/native-supply-alternative-integrated.log.

Held deployment dpl_7yKx1ZUtfZnq4ctZ6v3JFrnTefP7 passes25/25 Chromium fixture cases
across320/360/768/1280/1366/1440: original supply controls, actual alternative reviews,
administrator quotation authoring, guest ordinary/alternative decisions, interrupted
acceptance recovery, access removal, expiry, read errors and capability transitions.
Screenshots were visually inspected; scoped Axe/overflow checks pass where tested.
The first held run exposed a fixture assumption about enabled initial capabilities;
it was stopped after confirming that the real restricted server state was preserved.
Fixtures now explicitly fetch/assert their mocked enabled capability after hydration,
retaining every interaction/assertion. No real release flag was changed.

Frontend units13/13, learning units48/48, backend/frontend and focused test types,
scoped lint, secret guard4000 files, canonical OpenAPI470 paths and mounted coverage
553 operations plus4 infrastructure routes pass. Public domain aliases, application
DB, financial policy and restricted capability publication remain unchanged. These
are isolated/fixture results, not provider, actual role or physical-device acceptance.

Next required D17 work: bind verified refund settlement to immutable resolved unit
ranges, reconcile original financial coverage and remaining physical obligations,
then support truthful partial pickup/closure without inventing handover, restocking,
credit or new charges. New alternative payment remains held until that resolution.
Exact-master CI, fresh populated restore and guarded release safeguards remain
required before production. Broader returns/warranty is still expressly deferred.

### 10 November: actual alternative quotation and acceptance binding

D17 reuses the actual Care Parts quotation and existing account/private-guest
acceptance. Issuance binds the current alternative request. The immutable offer
retains separate-original-refund-before-new-payment terms, labelled engineering
under the D17 delegation. Acceptance explicitly acknowledges that version, creates
one actual unpaid same-buyer order, and retains current customer/guest session proof
without storing a token. SQL preserves offer terms and acceptance proof. Stale,
technical, foreign and unacknowledged offers cannot be accepted. Cancellation of an
unpaid replacement permits a fresh customer choice/revised alternative; committed
refunds still require reconciliation. This is not forced credit or a money transfer.

An original affected-portion refund after alternative acceptance uses the existing
independent approval/provider/cap safeguards. New alternative payment and collection
stay held pending the original verified financial/resolved-unit workflow. Actual
late successful capture evidence remains recordable; it does not mark an order paid.
Broader returns/warranty and real owner/accountant/provider prerequisites remain.
Forward116/117 replay/schema diff/db:check and35 native cases passed on an isolated
restricted target, then owned tmpfs cleanup. Final integrated rerun and rendered
acceptance are pending. First116 run had34 passes/one missing synthetic policy
sourceQuestion; the fixture was corrected, no guard removed. UI units13/13 and
learning48/48 pass. Restricted sourcing v5/refund-work v6 and public parts guidance
v15 reflect the same sequence; publication flags and production data are unchanged.
D17 is incomplete until verified settlement and truthful resolved-unit fulfilment
are connected. Do not promote this held source as a complete production workflow.

### 10 November: integrated supply interface rendered acceptance

Source2abf201f preserves master7af6c51c, including service-card sizing and vehicle
engine/features work. Only evidence-history conflicts needed manual reconciliation;
both histories were retained. Held deployment dpl_4N2QUtE4ogEuKhYhGogVZFYgM5sY
passes7/7 synthetic rendered cases: account/guest request review, cancellation,
recovery/refresh at320/1440, administrator actual-unit intake at320/1440 and the
390px verified-capture refund request/link/focus. Six scoped Axe and overflow checks
pass; screenshots were inspected. Browser plugin unavailable; existing Playwright
was used. This proves fixture UI, not actual roles/provider settlement or devices.
The first build passed4/7: guest console assertions misclassified the intentional
account-session401, now checked by exact endpoint/status separately; a real refund
focus race with dialog restoration/refresh was reproduced and repaired. All other
console errors remain failures. Final types/scoped lint/11 interface units and48
collection/learning/vehicle units pass; secret guard3995 files passes. Prisma client
was regenerated using isolated test environment defaults. Public domains, production
DB and capability flags remain unchanged. D17 alternative acceptance and verified
settlement/resolved-unit fulfilment remain unfinished, with its source held.

### 10 November: customer and administrator supply interface checkpoint

Owned account and private-guest order details now show actual supply concerns only
when the backend advertises capability version1. Customer requests require explicit
review; interrupted saves reconcile their original request rather than duplicate it.
Session/access changes discard private state. Staff cannot enter customer choices.
Administrator intake selects actual unit ranges and separates public/private notes.
Refund requests select an actual verified capture, bind the current customer choice
and exact saved affected amount, then link to the existing independent refund queue.
Requested/approved is never presented as money returned. No payment gate is enabled.

Actual verification:11 focused frontend tests and focused test TypeScript pass;
19 native API cases passed with114-migration replay/db:check/restricted runtime and
owned tmpfs cleanup. Restricted order-sourcing v4 and refund-work v5 guidance plus
collection calendar/eligibility checks pass46 tests. Seven rendered fixture cases
are prepared but not yet run. Visual/browser acceptance remains outstanding.
D17 alternative acceptance and settled-unit fulfilment remain incomplete and held.
The separate schema110 candidate608d3c0d passed frontend42728871961 (984/984 full
browser matrix,1549 units;12 pre-existing skips), backend42728871883 and secret 42728871576. These are candidate checks, not exact-master production approval.
No production database, alias, feature flag or private owner hero edit changed.

### 10 November: financial linkage verified; complete resolution remains held

Refund-work guidance is now restricted v4. Actual current customer refund choices
bind the existing independently approved refund workflow to exact saved affected
gross, discount and tax; no fee or live financial-policy approval is invented.
Original captures and earlier commitments cap requests; unbound money/unknown
charges require reconciliation. Used/installed/disputed goods stay in assessment.
A committed refund prevents a competing choice. Safe owned reads show actual refund
status, never bank/operator evidence. Requested/approved is not money returned.
95 native cases across7 suites passed with114-migration replay/db:check/restricted
runtime and owned tmpfs cleanup. Separate eligibility/session/approval units26/26.
See site-completion-tracker for failed fixture attempts and exact evidence scope.
Customer/operator UI, actual alternative acceptance and settled unit resolution
remain incomplete. No feature flag, financial policy or production record changed.

### 10 November: actual customer remedy choices verified; resolution remains held

D17 now retains an append-only choice from the actual owned customer or private
purchase guest: refund review, suitable-alternative review, or technical review for
used/installed/disputed goods. These are requests, not financial approval, substitute
acceptance, credit consent, payment or settlement. No staff member can impersonate
this customer choice. Both service locks and SQL guards verify the actual current
principal, order and concern. Guest writes require their own CSRF; account/guest
mixed cookies are rejected. Replay rechecks current access before returning history.

Current order versions serialize competing choices. Changed choices append rather
than overwrite, and duplicate UUID/body replay cannot duplicate an alert or entry.
The safe projection omits private operator notes and actor/session/replay identities.
Existing scoped Care alerts are reused; the original financial/collection hold stays.
Technical requests do not infer a general returns period or financial entitlement.

Actual evidence:84/84 across six native suites;113 migrations replayed into a new
isolated loopback tmpfs test DB, empty schema diff, db:check and restricted runtime
passed. Task DB/container removed. Applied113 is now immutable. Separate four-file
units/learning/routing:38/38 after updating the order-sourcing v3 expectation. Receipt:
TEMP/aat-d03-service-payments-20261109/native-supply-choice.log. Canonical OpenAPI
adds only two owned choice paths; no existing path changed/removed. Backend/frontend types and scoped lint pass; secret guard3975 files, OpenAPI470
paths and mounted-route coverage553 operations plus4 infrastructure routes pass.

The actual interface, acceptance of a suitable offered alternative, linkage to the
independent refund workflow, verified settlement and resolved unit fulfilment remain
to implement. D17 is incomplete and held locally; do not publish this source or enable
purchasing to demonstrate it. Schema110 release candidate dab976c7 is unchanged.
Its backend42721896518 and secret42721896435 passed; frontend42721896492 remains
running in the full matrix. No production database, transaction or flag was changed.

### 10 November: supply concern intake and Care handoff verified in isolation

D17 now retains actual affected unit ranges, the immutable original monetary basis
where available, and a linked owned/branch Care enquiry. Unavailable sourcing creates
one unresolved case for uncovered units; repeats do not duplicate cases/alerts and
later estimates do not silently resolve it. Existing current-recipient Care alerts
and opt-in encrypted department delivery are reused. A queued/disabled email is not
successful delivery. Missing/invalid historical money remains a reconciliation state;
used/installed/diagnosis reports stay in technical assessment without inventing a
returns period, fee or entitlement. Financial approval is always false at intake.

Current Admin/Super Admin MFA authoring, scoped Staff reads, actual buyer/guest
ownership, strict CSRF, version/replay checks and immutable history are connected.
Unresolved concerns stop new payment preparation and physical fulfilment while
preserving captured money and stock records. Actual independent remedy consent,
alternative-quote binding, refund/adjustment linkage, resolved quantities, operational
UI and rendered acceptance remain to implement. This intake is not D17 completion
and is held from production until its resolution journey is connected.

Actual evidence: 79/79 in six native suites; 112-migration empty isolated replay,
empty schema diff, db:check and restricted runtime checks passed. The first run had
71 passes/eight failures caused by a trigger alias colliding with implicit OLD.
Forward112 repairs that function; applied111 is untouched. Owned tmpfs DB removed.
Separate four-file units/learning/routing: 37/37; backend types/scoped lint pass.
Receipt: TEMP/aat-d03-service-payments-20261109/native-supply-exception-forward-fix.log.
Order-sourcing learning is admin-only v2; existing publication/commerce flags remain.

## 9 November 22:28 UTC - combined audit candidate; no publication

Reconcile committed pickup/holding/staged-service source62815e7c with reminder
source27c07434. Preserve its owner-set collection calendar: Monday to Saturday,
public holidays included, after actual readiness and successful notification,
including imported/custom parts. Do not reask these values. This source has111
migrations; no previously applied migration is rewritten. The other worktree's
unfinished supply-exception/refund edits are untouched and are not included.

Merge service-request guidance as v35, keeping staged invoices, actual vehicle
release, calendar and saved reminder boundaries. Existing eligibility and flags
remain unchanged. Pickup CI42708988094 failed after3 preliminary passes because
the customer test's CSRF fixture omits the mandatory response message; fix the
fixture envelope while retaining one-time display, browser-storage, refresh and
exact-write assertions. Clean malformed collection labels/punctuation. Combined
rendered, database replay/restore, types and exact-source gates are pending.

Reminder source27c07434 backend42708086011 and secrets42708086182 pass; frontend
42708085978 ended at its25-minute cumulative limit after890 cases. Three-engine
sidebar and320/768/1440 reminder cases pass; this is not a full matrix pass.
Individual test deadlines/assertions are unchanged; the combined job now budgets
35 minutes for its full matrix and55 minutes overall. The other committed source's backend42708988327 and
secrets42708988374 pass; its full rendered matrix did not run after the early
pickup failure. Neither independent set proves this combined source.

A separately signed102-schema recovery sourceb4c4c505 passes four native read-only
repository projections of synthetic NOTICE jobs; temporary read role removed.
Its old capacity parser rejects custom reminder settings. It is neither packaged
nor compatible proof for this111-schema candidate. Preserve its verified generated
client separately; regenerate111 before combined checks. Renew all compatibility,
populated restore, packaged image and exact-master gates for eventual release.

Disk preflights continue to hold packaging and larger checks. A merge preview
accidentally ran after a failed20.25GiB preflight; it made no branch/worktree change.
The actual merge was gated on a successful fresh check at20.75GiB. No production
records, grants, paid allocations, business settings, capability flags or deployment
changed. The full original audit and operational/provider/role/device acceptance
remain active; source integration is not launch readiness.

Combined local verification: generated111 client;111 units in10 suites pass,
465 OpenAPI paths validate and547 operations are inventoried. Initial merge units
failed retrieval for service-request in all five audiences: the passage exceeded
the existing8000-character allowance. Concise v35 wording preserves all12 steps,
staged-payment and reminder conditions; the unchanged retrieval tests now pass.
Both backend/frontend types, backend lint and scoped frontend lint pass.
Rendered acceptance remains pending at this checkpoint. Page composition
is retained; the pickup UI edit only corrects visible labels and punctuation.

---

## 9 November - configurable appointment reminders

Service-request v31 keeps its public gate, twelve steps and targets. Owner-only
booking-reminders v1 explains reviewed branch timing, delegated defaults, explicit
none, saved appointment policy and delivery limits. Its destination is allowlisted
without broadening eligibility. No practice or feature flag is enabled. See
REMINDER_SCHEDULE_20261109.md for actual checks and pending acceptance.

---

## 9 November - delayed appointment reminder checks

Service-request v30 retains its public gate, twelve steps, existing semantic targets
and permission boundaries. It explains current confirmed-future reminder eligibility,
provider delay and unchanged attendance/cancellation. This does not publish learning
flags or change reminder timings. See REMINDER_EXPIRY_20261109.md for actual checks.

---

---

### 9 November: collection holding is connected; release acceptance remains open

D12 now records immutable actual phone/in-person contact results separately from
failed attempts. The first successful contact for the actual ready event anchors
five Monday-Saturday days in Nigeria time, including public holidays and excluding
the anchor date; imported/custom parts use the same rule. Later contacts do not
reset the clock. Authorised current branch/MFA operators may extend to a later
collection day with a private reason; original dates and history remain. No fee,
cancellation, refund, resale or paid-stock release follows from overdue status.

Forward migration 110 replayed on a new isolated loopback tmpfs DB. Schema diff,
db:check and restricted runtime checks passed. Final native run: 68/68 in four
suites, including repeated successful notification retaining the first anchor.
The final saved-policy comparison is covered separately for JSONB key ordering and
unknown-policy refusal; exact combined hosted checks remain required.
Customer/guest/staff order detail UI shows current holding state and exact date;
contact/extension controls require the actual backend capability. Pickup/holding
learning definitions are now v2, server-restricted. No production publication or
new financial activation is claimed; hosted browser acceptance is still pending.

The earlier 4b6d9ac7 hosted backend 42704388499 passed all stages for schema109.
Its frontend run42704388600 failed because learningHref rejected the two new exact
order destinations. The frontend allowlist now contains those existing routes;
60/60 learning tests pass. No browser or full release pass is inferred from that
failed build. Exact combined-source checks and production safeguards remain open.

### 9 November: durable private parts pickup source and owner collection calendar

D14 now has forward migrations 108/109, private buyer/guest routes, current branch/
MFA Staff routes, exclusive session-bound physical review, exact partial quantities,
financial rechecks and immutable one-time handover. Native 67/67 in four suites
passed with 109-migration replay, empty schema diff, db:check and restricted runtime;
owned tmpfs DB removed. Source UI and version-1 restricted learning are connected.
Browser/real-role/physical acceptance and exact combined-source release gates are
still open. Token lifetime is engineering security, never business hold policy.

D12 calendar decisions are now settled in the owner decision register: Mon-Sat,
public holidays count, after both readiness and notification, imported/custom same.
Date calculator and pending-notification logic are tested; durable hold/extension
journey remains open. Do not reask these settled values. No new payment activation,
production migration, real transaction, grant or publication is claimed.
See docs/help-learn/PARTS_PICKUP_20261109.md for exact evidence and remaining scope.

### 9 November: per-order sourcing guide (unpublished)

Administrative order-sourcing v1 explains actual order/item estimates, Nigeria-time
arrival ranges, unknown versus zero preparation, separate internal/customer notes,
review, stale/uncertain recovery and unavailable-item holds. Eligibility checks keep
it out of public, customer and Staff catalogues. It grants no authority and changes
no tutorial/practice/AI/commerce flag. Product-timing v1 and service-request v34 are
preserved. See ORDER_SOURCING_20261109.md for exact acceptance and remaining scope.

### 9 November: combined collection and product guidance retained

Service-request v34, admin-only service-vehicle-collection v1 and product-timing v1
coexist with existing eligibility/targets and the unchanged retrieval/step budgets.
The combined 308-case isolated acceptance includes authenticated Help and all-audience
retrieval checks. Product defaults remain distinct from per-order readiness/holding,
and vehicle collection is not D14 private parts pickup. No grant, practice/tutorial
or transaction flag is enabled. See SERVICE_VEHICLE_COLLECTION_20261109.md for failed
attempts, exact evidence and remaining hosted/real-role/provider/release scope.

### 9 November: separate collection facts and current clearance (unpublished)

Service-request v34 adds the separate collection/balance boundary while retaining
its twelve-step/8,000-character budget (actual passage 7,909). Administrative
service-vehicle-collection v1 explains current MFA, completion, all original/additional
obligations, human identity/authority review, fresh proof and immutable history.
Public/customer/staff catalogues omit the administrative article. Actual guidance
checks pass 68/68; no guide target, practice flag or grant changes. See
SERVICE_VEHICLE_COLLECTION_20261109.md for failures and current held acceptance.

### 9 November: preserve service-request retrieval and original restrictions

Unpublished service-request v33 now fits the existing 8,000-character Allie budget
at 7,823 characters without changing its twelve-step bound. All-audience retrieval,
eligibility and related resource/payment/booking guide units pass 67/67; the earlier
hosted failure is retained in SUPPLEMENTAL_SERVICE_INVOICES_20261109.md. No widened
audience, guide target, provider access, publication flag or financial approval.

### 9 November: separate accepted additional-work obligations (unpublished)

Service-request v33 and restricted financial-policy-work v9 explain a separately
reviewed additional invoice, original reference/reason, no reused booking credit,
materials first and workmanship only after actual completion. Existing eligibility,
permissions, guide targets and publication flags remain. Closed visits cannot
authorise new agreement/issue from old completion; rejection remains available.
Isolated final acceptance includes 32 learning/identifier units within 273 passing
cases; five provisioned-workspace cases are explicitly skipped. Physical issue/use,
vehicle release and production/provider acceptance remain separate. See
SUPPLEMENTAL_SERVICE_INVOICES_20261109.md for failures, evidence and held scope.

### 10 November: vehicle terminology, engine descriptions and individual features (unpublished)

Vehicle-operations v3 and vehicle-enquiry v6 describe Engine / Power type, Fuel type,
Drive system, supplied Engine details and individual Additional features. Private
edit guidance explains that saved public facts update existing listings without
creating a listing or changing its status. Limits
stay 40/80; engine description limit is500. Faults/inspection remain separate and
no tested/working claim is inferred. Existing audiences, targets, permissions,
practice and publication flags are unchanged. Focused learning units pass; isolated
HTTP acceptance and coherent schema/server/frontend publication are pending.
See the active vehicle/Team/media ledger in the existing quality register.

### 9 November: final D11 source checkpoint

Booking-confirmation v15 retains its existing audience/permission/publication gates.
39 affected learning/attendance units and 51 isolated workflow cases pass, including
the classified concern-to-offer/acceptance/approval journey. Same-visit continuation
and real-resource guidance are source-verified; exact-source CI and protected release
remain pending. No learning, booking or payment capability was activated.

### 9 November: available late alternatives and continued physical visits

Restricted booking-confirmation v15 adds checked alternatives, normal versus late
notice, repeated availability checks and immutable same-visit evidence. Existing
permission/eligibility and publication gates remain. The full passage stays within
the existing retrieval budget; 39 affected units including permitted/denied Allie
retrieval pass. This source is not production publication or operational acceptance.
Service-request v29 and assigned-findings v5 are preserved. See the current tracker
for schema-100 replay, 46 isolated workflow cases and remaining release requirements.

### 9 November: attendance/work-review application release evidence

Application source e947a205 is released with booking-confirmation v14,
assigned-findings v5 and service-request v29, retaining existing eligibility and
publication settings. Staff attendance and remaining-work review coexist; no
learning content grants permissions. Exact-source gates, 250 browser cases,
111 native workflow cases and 22 compiled-Linux attendance cases pass. Real-role
and provider delivery acceptance remain separate. D11 actual available late-arrival
alternatives are still incomplete; do not describe waiting history as a complete
replacement-time offer/approval journey. Existing deferred owner decisions remain.

### 9 November: combine attendance with remaining-work reviews

Booking-confirmation v14 preserves both physical attendance and remaining-work
review guidance; assigned-findings remains v5 and service-request remains v29.
Existing eligibility, permission and publication gates are unchanged. The combined
candidate has 99 migrations and regenerated canonical contracts. Local focused
checks pass (57 backend and 32 frontend); new combined hosted/browser acceptance
is still required. Historical single-feature results below remain separate.

### 9 November: preserve the newly merged missed-writer safeguard

Candidate 7d5ec4eb passed Backend 42606466337, Secrets 42606466356 and Frontend
42606466323: 1,507 units passed, twelve existing skips, and 239 production-browser
cases passed, including all thirteen work reviews and both public-search cases.
Before merge/publication, master advanced to 80b4c8ac with the missed-writer
transition safeguard. This combined candidate preserves that refusal, hidden raw
missed-status option, independent role guidance and all compatibility tests.
Booking-confirmation v13 combines both v12 histories; service-request stays v29.
New exact-source acceptance is required. Full attendance remains a separate draft.
The only schema addition here is the remaining-work review migration (98 total).
Future attendance publication must rehearse against this current ledger and retain
a migrator aware of every applied migration; fixed historical migration counts do
not authorize an older recovery image. Production has not changed in this batch.

4 November D07 operational review source checkpoint: booking-confirmation v12 and
service-request v29 explain remaining-work estimates, actual approved physical-unit
choices and uncertain-result inspection. Eligibility and existing guide targets
stay unchanged; owner resource-plan v1 remains draft. Guide/practice flags are not
activated. Native and rendered verification of this new workflow remains pending.

4 November recorded-work capacity checkpoint: booking-confirmation v11 explains
actual-start protection for older Confirmed records. Gate and semantic target stay
unchanged; owner resource-plan v1 remains draft. Native regression verification is
pending for this follow-up; no new guide publication or permission is granted.

3 November integrated resource editor checkpoint: booking-confirmation v10 now
points authorised owners to the real Workshop resources authoring/review/recovery
flow while preserving separate booking duties. New workshop-resource-plan v1 stays
owner-only and draft pending separate publication. The editor carries its own
instructions; learning content cannot publish a plan or grant duties. Strict current
record lookup exposes only labels and eligibility; recorded settings and approval
history remain private. This source integration does not activate live booking.

3 November saved-money checkpoint: financial-aftercare v5 explains Saved order
amounts, requested versus ordered quantities and issued-record review when no
snapshot exists. Financial-policy-work v5 records the approved future-order arithmetic
without representing it as runtime activation. Scope, independent duties and guide
targets remain unchanged. Financial guidance does not approve a refund or confirm funds.

3 November arithmetic/retrieval checkpoint: owner future-order rounding approval
is recorded in the policy decisions/checklist. Percentage evaluation now honours
the existing integer HALF_UP calculation; controlled finance publication, guide
eligibility, semantic targets and live flags are unchanged. Guidance remains
truthful about separate verification/approval. Saved refund allocation integration
must update relevant versioned financial guidance and acceptance when implemented.
Allie ignores auxiliary question fillers while retaining complete eligible sources,
source limits and the 8,000-character budget; current-source and stale/duplicate
source regressions pass. Exact release source 0a61508e passes all required checks.

3 November resource integration: booking-confirmation v9 describes actual atomic
resource allocation, preserved history, cleanup and unfinished work. Service-request
v23 preserves independent unpaid booking and adds truthful pending-resource guidance.
Eligibility and feature flags are unchanged; native acceptance is pending.

## 3 November 2026: own-account guide and strict catalogue destinations

Work-account-profile v1 targets the genuine read-only `/admin/profile`, with
verified work-account eligibility and no operational grant. The client explicitly
accepts this and the existing `/admin/vehicles` target; unknown targets still fail
closed. Actual server projections are checked against the client contract across
all roles and bounded independent-grant combinations. Flags remain unchanged.
This source entry is not backend publication. See
`AUDIT_LEARNING_CHECKPOINT_20261103.md` and the consolidated audit for evidence.

## 3 November: independent booking/purchase controls - source

Parts-fitment v9 records the owner's revised sequence: unpaid order/specifications,
final suitability and branch/supplier availability review, customer amount review,
then payment. Allocation, arrival and collection readiness remain distinct. This
source change accompanies D04 payment/fulfilment guards; review UI and full journey
acceptance are still being completed. Audience/eligibility/targets and practice/AI
flags are unchanged. No publication or activation is implied.

Home-next-stepv6 and service-requestv18 explain independent appointment and checkout
availability. Eligibility, semantic targets, practice/AI settings and real grants
remain unchanged. Catalogue access keys include both switches so retrieved guidance
is invalidated on an independent change.103backend/20frontend focused units pass;
local rendered verification interrupted by a disk-reserve failure. D04revised
pre-payment parts wording must be completed with its actual enforcement next.

## 3 November 2026: Guest aftercare and operator refund guidance (source)

The final held aftercare/account/operator/overview browser run passes 87/87.
Exact-source 80cba6c2 CI passes all three gates and the populated 87 -> 89 restore
rehearsal preserves original records and permissions. Publication remains pending;
production is still parts-fitment v4 and financial-aftercare v3. Private temporary
review access was revoked after testing. Actual roles/providers/devices remain
separate acceptance. No learning eligibility, guide target or activation flag changed.

Parts-fitment v8 explains free cancellation before confirmation, reviewed later
cancellation/returns, separate refund payment and original-action recovery.
Financial-aftercare advances from v3 to v4 with the existing Administrator alert
to order to payment handoff, full remaining pre-confirmation refund, independent
approval and reopening of failed/cancelled requests. Its restricted financial gate,
five steps and current scope/grant checks remain unchanged. Public guide targets,
practice permissions and activation flags are unchanged. The latest isolated native
run passes 71/71; final browser/source/release checks remain recorded in the current
completion tracker. No provider refund, delivery or real-role acceptance is implied.

## 3 November 2026: Private purchase documents (source)

Parts-fitment v7 explains order ? invoice and verified-payment ? receipt download/
explicit sharing, draft exclusion and private-link ownership. Five steps, public
eligibility, corolla-fitment guide v3, targets and practice/AI flags remain unchanged.
Learning/terms units pass 13/13. Guest/account document browser evidence covers
45 distinct local cases across recorded runs; native document/payment/invoice
regressions pass 54/54. Production remains v4 / 333c3a22; provider/email delivery,
real-role/device acceptance and publication remain separate. Cancellation/aftercare
and operator guidance still needs reconciliation with that next implementation.

## 3 November 2026: Optional-account quotation guidance (source)

Parts-fitment v6 explains optional accounts, account Customer Care versus private
email/browser-bound Guest purchases, current seven-day offers, unpaid-order acceptance
and separate payment/final fitment/stock/readiness checks. Public eligibility, five
steps, corolla-fitment guide v3 and semantic targets remain unchanged. No tutorial
grants permissions; practice/AI/commerce flags are unchanged. Native quotation journey
61/61, guest/account browser 16/16 and learning/terms units 13/13 pass locally.
Invoice/receipt and aftercare guidance remains next. Production is still parts-fitment
v4 on 333c3a22; publication and actual role/provider/device acceptance are unperformed.

## 3 November 2026: Guest browser journey (source)

Cart, explicit email verification, owned history and guarded payment review/recovery
screens are implemented and locally verified. Purchase paths suppress conversational
AI as security-sensitive pages; no AI/practice flag or permission is enabled. Booking
reference/copy controls retain their default semantics and accept explicit order/
payment labels. Guest quotation/documents/aftercare guidance still needs reconciliation
with those next implementations before publication. Current public runtime is 333c3a22;
this source does not establish provider, live-role or physical-device acceptance.

## 3 November 2026: Guest API boundary (source)

Separate purchase-access routes and owned history/payment recovery are implemented
and locally verified. The public guest screens and quote/aftercare integration are
unfinished and unpublished. Existing public learning remains capability-aware;
no article, practice eligibility, permission or activation flag changes in this
source packet. Customer-account/MFA and financial approval boundaries are preserved.
The completion tracker records exact tests and remaining release/acceptance gates.

## 3 November 2026: Seven-day quotation guidance (source)

Parts-fitment v5 explains the approved seven-day quotation validity, its saved
expiry and that validity is not a credit period. No step, semantic target, public/
private eligibility, practice scope or activation flag changes. The parts authoring
form removes custom expiry; new obsolete-form requests fail with refresh guidance,
while original issue receipts keep their saved terms. Service/parts issuance share
approved policy enforcement. Native quotation/service/booking/learning 37/37,
policy/learning units 13/13 and rendered quotation 7/7 pass; source CI/publication
are pending. Production remains parts-fitment v4 on runtime 333c3a22. See the
existing full-audit implementation report for exact evidence and limits.

## 2 November 2026, 21:58 UTC: v5/v17 published

Runtime 333c3a22 publishes home-next-step v5 and service-request v17. Actual
anonymous HTTP checks verify both domains and private vehicle-operations 404;
actual 320/1440 browser guide checks show all 12 steps, no overflow and zero Axe
violations. Held equivalents and optional Help-source failure/recovery also pass.
Eligibility, semantic targets, activation flags and stored history are unchanged.
Earlier v16 failure/recovery and source checkpoints below are historical; exact
release and retained failure receipts are in docs/LIVE_AUDIT_IMPLEMENTATION_20261102.md.
Real-role/provider/device acceptance remains unperformed.

## 2 November 2026 guide-bound recovery checkpoint

Service-request v16 temporarily exceeded the established client limit and was withdrawn
with the backend image recovery. Current public runtime 022a8a06 serves v15/home v4.
Forward service-request v17 preserves the availability and booking conditions within
12 steps; home v5 remains the pending runtime package. Response schemas, source units,
real frontend/server metadata contract and authenticated HTTP assertions guard the
bound. Eligibility, guide targets, flags and business records are unchanged. Optional
learning failures must retain available public FAQ results. Publication is pending;
see docs/LIVE_AUDIT_IMPLEMENTATION_20261102.md for actual held failures and recovery.

## 2 November 2026 runtime-availability guidance checkpoint (source)

Public home-next-step v5 and service-request v16 explain current server availability,
separate booking/checkout gates, keeping drafts while checking and rechecking after
switching tabs/reconnecting. The server still verifies every write. Eligibility,
semantic guide targets and flags are unchanged. Isolated HTTP expectations advance
to v5/v16; publication remains pending. No provider or optional AI call is made.
See docs/LIVE_AUDIT_IMPLEMENTATION_20261102.md for the bounded package evidence.

## 2 November 2026 complete-audit publication update

Runtime 022a8a06 publishes public home-next-step v4 and service-request v15.
Anonymous reads verify both versions on apex/www; private guidance remains 404.
Calendar and explicit Enable invitation checks pass in held and deployed fixtures;
isolated authenticated learning/calendar HTTP checks pass. Eligibility, guide targets
and activation flags are unchanged. Actual account/provider/device acceptance is
unperformed. Earlier pending statements below are historical. See
`docs/LIVE_AUDIT_IMPLEMENTATION_20261102.md` for the exact release and check receipts.

## 2 November complete-audit guidance checkpoint (source)

Public home-next-step v4 describes combined services/products/vehicles/public-Help
search. Public service-request v15 describes View calendar, Nigeria-time month/date
selection, owned booking details, preferred/proposed versus confirmed times, and
optional Enable notifications / Not now / settings. Enable alone may request browser
permission; no automatic prompt or subscription is introduced. Existing public/private
eligibility, guide targets, practice scope and flags are unchanged. Isolated learning
HTTP expectations advance to v4/v15; calendar ownership/range tests are added separately.
Publication and real provider/device/role acceptance remain pending. Current evidence:
docs/LIVE_AUDIT_IMPLEMENTATION_20261102.md. Older v3/v14 receipts below are historical.

Publication: vehicle-operations v2 and vehicle-enquiry v5 are live from runtime
9be4e66b with matching ACTIVE backend 3f6e7873-4d49-4ca1-8e7c-14571ea95584.
Anonymous v5 and private 404 pass on both domains; isolated authenticated HTTP
checks verify Admin/Super Admin v2 and unchanged private eligibility. No guide
target/permission/flag changed. Earlier pending statements are historical.
See docs/RECORD_AUTHORING_20261102.md.

## 2 November 2026 record actions and launch wording checkpoint

Private vehicle-operations v2 adds explicit View details / Edit details and the
horizontal record-section navigation. Its vehicle-admin eligibility, destination,
owner-only controls and financial boundaries are unchanged. Public vehicle-enquiry
v5 explains the currently offered enquiry or inspection action and separate workshop
confirmation; it promises neither a visit nor a vehicle reservation. Static Help
follows the current public launch mode. No guide target or feature flag changed.
Source verification is recorded in docs/RECORD_AUTHORING_20261102.md; publication
is pending the exact-source gates and rendered acceptance.

Publication update: service-request v14 and its customer date/countdown/optional
alert UI are live from runtime c53530c4, frontend dpl_2Vzushd5TSdpqSNDVBt2cEhchVyE
and ACTIVE backend 5a65ebbf-72b9-4941-8020-f55d94200e68. Anonymous article reads
verify v14 on apex/www and private guidance stays 404. Eligibility, guide targets
and all activation flags remain unchanged. No provider delivery or real signed-in
acceptance is inferred. Earlier source-only text is historical; see
docs/APPOINTMENT_ALERTS_20261102.md.

## 2 November 2026 appointment and browser-alert checkpoint

Service-request v14 retains the public gate and /services destination. It explains
Nigeria-time date indicators, confirmed-future-only countdowns, no status change
when time elapses, and optional browser alerts through existing settings. The
invitation itself never prompts, subscribes or changes preferences. Not now is
scoped to this account and tab; unsupported, blocked, unavailable, offline or
already-bound browsers are not invited. Device opt-in, session binding, CSRF,
server confirmation and opt-out retain their existing checks. No eligibility or
semantic guide target changed; current public/private filtering remains tested.
No help, booking, payment or push availability flag is enabled. Source-only until
its compatible backend/frontend release; see docs/APPOINTMENT_ALERTS_20261102.md.

Publication update: home-next-step v3 is live from backend source 27bf3559,
ACTIVE deployment a047b0c2-8d70-4281-b8a8-5e428a50008d. The anonymous article
read returns version 3 and public search guidance; no feature flag or eligibility
changed. Exact-source CI and isolated learning acceptance passed. Earlier
source-only statements are historical. See
docs/PUBLIC_SEARCH_DASHBOARD_FOCUS_20261102.md.

Public home-next-step v3 adds the public catalogue-search route and its real
Services/Shop/Vehicles destinations. Public gate, permissions, guide targets and
all feature flags remain unchanged. Verification is part of the active search
and dashboard package; source-only until its compatible release.

## 2 November vehicle operations checkpoint

Publication: `6f3cf203` backend/frontend released with 87 applied migrations.
Private catalogue/retrieval checks passed; actual-account acceptance is unavailable.
Flags and owner/independent financial gates remain unchanged. Details and retained
failed checks: backend/docs/vehicle-operator-access-20261102.md.

Private vehicle-operations v1 uses a new server-side vehicle-admin eligibility gate
matching current Admin/Super Admin vehicle role access, including managed accounts.
It explains stock/draft/price review, User audit attribution, correct grouped NGN,
version/uncertain-response recovery and preserved committed-listing safeguards.
It grants no permission. Owner-only and independent finance gates are unchanged.
Source-only until forward migrations, isolated/restore checks and release pass.
See VEHICLE_OPERATIONS_20261102.md and backend/docs/vehicle-operator-access-20261102.md.

# Versioned content and scenario register

## 2 November Home workshop checkpoint

Public home-next-step v2 explains controllable authentic workshop highlights, the complete team photograph and contextual service enquiries. Unknown duration remains unconfirmed and cannot offer appointment slots. No new guide permission or feature flag. Source-only until its compatible backend publication; see HOME_WORKSHOP_20261102.md.

Publication update: the compatible Home backend was released at `1224d942` and
retained in `6f3cf203`; actual public Home/About regression checks passed. No help
feature flag was enabled by either publication. Earlier source-only wording above
is historical; service-description editorial authoring still awaits sign-in.

## 1 November presentation refinement checkpoint

Ordinary Help/Learn article bodies omit maintenance source/version/review metadata.
The Privacy Notice remains a human-readable destination link. Catalogue responses
retain their compatible source field as the article title, while original provenance
remains in the versioned server corpus. Article eligibility, permission checks,
guide targets, scenario state and feature flags are unchanged. Public projection
unit evidence is recorded in `docs/MOBILE_FITMENT_SIMPLIFICATION_20261101.md`;
rendered and release acceptance are still pending for this batch.

Source: backend/src/modules/learning/learning.content.ts. Versions and review dates
below reflect current source definitions, including W9-W13 corrections. Published
status in source means eligible for filtering when explicitly enabled; it does not
mean a production publication. Feature flags remain off in committed examples.

| Article                 | Eligibility gate     | Version / review      | Actual destination           | Authority                                                                                                                                   |
| ----------------------- | -------------------- | --------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| privacy-and-allie       | public               | 1 / 2026-11-01        | /privacy                     | Published Privacy notice v2, actual encrypted Allie history lifecycle and reviewed customer handoff                                         |
| financial-aftercare     | financial-aftercare  | 5 / 2026-11-03        | /admin/workforce/aftercare   | Scoped financial aftercare adapter, shared OrderAftercareService fee/inspection/audit core and customerAftercareView review-note projection |
| booking-confirmation    | booking-confirmation | 13 / 2026-11-09       | /admin/workforce/bookings    | Scoped confirmation adapter, shared ServiceOperations transition/capacity/schedule/reminders and reviewed booking form                      |
| workshop-resource-plan  | owner                | 1 / 2026-11-03, draft | /admin/booking-resources     | Owner-only lookup, current record, versioned approval and uncertain-result recovery; not published                                          |
| refund-work             | refunds              | 3 / 2026-10-27        | /admin/refunds               | ManualRefundsService scope/current/check, PaymentsService refund decisions and StaffRefunds review/recovery                                 |
| dispute-work            | disputes             | 3 / 2026-10-27        | /admin/payment-disputes/work | DisputesRouter authorized/current/assignment and WorkDisputeHandling review/recovery                                                        |
| privacy-work            | privacy              | 3 / 2026-10-27        | /admin/privacy               | PrivacyRouter assertCapability, hold protection and WorkPrivacy review/recovery                                                             |
| financial-policy-work   | financial-policy     | 5 / 2026-11-03        | /admin/finance-policy        | readFinancePolicy and publishPolicy FINANCE branch, FinancePolicy current/version/review                                                    |
| parts-fitment           | public               | 14 / 2026-11-03       | /parts                       | Parts discovery, fitment evidence and approved collection-only launch                                                                       |
| vehicle-enquiry         | public               | 5 / 2026-11-02        | /vehicles                    | Vehicle discovery and listing-less enquiry contracts                                                                                        |
| booking-reminders       | owner                | 1 / 2026-11-09        | /admin/booking-capacity      | Reviewed branch reminder policy and saved appointment schedule                                                                              |
| service-request         | public               | 31 / 2026-11-09       | /services                    | Public launch mode and Services page                                                                                                        |
| security-basics         | public               | 2 / 2026-10-26        | /forgot-password             | Identity recovery and published account security guidance                                                                                   |
| no-live-lookup          | public               | 2 / 2026-10-26        | /help                        | Launch restrictions and existing status contracts                                                                                           |
| own-conversation        | customer             | 4 / 2026-10-27        | /dashboard/support           | Customer support ownership, drafts and review-before-send                                                                                   |
| work-access             | work                 | 5 / 2026-10-27        | /admin                       | Current workforce scope, registered navigation and access-change recovery                                                                   |
| care-triage             | care                 | 3 / 2026-10-27        | /admin/workforce/enquiries   | Managed care scope, public/internal separation and delivery acknowledgements                                                                |
| sales-enquiries         | sales                | 3 / 2026-10-27        | /admin/workforce/enquiries   | SALES_ENQUIRIES and ENQUIRIES_ASSIGN contracts                                                                                              |
| product-photos          | admin                | 3 / 2026-10-27        | /admin                       | ProductExtrasEditor, ProductImageForm and administrator-only product-media routes                                                           |
| finance-meaning         | finance              | 3 / 2026-10-27        | /admin/workforce/finance     | Workforce finance projection and permission boundary                                                                                        |
| assigned-findings       | jobs                 | 3 / 2026-10-27        | /admin/workforce/jobs        | JOBS_READ/JOBS_UPDATE, assigned scope and work review                                                                                       |
| job-assignment          | assign               | 3 / 2026-10-27        | /admin/workforce/jobs        | JOBS_ASSIGN and QUALITY_APPROVE routes                                                                                                      |
| mixed-queues            | operations           | 3 / 2026-10-27        | /admin                       | OPERATIONS template and effective assignment union                                                                                          |
| oversight-scope         | oversight            | 3 / 2026-10-27        | /admin                       | CEO_MD position and permission-filtered overview                                                                                            |
| customer-account-review | admin                | 3 / 2026-10-27        | /admin/customers             | Customer account lock, session enforcement and audit contract                                                                               |
| access-review           | access               | 11 / 2026-11-14       | /admin/workforce/access      | Admin baseline and current delegation, selected-person context, Lagos dates, required temporary-cover end and reviewed access impact        |
| privileged-recovery     | owner                | 3 / 2026-10-27        | /admin/security              | Existing identity/governance safeguards                                                                                                     |

## Guides

- parts-find v1: /parts; parts-search (input), parts-results (read).
- own-request v1: /dashboard/support; support-start (click), support-subject (input), support-subject (read).
- care-queue v1: /admin/workforce/enquiries; care-search (input), care-results (read).

## Local scenarios

The Corolla exercise includes an explicit local catalogue search and three public
fictional part fixtures with inspectable compatible, incompatible and unconfirmed
evidence. Changing a vehicle/search field clears its old results; completion
requires searching the sample catalogue before reviewing the next step. These
fixtures never represent real stock or recommendations.

- corolla-fitment v1: public; fitment; linked article parts-fitment.
- enquiry-draft v1: customer; draft; linked article own-conversation.
- care-triage v1: care; decision; linked article care-triage.
- sales-evidence v1: sales; decision; linked article sales-enquiries.
- payment-discrepancy v1: finance; decision; linked article finance-meaning.
- job-handover v1: jobs; draft; linked article assigned-findings.
- assignment-review v1: assign; decision; linked article job-assignment.
- mixed-queue v1: operations; decision; linked article mixed-queues.
- oversight-review v1: oversight; decision; linked article oversight-scope.
- access-review v1: access; decision; linked article access-review.
- owner-recovery v1: owner; decision; linked article privileged-recovery.

## Review and maintenance responsibility

Allie refinement (26 October 2026): `care-triage` now presents "Handle a Customer
Care request" and the owner procedure has a plain-language title; IDs and access
rules remain unchanged. Added `product-photos` v2, legacy administrator gate,
the existing `/admin` work entry, then Products, based on ProductExtrasEditor/ProductImageForm and the existing
administrator-only media API. No product editing permission is created. Product
photo/image synonyms work only where this help is eligible.

`parts-find` v2 refreshes the instruction and reconciles interaction evidence across
same-page target remounts/access checks. The other two guides remain v1. All
decision-helper scenarios are now v2 with scenario-specific feedback; `care-triage`
v2 is a bounded editable sample public-reply draft. Fitment, customer enquiry and
job handover scenarios retain their v1 field contracts. Choice-only exercises use
an honest hint, never a pretend field insertion. No text-quality assessment or
operational competence is inferred from required-length/choice validation.

The same eligible model serves hub search and Allie. Search covers articles,
guides and scenarios independently, includes synonyms and eligible parent context,
and never retrieves a private item merely because a query mentions its title.
See ALLIE_IMPLEMENTATION.md for current verification and publication status.

The developer changing a covered workflow must recheck its source, permission gate,
links, target anchors, validation and fixtures; increment the affected definition
version when meaning, steps or prerequisites change. Re-run role/direct-link and
browser tests. The owner or existing authorised policy owner reviews business
claims before publication; this task creates no new content-manager permission.
The source-controlled register and review date are the content administration
workflow for this milestone. No CMS or user-written help publication endpoint exists.

Global legacy Admin/owner care content points to /admin/support; managed care
content follows its actual enquiry/complaint capabilities. A managed ADMIN does
not gain the legacy customer-account procedure. CEO_MD receives scope guidance,
not finance powers. Generic staff get access/security guidance without invented
responsibilities. Full operational scope remains enforced by the domain APIs.

Delivery/refund/warranty/escalation guarantees absent from approved records remain
absent here. Future paid-customer transaction tutorials depend on launch policy;
The former optional-AI deferral is superseded by Revision 4: W6-W9 implement and
evaluate the real provider, owned transient state and conversation UI locally.
Default AI remains off; new-source and hosted acceptance are separate gates.
Mandatory training, manager reports and training-domain operations remain outside
the implemented milestone. Missing policies are business decisions, not simulated
code features.

## W11 independent-duty guidance (27 October 2026)

`work-access` v5 explains independent owner grants without widening branch scopes.
Four new backend-only topics use their actual explicit grants: `refund-work`,
`dispute-work`, `privacy-work` and `financial-policy-work`. They describe the current
stage/ownership, independent approval, review and uncertain-outcome safeguards in
the existing workspaces. They supply ordinary navigation and written guidance;
no walkthrough or practice mode is invented for them. Native eligibility/removal
and retrieval tests are included. W9's completed provider allowance is exhausted;
these new source passages have no fresh real-provider quality evaluation.
Business publication approval and full per-route learning acceptance remain open.

## W14C operational Care composition (27 October 2026)

care-triage v2 keeps public reply and internal assignment reasons distinct. Managed
view-only Care gets queue/history/contact and the read-only walkthrough; public-reply
practice requires current view/reply on the same branch. New duty names require v2.
Native direct-scenario and retrieval tests pass, with no operational records in the
provider corpus. This new passage has no fresh real-provider evaluation: W9 allowance
is exhausted. See WORKFORCE_CARE_CASES_W14C.md; full route acceptance stays open.

## W15 reviewed human handoff (27 October 2026)

own-conversation v5 describes the verified customer review/edit/selected-sharing,
queued persistence and recovery flow. Existing guide/practice IDs remain stable;
no new walkthrough is claimed for the handoff form. Customer ownership is independent
of workforce Care duties, and neither public nor work help gains customer-history
access. New source passages have unit/native eligibility checks and rendered/native
handoff evidence; no fresh real-provider evaluation is authorised under the exhausted
W9 allowance. See REVIEWED_HANDOFF_W15.md. Shared staffed transport and all106 full
route completion decisions remain open.

## Visual audit candidate, 27 October 2026

Added public `home-next-step`, version 1, reviewed 2026-10-27 against existing Home routes, published branch availability and the approved enquiries-only launch. Its homepage context describes Services, Shop and Vehicles without claiming to read records, confirm appointments or reserve vehicles. Destination: /services; contextual links preserve /parts and /vehicles. Eligibility remains the existing public gate; private content remains server-filtered. No flags or permission rules changed. Existing article versions above are historical; source remains authoritative.

### 1 November 2026 — service-group ordering

`owner-service-groups` v2 (admin gate, reviewed 2026-11-01) explains Display order,
alphabetical ties, explicit review/save and preservation of existing order during
owner imports. Destination remains /admin/service-categories; permissions and guide
targets are unchanged. New groups use the owner's supplied sequence. This is source
implementation pending the additive migration and verified release; feature flags
are unchanged. Unit acceptance covers version, admin gate and the actual workflow.

Service-group image authoring checkpoint (1 November 2026): owner-service-groups v3
adds the actual Manage group image workflow, explicit review and active/inactive
visibility. Admin eligibility and guide targets are unchanged. Implementation is
not yet published; no AI/provider flag changes.

Booking group context checkpoint (1 November 2026): service-request v12 describes
selected-group continuity through sign-in/review and the original group retained
on booking details. Public eligibility and existing launch gates are unchanged.
Source acceptance is pending final rendered checks and release; no feature flag
is activated by this guidance update.

Service enquiry checkpoint (1 November 2026): service-request v13 describes structured main-service references, independent editable messages and unchanged appointment confirmation boundaries. Source only until migration, backend and frontend rollout gates pass. Eligibility and practice permissions are unchanged. See docs/SERVICES_COMMERCE_READINESS_20261101.md.

Parts quotation checkpoint (1 November 2026): parts-fitment v4 documents customer-owned requests, issued revisions, expiry/decline and guarded collection order acceptance. Payment remains separate from compatibility, final availability and collection readiness. Backend issue/acceptance, customer/admin request screens and original-order links are implemented; rollout and provider test-mode acceptance remain unverified. No practice permissions or feature flags were enabled.

Appointment display checkpoint (1 November 2026): customer booking summary distinguishes requested time from confirmed appointment and shows a Nigeria-time upcoming reminder only while status is CONFIRMED and the scheduled time is future. Existing request/reschedule/cancellation semantics, service-request v13 guidance, eligibility and semantic targets remain unchanged; no definition or flag activation is required for this presentation change.

1 November 2026 booking-label maintenance: presentation-only status casing and
progressive reference disclosure use existing booking contracts. service-request v13,
review requirements, semantic guide targets and server eligibility are unchanged;
no feature flag or tutorial permission changed.

Booking-label release checkpoint (1 November 2026): presentation source 36f4c51d
is published on apex/www. Four-width detail and reviewed state transitions passed
with synthetic hosted fixtures. service-request v13, role eligibility, guide targets
and transaction gates remain unchanged. This does not prove real operational acceptance.

2 November stock/workshop label checkpoint: presentation source 518dd13f published.
Existing guidance, semantic targets, eligibility and flags unchanged. Stock quantities,
payment distinctions and reviewed work-order milestones retain their contracts.
Nine hosted synthetic workflow checks passed; no production stock action occurred.

2 November 2026: Form clarity batch changes presentation only: invoice source references use existing disclosure/copy controls; known status labels are readable. Guide v13 semantic targets, eligibility, permissions and feature flags are unchanged. Hosted acceptance pending.

2 November: Form clarity published as dfd69bd1. Existing guide v13 targets, eligibility and flags preserved. Six final hosted interaction checks passed; see docs/FORM_CLARITY_RELEASE_20261102.md for evidence and acceptance limits.

2 November: Payment customer search uses existing authorised directory read contracts. No existing learning definition describes this filter field; no semantic guide target, role eligibility or policy changed. Payment review/approval instructions remain unchanged. Hosted acceptance pending.

2 November: Payment customer search published as c44d7d68. Existing guide v13 semantic targets and eligibility remain unchanged. Six final hosted journeys and four expanded-search accessibility/width checks passed; see docs/PAYMENT_CUSTOMER_SEARCH_RELEASE_20261102.md.

2 November 2026: Financial-policy guidance v4 adds verified Tax ID/CAC prerequisites and an explicit stop for unresolved identity/applicability. Existing eligibility and feature flags are unchanged. Published in runtime 59068ee4 after restricted learning tests and release verification; see docs/INVOICE_IDENTIFIER_SUPPORT_20261102.md.

2 November: Invoice-filter search and hidden-field correction retain existing directory permissions, invoice contracts, guide targets and eligibility. No tutorial definition describes these filter controls; no learning version or feature flag changes. Hidden source-field correction awaits hosted acceptance.

2 November: Invoice-filter recovery published in d9473ad9. All 26 held-candidate and four public-route synthetic regressions passed. Existing guide targets, eligibility, policy gates and permissions remain unchanged.

2 November: privacy-and-allie v2 replaces implementation terminology with plain-language reply records and scheduled cleanup. Deadlines, encryption, backup/provider caveats, public eligibility, policy version and guide targets remain unchanged. Existing privacy/retrieval guards are preserved. Source only; coordinated publication and rendered disclosure/navigation checks pending.

2 November: Privacy wording rendered acceptance passed on held production candidate 1ff4a13c at 320/1440 (two cases, zero AI writes). Backend guidance v2 publication and actual-domain checks remain pending; policy version, gates and eligibility are unchanged.

2 November: privacy-and-allie v2 is live in runtime 6f3cf203. Both public version-2 catalogues returned it; staff-only privacy-work remained 404. Four public 320/1440 disclosure/navigation fixtures passed with zero AI writes. Policy version, eligibility and activation gates are unchanged.

3 November: parts-fitment v10 follows the owner-approved automatic check path. Current approved suitability evidence plus reserved branch stock allows payment without a fresh human decision; unresolved fitment or supplier evidence needs staff review. Source only, no audience or live flag changes.

3 November customer review package: parts-fitment v11 adds the account/guest order suitability panel, explicit previous-purchase vehicle reuse, fresh checking and order-status refresh. Eligibility, public guide targets and permissions remain unchanged. Source only.

Parts-fitment v11 UI follow-up: supplier arrival estimates are visible before payment, with collection readiness kept separate. Internal sourcing references and technical approval provenance remain private; no eligibility or guide target changes.

3 November cart vehicle carry-through: parts-fitment v12 explains explicit vehicle choice on the cart item, quantity-edit preservation, replacement on a fresh add, current pre-payment checking and honest unresolved review. Source only; no audience, permission, guide-target or activation change.

3 November displayed-offer payment binding: parts-fitment v13 explains current-offer review, changed-offer refresh and original uncertain-request recovery. Account and guest payment creation carry the displayed review identity; this adds no fresh staff approval, customer screen, permission, audience, guide target or live activation. Source checks remain pending.

3 November booking integration: service-request v21 and restricted booking-confirmation v7 cover preserved original appointments, reasoned approval/withdrawal, saved estimates and explicit confirmed-arrival calendar export. Parts-fitment v14 adds changed-offer rechecking without retaining an earlier payment approval. Existing automatic eligibility, audiences, guide targets and permissions remain unchanged; these source changes do not activate booking or finance. Native isolated and production-browser acceptance for the combined source remain pending.

3 November integration correction: service-request v22 restores the independently enabled unpaid-booking explanation lost while merging older booking guidance. Tablet and both laptop navigation states are added to the browser acceptance suite; this does not enable a live capability.

3 November resource integration: service-request v24 clarifies recorded-start cancellation boundaries and skips missed short-notice reminders. Owner resource guidance remains draft; eligibility, guide targets and feature flags are unchanged. Native cancellation safeguards passed in the 116-case isolated run; the two new 320/1440px rendered refresh cases await exact-source hosted verification.

D06 resource-aware offer checkpoint (4 November): service-request v26 explains full-period people/equipment/shared-space checks, no reservation from listing, selected-offer revalidation, and continued preferred-time requests. Public eligibility and semantic guide targets are unchanged. Owner resource-plan guidance remains draft; flags and permissions are unchanged. See WORKSHOP_RESOURCE_AVAILABILITY_20261103.md for scope and verification.

3 November renewed overview: service-request v25 explains booked/default/recent vehicle priority, private cover photos and unchanged bookings. Eligibility, semantic targets, practice permissions and production flags are unchanged. Added response fields are optional for older clients/servers; publication remains gated.

Combined service-request v26 retains both the v25 overview vehicle-selection clarification and the resource-aware offer guidance; gates, targets and practice permissions are unchanged.

4 November calendar presentation: service-request v28 adds Month/Schedule navigation and Today in Lagos time, preserving own-record access and the rule that the calendar never offers or reserves new times. Eligibility, practice permissions, guide destinations and live flags are unchanged. The styling/focus changes do not grant new modal actions.

Combined 4 November source: service-request v29 retains both the v28 Month/Schedule calendar navigation and the D07 remaining-work estimate clarification. Existing twelve steps, eligibility and guide targets remain unchanged.

10 November2026: access-review v5 follows People / View person and the named identity header. It explicitly explains partial account-level and separately approved duty coverage. Existing access eligibility, pinned duties, independent approval rules and all feature flags remain unchanged. Local learning tests and the People acceptance checkpoint are tracked in the existing quality register.

13 November2026: access-review v6 explains the persistent Selected person bar and keyboard-accessible Overview return during long edits. Task groups use the current server-returned allowed actions; visible assignment sources include recorded start/end dates in Lagos time. Missing identity or partial access remains explicitly unavailable, not evidence of no access. Eligibility and feature flags are unchanged; current rendered evidence belongs to the People checkpoint in the quality register.

13 November2026: access-review v7 adds the new temporary-cover end requirement and explicit Africa/Lagos date entry independent of device time zone. Existing open-ended cover remains for review; the new request rule does not alter historical records or revocation. Eligibility, pinned duty meanings, independent approvals and feature flags are unchanged. The isolated HTTP and device-timezone browser checkpoints belong to the existing People coverage matrix and T02 ledger.

13 November2026: access-review v8 explains the explicit customer-to-staff and staff-to-administrator task choice, named current/proposed account-level review, cancellation of unused links, historical accepted status and uncertain-result reconciliation. Eligibility, MFA/password/session checks, delegation and all feature flags remain unchanged. Invitation fixture and source checks are recorded in the existing T02 quality checkpoint.

13 November2026: access-review v9 explains the scoped Change history view for existing audit readers, current-versus-recorded identity, missing earlier facts, preserved raw evidence and audited reads. The help gate and all feature flags remain unchanged; help grants no history permission. Managed workforce composition remains an explicit T03 follow-up, with no role or duty expansion.

13 November2026: access-review v10 explains current scoped Access reviews, explicit server-time ending windows, retained open-ended records, recorded versus active duties and Staff-only setup checks. Other access and protected owner/Admin baselines remain distinct. Reviews never revoke duties or send reminders. Existing help eligibility, guide permissions and feature flags remain unchanged. Isolated HTTP and rendered evidence is recorded in the T02 quality checkpoint.

14 November2026: access-review v11 distinguishes the normal Admin account workspace from explicit current authority to manage duties or open Access reviews. The matching client route no longer mistakes the Staff-only session indicator for an Admin permission. Eligibility, guide targets, v1/v2 duty definitions and all feature flags are unchanged. Candidate source and negative-access/rendered acceptance are tracked in the existing quality register; this entry does not claim publication or grant privileges.

### 17 December: block issuance of unclassified quotation drafts (unpublished)

Restricted financial-policy-work v10 explains the Accounts VAT classification
required before issuing an original or additional-work quotation. An older draft
with an unclassified line needs a catalogue review and a replacement draft.
The guide retains its finance-policy eligibility, route and publication controls.

### 18 December: provenance review candidate (unpublished)

Restricted financial-policy-work v11 explains the separate default-off provenance
workflow: one-record evidence verification, independent review capability plus
Finance branch scope, explicit rationale, immutable rejection/reversal history,
synthetic QA exclusion and management evidence/retention decisions. The existing
guide eligibility and publication controls remain unchanged; it does not grant
the provenance capability or link unauthorized users to a privileged action.
New workflow API/component evidence and pending database/hosted acceptance are
recorded in the Batch 2 candidate review and site completion tracker.

### 19 December — account-only purchasing and regression reconciliation

Public parts guidance follows authenticated account purchasing; retired guest
access must not be presented as a current purchase option. Internal guidance for
historical guest obligations remains necessary and does not grant guest access.
Financial-policy-work v11 remains restricted by its existing eligibility gate.
Three stale unit expectations were updated to v11 while retaining their invoice,
VAT, agreement and permission assertions; the provenance capability boundary is
explicitly asserted. No learning feature flag or review permission was enabled.
