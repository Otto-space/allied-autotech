# Production CI regression repair — 2 December 2026

Candidate parent: `580ba76baca5da7b83989cec890865d936eecdab` (PR #159).
Production release: draft PR #158. Original frontend run: 46867973719, job 143414285220.

## Findings and candidate changes

- Three navigation failures: the approved active red gradient replaced the old solid red. Assert the actual gradient before hover, on hover and on keyboard focus, white text, contrast at both gradient stops and an inactive item distinction. Preserve the existing focus assertion.
- Customer attention at 390px: the trace fails on View enquiry. The compiled mobile stylesheet places support after the dashboard in normal flow. Separate rectangle reads can span focus-triggered scroll; sample all geometry atomically and require actual focus, a 44px target, viewport containment, no overlap and pointer hit-testing. This is a candidate diagnosis, not proof that no runtime defect exists.
- Shared shell at 1024px: the test tried Collapse sidebar below the 1200px desktop breakpoint. Exercise the drawer instead, retaining focus trapping and recovery. Verify in-flow support on narrow dashboards and fixed support on wide dashboards; public dock remains fixed. Add 375px and 1440px coverage.

## Acceptance gates

- [x] Inspect failed CI log, compiled CSS and recorded Playwright actions.
- [ ] Apply candidate against exact parent and confirm formatting, lint and typecheck.
- [ ] Run focused browser coverage, inspect captures and repair any remaining genuine defects.
- [ ] Run full frontend CI on exact signed candidate; verify database-contract, secrets and Vercel checks.
- [ ] Record hosted acceptance, production migration compatibility, backup/rollback and payment/legal approvals separately.

No runtime security or backend business behavior changed by this candidate. No production merge, deployment, activation or branch cleanup is authorized by this record.


### 2 December 2026 - Local production regression acceptance

All 68 focused Microsoft Edge browser tests passed against the final
production build. The five originally reported CI failures are resolved
in local focused testing. Browser CSS diagnostics established that the
active navigation background shorthand was resetting the premium gradient.
The competing declarations were consolidated while retaining the solid
fallback, white text, active indicator and keyboard focus treatment.

Full exact-head GitHub CI, hosted acceptance, independent standalone
packaging, production database readiness and business approval remain
required. No production deployment or live payment activation is claimed.
