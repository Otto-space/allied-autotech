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
