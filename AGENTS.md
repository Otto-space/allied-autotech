# Repository rules

Make every change professional, complete and reviewable.

## Product scope and controlled release

Follow `docs/PRODUCT_SCOPE_AND_RELEASE_STRATEGY.md`. Scope 2 is the selected
production target. Preserve deferred source; do not activate Scope 3 or 4
capabilities without separate approval and acceptance. Apply P1-P7 to the
selected release scope, not as a requirement to complete every future feature.
Preserve all existing security, database, financial and release safeguards.

## Owner-approved integration and release workflow

The owner approved this standing workflow on 28 October 2026. Finish changes in
bounded, verified batches; reconcile them with current production and merge to
`master` without losing other work. Required GitHub checks must pass for the exact
`master` commit before production publication. Follow
`backend/docs/integration-release-workflow.md` for release and branch retirement.
Preserve database, permission, business-policy and disk safeguards. A release
request does not authorise unverified migrations or enabling gated capabilities.

## Owner's local disk reserve

Keep at least 30 GiB free on C:. Before a build, dependency install, Docker
pull/build/test, substantial download/worktree/write, run
`powershell -NoProfile -File C:/Users/PC/.codex/scripts/assert-disk-space.ps1`.
Require at least 35 GiB before ordinary growth operations (30 GiB reserve plus
5 GiB anticipated growth). If the shared script is absent or still uses the old
reserve, also enforce the 30/35 GiB thresholds directly; never rely on the
outdated lower threshold. Justify any operation-specific
`-ExpectedGrowthGiB` without reducing the reserve. Stop a failed operation,
review safe cleanup, reuse dependencies and preserve other tasks' resources.
Recheck between large stages and at completion. This is a preflight, not an OS quota.

## Database safety — mandatory

- Preserve existing application data. Never reset, drop, truncate, recreate, or restore
  over an application, shared, staging, or production database to fix errors or tests.
  Never use `prisma db push`, `prisma migrate reset`, `prisma migrate dev`, or an
  unreviewed `db execute` against these databases.
- Confirm the actual host, port, database and environment before any database write.
  Do not print passwords, connection strings, backup contents or customer records.
- Treat schema changes as incomplete until a forward migration is committed alongside
  the schema, the client is regenerated, an empty isolated migration replay passes,
  and the target passes `npm run db:check`. Never edit or delete applied migrations.
- Use `npm run db:migrate` to apply reviewed pending migrations. This command must
  verify migration history and create/verify a fresh backup before applying changes.
  Do not bypass its checks or turn startup into automatic migration/repair.
- Stop on drift, failed migrations, changed checksums, a wrong target, failed backup,
  or failed verification. Diagnose and use a reviewed forward fix. Do not mark a
  migration applied/rolled back merely to silence an error.
- Use expand-and-contract changes: add compatible fields first, preserve old data,
  migrate/backfill explicitly and verify it, then retire old fields only through a
  separately approved data-preservation plan. Destructive maintenance requires an
  explicit user instruction for the exact target and operation, a verified backup,
  a successful restore rehearsal and a reviewed recovery plan.
- Run database tests only on newly created, isolated `_test` or `_ci` databases.
  Never repoint tests to the application database or delete real data for assertions.
- Application/worker credentials must not own the database/tables or have schema
  modification, TRUNCATE, superuser or role-creation privileges. Keep migration and
  backup credentials separate. Do not change existing grants without reviewing impact.
- Before any shared/production rollout, verify automated encrypted off-device backups,
  retention, point-in-time recovery where supported, and a successful restore rehearsal
  into a separate database. A local dump or a readable archive index alone does not
  prove recoverability or constitute an off-device backup.
- Preserve these safeguards in Docker, release scripts and direct runtime entrypoints.
  Report exactly which safety checks and restore tests ran; never promise zero risk.

See `backend/docs/database-safety.md` for the supported workflow.

## Site completion continuity

For ongoing site-completion work, read `backend/docs/site-completion-tracker.md`
first. Maintain its current item, evidence, outstanding decisions and constraints.
Work through items individually; do not repeat settled approvals or treat an
optional feature as a launch requirement. Check the recorded release worktree and
current deployment before choosing source for a change.

## Local Docker disk hygiene — mandatory

- Preserve the owner's minimum 30 GiB free-space reserve on C: across all linked
  worktrees. Before substantial writes, run the shared read-only preflight at
  `C:/Users/PC/.codex/scripts/assert-disk-space.ps1` where available and enforce
  at least 35 GiB free (5 GiB growth above the reserve) even if that script is
  absent or outdated. Budget larger operations explicitly
  and stop on failure. Reuse existing worktrees and dependencies where suitable.
- Before Docker builds/tests and at task completion, follow
  `backend/docs/docker-disk-hygiene.md`. This applies across linked worktrees.
- Reuse verified suitable images and warm caches. Do not create duplicate builds,
  throwaway builders, image archives or persistent test resources without a need.
- Remove task-created temporary resources and confirmed superseded local images
  and stale build caches when their purpose is finished. First verify container
  references, current/pending releases, rollback requirements and other worktrees.
- Age, dangling status, or "unused" alone never proves an image/cache unnecessary.
  Keep useful current/rollback/base/tool images, recent reusable caches and resources
  belonging to another active task. If usefulness is uncertain, retain and report it.
- No blanket `docker system prune -a`, broad image/container/volume pruning, forced
  image removal, Docker factory reset, or manual Docker/WSL disk deletion. Database
  volumes, backups and application data are outside routine cleanup authority.
- Use explicit reviewed targets and native Docker cleanup, recheck them immediately
  before deletion, and report measured before/after space plus what was retained.
