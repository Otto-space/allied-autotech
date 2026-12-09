# Allied AutoTech authentication modernization

Status: rebuilding and validating an isolated staging candidate (1 December 2026).

## Product goal

Provide a clear, compact and accessible account experience for sign-in,
registration, email verification, password recovery, MFA and account recovery.
Preserve secure, server-enforced authorization and existing session protections.

## Design commitments

- Use restrained brand accents, one relevant photograph where it adds meaning,
  clear labels and minimum 44px touch targets.
- Keep the primary next step obvious after registration, verification and
  password-recovery requests.
- Keep ordinary MFA verification short; disclose authenticator replacement as
  an explicit recovery path. Do not silently bypass MFA or provision new factors.
- Preserve keyboard focus, readable error feedback, mobile reflow and reduced
  motion. Never display sensitive tokens in URLs, logs or unnecessary messages.
- Keep customer, staff and administrative permissions and integrations intact.

## Delivery sequence

1. Restore the lost local UI changes against staging `db8c5ef7`.
2. Validate formatting, TypeScript and targeted browser tests where available.
3. Inspect rendered mobile and desktop authentication journeys on preview.
4. Review security-sensitive flows and copy with the backend owner.
5. Prepare an isolated, verified signed release only after explicit approval.

## Acceptance gates

- [ ] Focused authentication tests pass on the rebuilt candidate.
- [x] Production frontend build passes on an isolated clean-dependency checkout.
- [ ] Browser checks cover 320px, 390px, 768px and 1440px and a short viewport.
- [ ] MFA, verification and recovery flows have no regressions or unsafe shortcuts.
- [ ] The final patch applies to the exact staging head at release time.
- [ ] No unrelated files, backend behavior, commits or deployments are included.

The earlier 21-file patch was lost before release. This goal does not claim the
reconstruction is byte-for-byte identical to that candidate or verified.

### 1 December 2026 — mobile sign-in follow-up

- The deployed staging sign-in was observed at 390x844: its editorial photograph
  was completely hidden, although its form had no horizontal overflow.
- A source-only refinement shows a compact static photograph at 390x844 and
  768x1024, leaving it hidden on short screens and narrow zoom equivalents.
- Targeted Prettier, TypeScript, production build, and 25 login/MFA unit tests
  passed. Focused Playwright could not start: the host Chromium wrapper points
  to a nonexistent browser binary. The changed mobile layout is not visually
  accepted, and its two new browser assertions remain unexecuted.
- The authentication footer currently has Privacy Policy and Help Centre but no
  public Terms of Use route; do not invent legal terms for a cosmetic link.

### MFA first-factor guidance follow-up

- The normal challenge previously exposed "Check first-factor setup" even when
  users were returning to verify an existing method. It is now behind a native
  "Setting up MFA for the first time?" disclosure, reducing competing actions.
- The backend's checks for linked methods, verification, setup eligibility and
  recovery remain unchanged; the button still requires explicit activation.
- Tests now open the disclosure before exercising first-factor setup, and a new
  assertion checks that expanding it does not send a request by itself.
- Focused browser verification of the new keyboard and mobile states is pending.

### 1 December 2026 — plain-language legal navigation

- Drafted separate public Terms of Use (website/accounts) and Terms & Conditions
  (services, parts and vehicle enquiries) using recorded business decisions.
- Linked both from authentication and public footers; registration links to the
  terms without adding an unsupported acceptance gate. Added both routes to the
  public sitemap and a focused sitemap assertion.
- Avoided inventing refund cutoffs, payment approvals, paid reservations,
  warranties or dispute restrictions. The pages describe currently gated online
  checkout and preserve statutory consumer rights.
- **Required before publication:** business/legal owner review of all terms,
  confirmation of current capability gates and controlled policy consistency.
  No legal sign-off or staging acceptance has been claimed.

### 1 December 2026 — focused release follow-up

