# S05 Public Home â€” 27 November 2026

Live-service acceptance is **UNVERIFIED**.
Source/test completion and fixture screenshots do not establish live integration. The route
`app/(tabs)/index.tsx` exports `PublicHome.tsx`. It preserves the existing five-tab
shell, onboarding gate, splash coordinator, public API client and session model.

## Reference and scope

Inspected the owner's `stitch_allied_autotech_mobile_companion (6).zip` before
editing. It contains `screen.png`, `code.html` and `DESIGN.md`; the screenshot is
the approved visual authority. HTML and document content do not authorize new
features, claims, API calls, remote assets or dependencies. A byte-for-byte copy of
the screenshot is retained at `docs/mobile/design-references/public-home-stitch.png`
for review only and is never imported by production code.

The native layout follows the reference's welcome/account header, rounded showroom
hero, four quick-action cards, services strip, vehicle card, dark guest invitation
and workshop support card. Uses existing NippoRegular/normal headings, Quicksand
body/buttons, red #D71920 and shared tokens. Native shapes replace the reference's
web-only Material Symbols, including a native wrench for service discovery. The
header and quick-card headings use a compact 18px Nippo variant of the same font.
Cards adapt from two columns to four on wide tablets;
large native text on narrow screens switches the action grid to one column.
Buttons/text can grow and wrap. Safe areas and the existing bottom tab bar remain
owned by their established containers. No changes to other tabs or onboarding.

## Truthful departures and unavailable features

- The existing approved 1200x896 garage/showroom asset 02 supplies the Home hero
  and illustrative vehicle card. API service cards use their supplied public media
  or a neutral fallback. No ZIP remote image URL was downloaded; exact standalone
  reference photos are not supplied. No screenshot is used as a background.
  Rendered checking exposed intrinsic 736x1308 sizing on the previous hero image;
  explicit 100% width/height now covers the container correctly. The secondary
  hero action uses a dark translucent surface and white Quicksand label.
- Services come only from the current `/public/services` contract, up to three
  first-page records, with their server names, summaries (or full-description fallback),
  optional categories and exact existing price formatting. No service rankings,
  certifications or telemetry claims invented. API service photographs now replace
  the previous repeated decorative image; absent or unusable photographs have an
  explicit neutral fallback in the same 145px image area.
  Loading, empty and recoverable read-error states use existing feedback components.
  A query paused by the existing NetInfo/React Query online manager shows an
  explicit offline/reconnect state rather than an indefinite loading indicator;
  reconnection resumes the same approved public read.
- No parts/vehicle public read is currently allowed by the native API client.
  Those actions show accessible notices with explicit availability limits and a
  contact option. The vehicle section is an illustrative enquiry card, not the
  screenshot's two fake inventory records. No sample models, prices, specs,
  inspection reports, certification badges or Reserve button are published.
- The required Book a Service tile opens an honest unavailable notice. Its Browse
  services action goes to the existing Explore tab; contact actions use the
  verified public record. No appointment request is sent or confirmed.
- My Garage and account actions go to the existing signed-out Garage/You tabs.
  No native account creation/sign-in is enabled. The reference's notification bell,
  Create Free Account and Sign In controls are omitted/replaced rather than given
  unsupported behaviour. The dark guest card describes the future personal Garage
  and booking follow-up benefits while explicitly explaining native unavailability.
- Phone, WhatsApp and full address are ported from the existing public record in
  `frontend/lib/business.ts`. The ZIP's GRA Phase IV text is not substituted for
  the verified 133 Stadium Road address. External apps open only on user action;
  failure shows a recoverable modal with the phone number. No messages sent by tools.
- Capability checks retain their existing unavailable/error/retry behaviour. All
  reads use the existing public client with omitted credentials; no protected data
  requests, mutations, account/session inference or permission changes.

## Selected evidence bundle

Only the following evidence is selected for the next commit review:

| File                                                              | Meaning                                                                           |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `apps/mobile/evidence/public-home-media-fixture-390-web.png`      | Phone rendering with intercepted synthetic service/category/image data            |
| `apps/mobile/evidence/public-home-media-fixture-768-web.png`      | Tablet rendering with the same synthetic inputs                                   |
| `apps/mobile/evidence/public-home-media-fixture-web-results.json` | Six intercepted media cases; explicitly `backendVerified: false`                  |
| `docs/mobile/design-references/public-home-stitch.png`            | Owner-approved design reference only; never production background or API evidence |