- Follow the local-artifact section in the same document for generated worktree
  builds and temporary editor/test profiles. Avoid full extension/profile copies;
  preserve source, uncommitted work, history, secrets, data and useful current caches.

## Master frontend refinement directive — 9 December 2026

For every relevant frontend task, read
`frontend/docs/Allied_AutoTech_Frontend_Master_Directive.md` completely. It is
the standing master directive for the entire frontend refinement programme,
not a one-off styling request. Its 30 sections govern discovery, route and
state inventory, design systems, role journeys, implementation, verification
and final refinement. Retain earlier quality records and use their evidence;
where visual instructions conflict, this newer directive takes precedence.

- Mandatory dashboard sidebar `#101419` and dashboard header `#FFFFFF` across
  applicable roles, routes and breakpoints. Derive supporting semantic tokens
  with measured contrast; use brand red strategically. Previous Midnight
  header/sidebar colours are superseded, not the accepted geometry or work.
- Preserve the approved 1024px desktop sidebar breakpoint, existing 60/80/288
  shell geometry where applicable, accessible mobile drawer and concise Admin
  naming. Reconsider geometry only with verified evidence and recorded rationale.
- Audit every relevant route, layout, component, role, permission, interaction
  state and journey. Use actual rendered evidence when available; maintain the
  existing quality register, site completion tracker and P1–P7 package status.
  Keep mocked, source-only, hosted and accessibility evidence distinct.
- Prioritize shared root causes, semantic tokens, readable UX writing,
  accessible authentication/recovery, forms, tables, trackers, notifications,
  background update stability and responsive workflows. Target WCAG 2.2 AA;
  measure actual contrast and touch targets; never weaken regression assertions.
- Integrate broadly. Release selectively. Simplify aggressively. Expand gradually.
  Scope 2 remains the selected release scope; deferred features stay gated.
  Preserve approved business truth, 20% deposit on approved quotations, Zoho
  balance settlement, backend permissions and request-versus-confirmed semantics.
- Work autonomously in bounded, verified batches. Reuse accepted evidence, run
  relevant checks rather than redundant suites, and document blocked or untested
  work. Do not treat the master directive as permission to publish, activate
  providers, change production data or bypass exact-release acceptance.
- Keep the current signed production candidate and verified backend images
  frozen while developing the new refinement programme in separate source.
  Reconcile through the approved integration workflow after release acceptance;
  do not silently reset previously accepted P1–P7 work or expand release scope.

## Standing UI and UX quality responsibility

Read `frontend/docs/Allied_AutoTech_Continuous_UI_UX_Codex_Prompt.md` completely
and use `frontend/docs/UI_UX_QUALITY_REGISTER.md` for current scope and evidence.
Own frontend, interaction, accessibility and product quality in future relevant
tasks. Work in finite, reviewable cycles: reproduce the highest-impact verified
journey problem, preserve business truth and permissions, improve existing
components, verify rendered interactions and relevant states, and update coverage
and the prioritized backlog. Use WCAG 2.2 AA as the target; distinguish automated,
manual, mocked and hosted evidence and mark inaccessible/untested states explicitly.
Preserve working functionality, approved brand/policy and unrelated edits. Do not
invent data, expand transactions, redesign good interfaces without evidence, or
treat this directive as independent authority for publication or real transactions.

For dashboard and managed-workforce work, follow the per-page index and state
coverage in the quality register and `frontend/tests/quality/dashboard-pages.txt`.
Keep source-only, launch-restricted, mocked and real acceptance distinct.

## Design references, truthful content and complete delivery

Expose only current authorized sections, records, fields and actions. Compose
account/job workspaces around permitted tasks; media-only duties must never imply
general administration. Follow the existing UI/content rules and quality ledger.

Before changing a page, read its project rules, understand its real purpose,
information and working behaviour, and inspect the approved visual reference.
Match the reference closely using Allied's branding, approved facts and existing
permitted features. Never publish sample values, invented claims or unsupported
controls. Use everyday language and preserve accessibility, account separation,
security and working journeys. Apply `docs/UI_UX_AND_CONTENT_RULES.md` and record
scope, visual departures and evidence in `frontend/docs/UI_UX_QUALITY_REGISTER.md`
and `backend/docs/site-completion-tracker.md`.
Only current authorised sections, records, fields and actions may be exposed.
Account/job workspaces must support their actual tasks; media-only duties never
grant general administration. Follow the established access and quality records.

Finish and check one coherent page group at a time. For the owner-approved design
implementation, publish each completed, verified group through the existing
release process and check it live before proceeding. Never publish a broken or
partially verified group, skip required checks or claim untested work passed.
Record published results and remaining limits in those existing records. This is
a working instruction, not an automatic enforcement mechanism.

## Help, Learn & Practice maintenance

When a covered workflow, permission, policy or semantic guide target changes, update
the versioned backend learning definitions, eligibility checks and acceptance tests,
and the content/checkpoint records in `docs/help-learn/` (relative to repository root).
Keep restricted content server-side, practice in memory, and all feature flags off
until a separately reviewed publication. Never make tutorials grant permissions.

## Efficient delivery and customer language

Follow `docs/UI_UX_AND_CONTENT_RULES.md` and `docs/DELIVERY_AND_VERIFICATION.md`
for shared design, plain customer language, focused verification and bounded
one-hour work packages. Preserve unrelated instructions and report unverified
requirements explicitly. These documents guide work; they are not enforcement
mechanisms. Current task-specific deployment and capability instructions take
precedence over the standing release workflow.
