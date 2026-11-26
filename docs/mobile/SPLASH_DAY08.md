# Splash restoration and fade — local review, 26 November 2026

This section supersedes the historical two-second/static handoff below.

## Cause and implementation

The previous coordinator presented a one-time root-mount splash, with a 2000ms
gate and an immediate handoff. Expo Go resuming its mounted application did not
mount that splash again. Expo Go also cannot reproduce the standalone native
splash reliably; the React Native presentation is therefore the visible contract.

The approved red background and existing white emblem are unchanged. A persistent
absolute overlay now covers the mounted destination. Its visible timer starts only
after layout, logo loading, native dismissal and paint confirmation. It holds for
at least 3000ms and waits longer for session resolution, destination layout, fonts
and onboarding photograph readiness. Status-bar layout settles under the opaque
cover before a 400ms opacity fade. Reduced motion preserves the hold and reveals
without animation. Background-to-active starts a new visible cycle; ordinary
in-app navigation does not. Native dismissal is not repeated on foreground cycles.

Existing onboarding completion/error routing chooses the destination underneath;
neither a null session nor completed onboarding grants authentication. Preview
step selection remains read-only and supports screen 02. Session, font and image
failures become recoverable startup errors rather than silent Home redirects.
The D04 session stub still returns null: real authenticated routing cannot be
accepted until its separately designed server-verified implementation exists.

During rendered regression testing, duplicate numeric sibling keys caused an Expo
error toast to intercept navigation. Distinct prefixed keys correct this, with
console-error assertions added to prevent recurrence.

## Task files and verification

Source: `apps/mobile/app/_layout.tsx`; `src/features/splash/BootStartup.tsx`,
`AnimatedSplash.tsx`, `useBootGate.ts`, new `StartupReadiness.tsx`;
`src/features/onboarding/LaunchIntroduction.tsx`, `OnboardingScreen.tsx`;
`src/design/typography/index.tsx` (font-error status only). Source paths after the
first are relative to `apps/mobile`. Onboarding styles, copy, photographs, controls,
navigation-bar helper, native splash configuration and approved emblem unchanged.

Tests: `tests/unit/boot-gate.test.tsx`, `tests/unit/splash.test.tsx` and
`scripts/check-splash-web.cjs`. Documentation: this report and the existing frontend
quality register. New evidence uses `apps/mobile/evidence/splash-fade-*` names;
historical Day 08 splash evidence is preserved.

Commands from `apps/mobile`:

```powershell
node node_modules/jest/bin/jest.js --runInBand --silent
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js app/_layout.tsx src/features/splash src/features/onboarding/OnboardingScreen.tsx src/features/onboarding/LaunchIntroduction.tsx src/design/typography/index.tsx tests/unit/boot-gate.test.tsx tests/unit/splash.test.tsx scripts/check-splash-web.cjs --max-warnings=0
node node_modules/prettier/bin/prettier.cjs --check app/_layout.tsx src/features/splash src/features/onboarding/OnboardingScreen.tsx src/features/onboarding/LaunchIntroduction.tsx src/design/typography/index.tsx tests/unit/boot-gate.test.tsx tests/unit/splash.test.tsx scripts/check-splash-web.cjs
node scripts/check-onboarding-web.cjs
node scripts/check-onboarding-refinement.cjs
node scripts/check-onboarding-02-web.cjs
$env:ONBOARDING_PREVIEW_URL='http://localhost:8086'
node scripts/check-splash-web.cjs
$env:ONBOARDING_PREVIEW_URL='http://localhost:8090'
$env:SPLASH_PREVIEW_ONLY='1'
node scripts/check-splash-web.cjs
```

Jest: 17 suites / 118 tests passed. TypeScript and scoped ESLint: exit 0, no
diagnostics. Prettier: all matched files use Prettier code style. Existing storage
browser journeys pass, including completion/restart, read/retry, write/retry and
malformed preference preservation. Five screen-1 and seven screen-2 responsive
browser cases pass. Fake timers cover delayed readiness, rejected checks/retry,
foreground replay, minimum hold, exact fade completion and reduced motion.

