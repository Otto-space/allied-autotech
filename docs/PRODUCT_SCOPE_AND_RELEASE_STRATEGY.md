# Allied AutoTech — Product scope and controlled release strategy

Decision: 8 December 2026. Scope 2 is the selected production target, as agreed by the technical project coordinator. This decision does not substitute for business-owner approval of financial policies, provider activation or data processing.

## Governing principle

Integrate broadly. Release selectively. Simplify aggressively. Expand gradually.

Source integration, production deployment and feature activation are distinct decisions. Preserve developed source and history, but expose only approved, verified capabilities. Do not delay a viable Scope 2 release for optional future features. Do not remove working security, financial integrity, audit, accessibility or data protection controls in the name of simplification.

## Release scopes

| Scope | Purpose | Release treatment |
| --- | --- | --- |
| 1 | Essential business platform | Included in Scope 2 |
| 2 | Complete practical business operations | Selected production target |
| 3 | Advanced operations and automation | Deferred, independent releases |
| 4 | Full automotive ecosystem | Long-term expansion |

### Scope 1 — Essential business platform

Public website, service catalogue, workshop booking requests, vehicle listings and enquiries, inspection requests, spare parts catalogue, essential customer accounts and staff administration.

### Scope 2 — Complete practical business operations

Scope 1 plus Premium Midnight dashboards, quotations, staff-confirmed appointments, approved 20% booking deposits, customer invoice visibility, Zoho Books balance handoff, approved spare parts purchasing and workshop collection, essential workforce management, notifications, Customer Care and operational reporting. Availability remains subject to existing business approvals and acceptance evidence. Do not enable a gated payment or purchasing capability merely because it is listed here.

### Scope 3 — Advanced operations and automation

Preserve but defer advanced workshop resource optimization, WhatsApp automated vehicle intake, Google Drive bulk imports, sophisticated procurement and inventory automation, advanced Allie/live support/learning capabilities, enhanced analytics and automation until independently justified, approved and verified. Do not disable existing approved operational capabilities indiscriminately; establish the current production baseline and dependencies first.

### Scope 4 — Full automotive ecosystem

Mobile companion application, paid vehicle reservations, online vehicle transactions, automated vehicle agreements and handovers, delivery logistics and tracking, enterprise-scale analytics and further integrations. Preserve independently; do not make these launch prerequisites.

## Engineering priorities

### Account-only purchasing decision — 19 December 2026

New parts purchases and purchasing quotations require an authenticated customer
account and server-verified ownership. Guest purchase entry points are retired,
including direct guest API calls. Public browsing, vehicle enquiries and service
enquiries remain available under their existing release gates. Preserve historical
guest financial records, audit and internal settlement/refund/reconciliation;
retirement is not authority to delete records or abandon existing obligations.
Deferred source is not an active product entitlement. This decision does not
activate checkout, live providers or external accounting integration.

P1 production readiness; P2 shared design and Premium Midnight dashboards; P3 public experience; P4 customer experience; P5 internal operations; P6 workflow simplification; P7 engineering optimization. These are backlog categories, not a mandate to finish all possible work before release. Complete only Scope 2 blockers and essential refinements for the initial release. Preserve approved Midnight design: charcoal rail, midnight header and overlay, 60px header, 80px desktop rail, 288px overlay, 1024px breakpoint, visible label Admin rather than Administration. Preserve routes and permissions.

## Scope register and acceptance

For each relevant capability, record its scope, current production availability, intended release availability, business owner approval, routes and permissions, feature flags or other server-side enforcement, dependencies, data/migration impact, evidence, and remaining acceptance work. Classify as KEEP, IMPROVE, SIMPLIFY, CONSOLIDATE, DEFER or REMOVAL CANDIDATE. A removal candidate is not authority to delete source or data. Verify deferred capabilities are inaccessible through direct API requests as well as navigation where appropriate. Use existing controls before adding abstractions. Do not duplicate Zoho Books unnecessarily.

## Execution order

1. Resolve current PR #163 failures and establish a signed integration baseline; do not merge merely because CI passes.
2. Establish the Scope 2 feature register and explicit release boundaries.
3. Reconcile only genuinely missing relevant historical implementations; preserve deferred work and recovery evidence.
4. Complete essential Scope 2 refinements and verify deferred feature isolation.
5. Verify production infrastructure, actual database ledger and backup/restore readiness, financial approval and provider settings.
6. Validate the exact candidate on staging with focused business-critical acceptance; reuse valid evidence and run required CI.
7. Merge and deploy through the existing guarded release workflow, with immutable artifacts, verified backup, reviewed migrations, backend readiness and controlled frontend promotion. Confirm automatic deployment behavior before merging.
8. Verify production journeys and rollback readiness; then retire confirmed obsolete branches and worktrees safely, preserving mobile and future development.
9. Observe real usage and release Scope 3 and Scope 4 capabilities in bounded, independently approved increments.

## Non-negotiable safeguards

Follow AGENTS.md, database safety, integration release workflow, site completion tracker and UI quality register. Keep signed commits, exact-SHA evidence, restricted credentials, migration integrity, backups, security and authorization, and rollback procedures. No blind cherry-picks, speculative architecture, unnecessary dependencies, repeated successful checks without an evidence gap, or premature branch deletion. No bypass of required checks. Keep existing provider flags and financial settings unchanged unless an exact change is separately reviewed and authorized. A passing CI or merged commit does not establish live provider acceptance.