The media fixture uses a one-pixel synthetic PNG. Its blank image area is a byte
loading/decoding test, not an automotive photograph or proof of real service media.
The six recorded cases cover phone/tablet image success, missing images, rejected
hosts, HTTP failure and decode failure. These are historical browser results from
27 November; this targeted-fix task does not rerun the browser or replace evidence.

### Evidence categories

- **Fixture verification:** the selected files above prove only the intercepted
  presentation/security scenarios they record. Unit tests also use synthetic data.
- **Unavailable-backend verification:** earlier real failed GETs verified retry and
  unavailable states only. Their JSON/screenshots remain local historical evidence,
  outside the selected bundle. They do not establish current API reachability.
- **Actual live integration:** no selected evidence establishes genuine backend
  services or media rendered in Home. Live-service acceptance remains unverified.

Preserve all other Public Home screenshots and JSON locally. Do not stage the
older blocked-preview report, infrastructure-discovery metadata or historical
fixture/unavailable-backend artifacts as part of this selected bundle. No evidence
is deleted. No receipt, database connection, migration or backend startup is
performed by this documentation update.

## Service media and API presentation

The shared public response projection preserves nullable image/category metadata;
missing legacy fields default to null. Malformed image metadata falls back without
hiding service content. Invalid core service/category data still fails validation.
Home displays category names and prefers nonblank shortDescription, falling back
to description. Existing exact-money pricing, UUID detail navigation, three-card
limit and loading/offline/empty/error states are preserved.

Media URLs must use the configured backend origin and the exact
`/api/v1/public/media/images/{UUID}` path. Relative URLs resolve against that origin,
avoiding a doubled `/api/v1`. Other origins/ports, private paths, embedded credentials,
protocol-relative URLs, encoded paths, traversal, queries and fragments are rejected.
No external media/CDN host is approved.

The existing Expo fetch transport requests public bytes with credentials omitted,
no authorization header and redirects rejected. Only JPEG/PNG/WebP responses are
accepted. Header/body checks use a 10 MiB limit, with a 15-second component timeout
and unmount cancellation. Without Content-Length, size is checked after reading;
this is not a streaming memory quota. Image receives a local data URI and retains
API alternative text. Missing/unavailable/undecodable media gets an honest neutral
fallback in the same 145px image area. No replacement inventory photo is invented.

## Verification runners and commands

The maintained runners are source utilities, not proof that a backend is live:

- `scripts/check-home-media-web.cjs`: intercepted fixture cases, selected bundle;
  disposable browser context, nonlocal requests blocked, cookie/authorization
  omission asserted.
- `scripts/check-home-web.cjs`: older fixture layout/state harness; output is local
  historical evidence outside this selected bundle.
- `scripts/check-home-unavailable-web.cjs`: actual failed-read/retry verification,
  no API mocks; output remains local historical evidence.
- `scripts/check-home-backend.cjs`: explicit approved API URL required; real GETs,
  no server startup. It does not certify deployment identity or rendered acceptance.

Run from `apps/mobile` using isolated Node 24 and a temporary process PATH:

```powershell
npm.cmd test -- --no-cache --runTestsByPath tests/unit/onboarding.test.tsx
npm.cmd test -- --no-cache
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
```

Only after approval for a local preview/evidence refresh, the selected fixture
runner can be invoked separately:

```powershell
$env:MOBILE_HOME_PREVIEW_URL='http://127.0.0.1:8084'
node scripts/check-home-media-web.cjs
```

Do not run the actual-backend runners against production or an unapproved staging
URL. Do not publish fixture output as real catalogue data. Physical Android/iOS,
TalkBack/VoiceOver and genuine service/media acceptance remain separate checks.
The known API contract is GET `/api/v1/public/services`; API startup and database
initialization require their own approvals. No live reachability is inferred here.

## Targeted commit-readiness fixes

The onboarding test's first render previously included cold React Native lazy
component transformations. Isolated diagnosis measured 6080 ms for render and only
13 ms for all remaining queries/navigation/storage assertions. Resolving Image,
Pressable and ScrollView during test-module setup reduced render to 267 ms, with
all assertions intact and no timeout change. This affects test setup only; approved
onboarding UI, storage, navigation and splash behaviour are unchanged.

The backend safety helper and tests had formatting differences at HEAD. Formatting
is confined to those two files. Parsed-tree comparisons preserve the guard's prior
behaviour, including the already approved host(inet_server_addr()) normalization,
and retain the two approved regression tests. Validation results for this task are
reported separately; historical green runs do not replace the current checks.