Edge rendered timings (ms hold / fade): first launch 3316 / 400; completed returning
user 3280 / 400; reduced motion 3247 / 0; delayed photo 4764 / 400; storage failure
3256 / 400; preview 02 3356 / 400. Intermediate opacity was observed in animated
cases; no incorrect destination appeared during fade, no page/React console
errors occurred, and saved preferences were preserved. API calls were blocked in
these browser fixtures; they do not prove authenticated server behaviour.

Disk preflight: 28.23 GiB before, 28.17 GiB at completion (25 GiB required). No
dependencies installed, Docker used, backend/database/auth/payment systems changed,
or Git staging/commit/push/deployment performed. Other dirty files were retained.

Physical Android Expo Go cold-start/resume, native-driver fade, system navigation,
safe-area and no-white-flash acceptance remain pending owner testing. iOS is
unverified. Web screenshots and traces are browser evidence only. Standalone native
splash handoff must additionally be checked in a release build; see the official
SDK 58 splash-screen documentation. Next action: owner tests cold opening and
background/resume on the physical phone, including preview step 02.

---

# Historical Day 08 splash package — local review, 25 November 2026

The inspection was presented before editing, then the owner approved the splash
dependency and implementation. Branch: `feat/mobile-scaffold`. Preserve the
pre-existing onboarding, assets, tests, backend migration-readiness work and other
untracked files. No Git refs or staging area were changed.

## Implementation and assets

- Native splash plugin and app background use `#D71920`. Installed
  `expo-splash-screen` 58.0.14 under the SDK-compatible `~58.0.13` range.
  Required transitive updates: `@expo/config-plugins` 58.0.13,
  `@expo/image-utils` 0.12.7, `@expo/plist` 0.10.2 and
  `@expo/require-utils` 58.0.6. No other new dependency was added. Install scripts
  were disabled. The initial sandbox registry request failed; the approved retry
  with network access succeeded: `added 1 package, and changed 4 packages in 17s`.
  npm warned that the installed Node 26.13.0 differs from the declared Node 24.x.
  No Node/engine configuration was changed.
- `assets/brand/splash-icon.png` is a byte-for-byte copy of the supplied
  `C:/Users/HP/Downloads/splash-icon.png`, 1024×1024, transparent corners.
  SHA256: `68fee5a4340af103601369c85cbce5d7eeeef14a202fd41e5103ec1ee7cb9640`.
  Neither recoloured nor generated. The icon has transparent padding: a square
  Image box 25% of viewport width gives an opaque emblem approximately 15% wide.
  The native plugin uses a 100dp image box; tablet native-to-JS size continuity
  remains part of native acceptance.
- `AnimatedSplash` is a static red, safe-area-aware surface, with the centred
  emblem labelled “Allied AutoTech”. No text, wordmark, buttons, gradient or
  motion appears during normal splash operation. Existing design tokens are reused.
- `useBootGate` starts its 2000ms minimum at first committed mount. A ref preserves
  that start across effect replay/rerenders; retry does not restart it. Both the
  timer and successful session-check promise must finish. A slow promise extends
  the splash. A rejection yields a startup error and Retry; it never becomes a
  successful signed-out or completed state.
- The `TODO D04` production `getStoredSession()` stub returns null. The injected
  non-null test result yields a tabs *intent* only. No token or session storage
  model exists, and no non-null production path is enabled. Server-verified
  session/role routing is required before D04 replaces the stub. No permission is
  inferred from a token or other non-null value.
- `BootStartup` holds native splash at module load and releases it after the red
  React Native view lays out and the image loads. Customer navigation/providers
  remain unmounted until the boot check, minimum and handoff finish. The existing
  configuration-error path remains fail-closed and can release the native cover.
- No new `/` or duplicate onboarding route was created. Splash is not a history
  entry. The existing first-launch Home gate replaces to `/onboarding`; completed
  signed-out users keep their existing tabs destination. Existing direct public
  deep links and onboarding preference/error semantics remain unchanged. All
  prior onboarding visual components, source photos and typography are preserved.

## Exact verification commands and evidence

