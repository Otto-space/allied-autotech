# Refinement work and release evidence

## Staff routes and accounting handoff

| Task | Canonical workspace | Record to use |
|---|---|---|
| Workshop job | /admin/workforce/jobs | Job number and linked booking |
| Workshop booking | /admin/workforce/bookings | Booking reference and confirmed appointment |
| Finance review | /admin/workforce/finance | Allied payment number and the related order, booking or invoice reference |
| Delegated People management | /admin/workforce/access | Selected staff record and its verified delegation |

Account-level Admin and Super Admin retain their existing workspaces and role gates. The workforce entry accepts the People directory, approved detail routes and access reviews. Legacy People overview links remain usable.

For routine parts collection, verify payment and collection readiness on the order and follow its existing preparation and collection controls. For a supply issue, refund or cancellation, open the related case from the order. Use the existing review and approval flow before updating fulfilment. Vehicle enquiries and inspection requests follow the published enquiry process.

Allied AutoTech records operational history, issued invoices, deposit evidence and the source references used to match accounting entries. Zoho Books handles the workshop accounting settlement. Match the Allied payment and related invoice or booking reference before applying a Zoho balance. A customer booking or payment record alone does not constitute Zoho settlement evidence. The financial policy owner still needs to settle gross/VAT treatment, deduplication and exception ownership before changing the accounting workflow or enabling automation.

## Engineering evidence

| Historical GitHub Actions run | Job elapsed | Recorded outcome |
|---|---:|---|
| [Frontend release 44951262603](https://github.com/Otto-space/allied-autotech/actions/runs/44951262603) | 48m 19s | Production runtime matrix failed. The completion tracker records a Home fixture teardown case. |
| [Backend database safety 43506686051](https://github.com/Otto-space/allied-autotech/actions/runs/43506686051) | 8m 03s | Database contract job passed. |

Elapsed values use job start and completion timestamps and exclude queue delay. The frontend full production runtime step took 37m 07s. Five focused preliminary steps took 3m 36s in total, including sidebar focus, calendar/search, media, order sourcing and Parts. Their overlap with the full matrix is intentional in part. The preliminary sidebar and WebKit steps repeat targeted scenarios three times and stop on a failure. The wider matrix validates more combinations and retains separate runtime evidence. Keep both until an equivalent engine, viewport, repeat count and early-failure signal are demonstrated. The restored sidebar preflight targets the current rail-to-drawer focus regression.

| Worker responsibility | Recovery boundary and evidence |
|---|---|
| Webhook retry | Existing retry worker reprocesses pending provider callbacks. Preserve attempt and disposition records. |
| Reconciliation | Polling and due-run scheduling compare recorded payments with provider outcomes. Preserve cursor and completion boundaries. |
| Operational alerts | Operational scan and alert delivery track service conditions. A named staging responder still needs to acknowledge a permitted test alert. |
| Media cleanup | Cleans expired media under its existing retention and ownership rules. Preserve separate media verification. |

The named workers run in the general worker runtime under distinct tasks. There is no measured benefit supporting a merge of those tasks. Database migration replay, permission checks and provider regressions remain independent gates.

## Hosted acceptance still open

Production remains on hold. Written owner financial approval and an effective date, cancellation capacity/audit/provider evidence, Zoho duplicate-reference evidence, hosted role and private-document checks, an alert acknowledgement, and the hosted QA-09 retest still require an approved environment or owner action. This branch was built and tested locally.