- Remote staging still points to the verified patch base, db8c5ef7; no remote
  changes were integrated or overwritten.
- Four focused unit files passed all 37 tests (MFA, email verification,
  password reset and sitemap); TypeScript, targeted ESLint and Prettier passed.
- Added nine legal-route/browser checks to the existing account-design CI
  project (320/375/768/1440 responsive and accessibility cases, plus registration
  links). Playwright lists all nine successfully, but execution and visual
  approval remain pending because the Linux Chromium binary is unavailable.
- Continue with complete browser acceptance for sign-in, registration,
  verification, recovery, MFA, then owner legal review. Keep release isolated.

### 2 December 2026 — visual redesign candidate

- PR #156 was merged into staging at `fead8364`; the owner did not accept the
  visual result. Functional pass counts do not constitute design acceptance.
- Replace the shared shell stylesheet with a consistent editorial layout,
  existing automotive imagery, natural document scrolling and clear controls.
- Preserve existing authentication handlers, security checks and legal routes.
- Capture desktop, tablet and phone evidence and run all existing functional
  regressions before release. Candidate visual approval remains pending.
- Deliver one consolidated patch; promote integrated staging only after all
  release gates and owner approval. Retire branches only after release audit.

### 2 December 2026 â€” responsive and fixture acceptance follow-up

- Connected GitHub confirmed PR #156 merged and integrated staging still at
  `fead8364d66a3742fe27c0b8120d1642a6ff2a0e`.
- Saved failure screenshots and traces showed that the mobile photograph and
  caption preceded the form and displaced email resend, security-key setup and
  invitation retry. On narrow screens the form now comes first. The photograph
  follows the form and verification/MFA omit the decorative icon on narrow
  screens. The wide two-column composition and document scrolling are retained.
- The recovery test now waits for the availability provider to subscribe after
  hydration. The complementary landmark and recovery assertions still apply.
- The old local build pointed its proxy at port 5000. Build the localhost candidate
  with `BACKEND_ORIGIN=http://127.0.0.1:5024` and verify the rewrite destination in
  `.next/routes-manifest.json` before starting the runtime suite.
- Local Edge: 169/170 on the first matrix, including all 11 prior failures. The remaining reset outage test exposed the same hydration race. Both outage cases passed after applying the shared fix. Four additional viewport capture cases passed.
- Hosted staging still serves the previous sign-in composition. A fresh Edge
  session reached the staging access prompt. Authorized hosted role journeys,
  owner visual approval and signed feature-head CI remain release gates.
- Keep dashboard work in its existing worktree. Continue through dashboard
  acceptance, workshop and bookings, payments and invoices, full site audit,
  production integration and verification, then audited branch retirement.

### 2 December 2026 - hosted authentication acceptance in progress

- PR #157 was squash-merged as 3926c7edf399c195b4e0c284fc8ebcdeb728440f and the staging alias serves the ready deployment.
- In Edge, reviewed the public sign-in, registration, password recovery, reset, email verification, MFA and invitation entry states. Verification switched to the resend form. Registration briefly showed unavailable during loading and was enabled on a later settled visit.
- The owner completed MFA for an authorized work account. The success state confirmed verification, and the owner activated the continuation to /admin/security. The resulting account security page rendered. No account security settings were changed.
- Hosted 320/375/768/1440 viewport acceptance, completed recovery/verification journeys and staff invitation acceptance remain open. The owner reports that no disposable test invitation is available.
- The feature commit secret guard and database safety checks passed. Frontend release checks remain in progress. The staging merge is a squash commit, so exact staging-commit checks remain a separate acceptance item.

### 2 December 2026 - owner-directed change of priority

The owner directed us to skip the remaining hosted authentication viewport,
recovery, verification and invitation walkthroughs and stop waiting for
authentication frontend and exact staging-commit CI in this work cycle. Those
checks remain unverified; move to the dashboard roadmap. Production release
requirements continue to be governed by the project's release process.