Run from `apps/mobile` using the existing installed Node CLIs:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js . --max-warnings=0
node node_modules/jest/bin/jest.js --runInBand --silent
node node_modules/prettier/bin/prettier.cjs --check app.json app/_layout.tsx src/features/splash tests/unit/boot-gate.test.tsx tests/unit/splash.test.tsx scripts/check-splash-web.cjs
node node_modules/expo/bin/cli config --type public --json
$env:ONBOARDING_PREVIEW_URL='http://localhost:8086'
node scripts/check-splash-web.cjs
node scripts/check-onboarding-web.cjs
```

TypeScript and ESLint exit 0 without diagnostics. Expo public config resolves the
native plugin, red background and supplied image. Fake-timer tests cover the
1999/2000ms boundary, slow checks, null/non-null test destinations, rerenders and
failed-check recovery. Component tests cover handoff readiness, hidden navigation
and the recoverable startup error. Existing navigation/session/onboarding tests
remain in the full suite. Final count is recorded in the completion note below.

Web evidence: isolated Edge contexts, local Expo at port 8086, all API requests
aborted. Phone 390×844: 2059.6ms; tablet 768×1024: 2069.9ms; completed returning
phone: 2058.9ms. Measured red background is rgb(215,25,32), splash text is empty,
and no tabs or uncaught page errors occur during the splash. First launches reach
onboarding; the completed returning case reaches tabs. The existing four
onboarding browser scenarios also pass with the splash enabled.

Evidence under `apps/mobile/evidence/`: `splash-phone-web.png`,
`splash-tablet-web.png`, `splash-returning-web.png`, phone/tablet
`splash-*-to-onboarding-web.png`, and `splash-web-results.json`. These are web
screenshots, **not Android cold-start evidence**. An initial attempt against the
existing 8084 server timed out; it was left untouched. Only the task's 8086 server
was started for final captures and is stopped at completion.

Android: `adb devices` lists no device; the installed emulator's `-list-avds`
returns no configured AVD. No native project/development APK exists in this
package. Actual Android native cold start, white-flash absence, native sizing and
handoff are **unverified**, and no Android screenshot is claimed. Expo Go/web is
not proof of custom native launch behaviour. iOS is **unverified**.

## Scope, disk and rollback

Disk preflight: 37.26 GiB free (25 GiB required), then 37.56 GiB before Metro.
Completion measurement is recorded below. No Docker was used; no images, volumes,
native build output, duplicate dependency tree or persistent editor/browser profile
was created. Warm dependency/Metro caches and evidence are retained. Browser
contexts are task-isolated and closed; no user storage was cleared. No database,
backend API, auth configuration, payment, commit, push or deployment action occurred.

Changed tracked files initially clean: `apps/mobile/app.json`,
`apps/mobile/app/_layout.tsx`, `apps/mobile/package.json`, and
`apps/mobile/package-lock.json`. New files: `apps/mobile/assets/brand/splash-icon.png`,
`apps/mobile/src/features/splash/{AnimatedSplash.tsx,BootStartup.tsx,useBootGate.ts}`,
`apps/mobile/tests/unit/{boot-gate.test.tsx,splash.test.tsx}`,
`apps/mobile/scripts/check-splash-web.cjs`, this report and the splash evidence
listed above. Only Day 08 entries are appended to the already modified site
tracker and quality register.

Before rollback, review current edits so later work is not lost. These four files
were clean at package start and can be restored together to the pre-package source:

```powershell
git restore -- apps/mobile/app.json apps/mobile/app/_layout.tsx apps/mobile/package.json apps/mobile/package-lock.json
```

Remove only the explicitly listed new splash files if retiring this uncommitted
package. Remove only the Day 08 paragraphs from the shared tracker/register;
never restore those whole files or the existing onboarding work. Source rollback
does not restore the installed dependency tree; no blanket cleanup is authorised.

Next action: owner review of web evidence, then a native development/release build
on an available Android device/emulator with approved application identifiers.
Existing iOS/Android identifiers remain owner-to-set. Verify a real cold start and
capture Android evidence before accepting the native no-flash requirement. D04
authentication and Home development are outside this package.

Completion note: final TypeScript and full ESLint commands exit 0 without
diagnostics. Final Jest output: `Test Suites: 15 passed, 15 total`,
`Tests: 100 passed, 100 total`, `Snapshots: 0 total`,
`Time: 31.566 s, estimated 48 s`. Scoped Prettier output:
`Checking formatting...` / `All matched files use Prettier code style!`.
`git diff --check` reports no whitespace errors. Final C: measurement is
37.39 GiB free, above the mandatory 25 GiB preflight threshold. The task-owned
8086 Metro process was stopped; the pre-existing 8084 process was preserved.
