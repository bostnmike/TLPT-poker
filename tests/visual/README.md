# TLPT visual release gate

This is a test-only guardrail, not a second website or a stylesheet override.
It screenshots the existing packaged site at 1440, 820, 390 and 320 pixels.
The reviewed reference is the unchanged public design from release
`2258ddf3cd261eef3f3ed00ca033fe6787dac165`.

The four home entrance references were reviewed and updated on 2026-10-27 for
the requested Norm / yellow-chip RSVP campaign, with its introductory label
removed (source `3adf120f`, staging run `40562885387`). Only those four images changed; the other 52 scenarios passed
unchanged. Campaign-before-poem order, image loading, link behavior and responsive
bounds also pass `scripts/test-rsvp-guide-browser.cjs` at all four widths.

On 2026-10-28 the four home entrance references were reviewed again for the
requested three-teaser row: Notifications, Don’t Be a Donkey, Rebuy Hard.
They come from staging run `40788552098` (source `b13587ce`). Only these four
homepage PNGs changed; no footer reference or tolerance was changed. That
staging run also exposed the previously observed intermittent footer link
rasterization difference, which is not approved as part of the homepage update.
The final release must still pass the unchanged footer comparison. Teaser order,
responsive bounds, direct film links and no-autoplay behavior are checked at
1440, 1024, 820, 768, 390 and 320 pixels by the RSVP-guide browser test.

On 2026-10-29 only the 1440px home entrance reference was reviewed and updated
for the approved Empty Chair commercial artwork replacing the brown chair emoji
in shared Home/Schedule seating previews (source `df824eeb`, run `40909228948`).
The actual/difference images show changes confined to the eight empty chairs;
all other 55 scenarios passed unchanged. Seat geometry, occupied avatars and
response counts are preserved. The responsive browser gate additionally checks
the chair images and unchanged seat boxes on both pages at all four widths,
including manual blanks and two-table previews. No comparison tolerance changed.

The same 1440px reference was reviewed again for the owner's requested stronger
chair contrast: brighter detail with a thin warm-gold edge and soft glow (source
`92522e3c`, review run `40912767325`). The actual/difference images are confined
to the chairs; the other 55 scenarios passed unchanged. Original artwork, seat
geometry and all other references/tolerances are unchanged.

On 2026-10-29 the four home entrance references were reviewed for the requested
single “The Many Faces of Norm” banner replacing the three teasers. The artwork
uses the owner's actual card room, the TLPT felt and all nine approved characters
(source `8133998e`, staging run `40960771772`). Actual and difference images at
1440/820/390/320 show only the new banner and the resulting vertical movement of
the unchanged content below it. The other 52 scenarios passed unchanged. The
six-width RSVP-guide test verifies uncropped artwork, responsive bounds,
keyboard focus and navigation to the Film Room. No tolerance or other reference
was changed.

On 2026-10-29 the owner approved cast-specific “Norm Narrates” portraits. Review
run `40965031944` (source `5329c961`) shows intended differences confined to
the 96/80px circular portrait interiors in 18 references: Dashboard, Crew and
Form Lab entrances plus Norm-inline at all four widths, and Form Lab's dropdown
at 1440/820. Actual/difference crops were reviewed for each. Player geometry,
headings, audio controls and read-me links are unchanged. The functional suite
passes every guide/category, including playback, view changes and narrow screens.
37 other visual scenarios passed. The separate 1440px footer font-raster mismatch
also appeared; its reference is NOT updated or approved by this change. The
release must pass that existing comparison. No tolerance or fixture changed.

The owner requested a second optical-framing pass on 2026-10-29. Review run
`40968515903` (source `e1f89c1f`) refines each face's center and scale, with room
for character hats. The same 18 references above were visually reviewed: all
highlighted differences are confined to the existing 96/80px portrait circles.
The other 38 scenarios pass unchanged, including the footer. All local and hosted
functional checks pass. No frame geometry, audio, layout, fixture or comparison
tolerance changed.

On 2026-10-29 the approved V2 hockey Norm joined the homepage group as its tenth
character. Review run `40979419083` (source `086f2691`) passes all functional
checks and 52 unchanged visual scenarios. The four home entrance actual/diff
pairs were reviewed at 1440/820/390/320: changes stay inside the banner artwork,
with no frame, header, footer, CTA or surrounding-content movement. Only those
four references are updated. All existing narration portrait references remain
unchanged because the original nine-character image is retained as their source.
Knockout Central uses the separate approved V2 headshot; its responsive browser
test checks source, framing, playback and round-trip switching to Bounty Hunters.
No comparison tolerance, mask or fixture changed.

The owner then requested a less dominant homepage banner. Review run
`40981641836` (source `228906d4`) passes all functional checks and 54 unchanged
visual scenarios, including both phone entrances. Only the 1440/820 home
references were reviewed and updated: the same uncropped artwork is centered
at 85% width with a 900px cap, and the unchanged schedule consequently moves
up. Header, hero, copy, CTA and every other page remain unchanged. The six-width
banner test checks centering, size limits, full-width phone readability and
keyboard navigation. No image bytes, tolerances, masks or fixtures changed.

On 2026-10-29 the owner requested a Last Supper-like single-row panorama to
reduce homepage height. Review run `40987063411` (source `a5257b8a`) passes all
functional checks and 52 unchanged visual scenarios. The four homepage
actual/difference pairs were reviewed at 1440/820/390/320: only the new artwork,
shorter 3.7:1 top-aligned frame and resulting upward content movement differ.
All ten faces, hats and the gold headline remain visible; only surplus foreground
felt is trimmed. The 85%/900px container, phone full width, CTA, hero and shared
portraits are unchanged. Only these four Linux references are updated; no
tolerances, masks or fixtures changed. The six-width banner interaction test passes.

The owner then requested accurate table-felt details. Review run `40989041168`
(source `c2733595`) passes all functional checks and the other 52 visual views.
The four homepage actual/diff pairs were inspected: the same single-row cast
now sits behind the corrected Centennial crest, four Winter Classic logos and
six gold banners. Its full 2170 x 725 image is displayed uncropped so no felt
details are lost. The intended added felt height moves the unchanged schedule
down slightly; the banner remains shorter than the original two-row design.
Only these four references change. No tolerances, masks or fixtures change.
The subsequent owner-corrected hockey YouTube ID is covered by the six-width
Film Room test and has no effect on these homepage screenshots.

On 2026-10-29 the owner approved Patriots Norm as the eleventh character, a
muted blurred generic-room backdrop, direct use of the actual supplied table
felt, and restoration of the timekeeper's white dinner jacket. Review run
`40994260068` (source `5cae0a45`) passes all functional checks and the other 52
visual views. The four homepage actual/difference pairs were inspected at
1440/820/390/320: changes are confined to the banner artwork. Its full 2170 x 725
geometry, frame, CTA and surrounding content are unchanged. Only these four
references are updated. All narration portraits and Film Room videos remain
unchanged. No tolerance, mask or fixture changed; the six-width banner test passes.

The owner subsequently selected the previous black-jacket image's larger,
naturally framed table rendition, combined with the corrected eleven-Norm cast
and white-jacket timekeeper. Review run `40996452526` (source `e3716f14`) passes
all functional checks and the other 52 visual views. All four homepage
actual/difference pairs were inspected: differences stay within the banner,
primarily its felt and the retained white-jacket detail. The frame, full 2170 x 725
geometry, CTA and surrounding page are unchanged. Only these four references
change; no comparison tolerance, mask, fixture or other artwork is updated.

On 2026-10-31 the owner requested removal of the homepage “Many Faces of Norm”
banner. Staging run `41210921289` (source `18a3886d`) passes every functional
check and the other 52 visual scenarios. All four homepage actual/difference
pairs were reviewed at 1440/820/390/320: the banner and its CTA are absent,
and the unchanged games section moves directly below the unchanged hero.
There is no empty placeholder or restored teaser row. Only these four homepage
references change; all artwork, narration portraits, other references, comparison
tolerances, masks and fixtures are unchanged. Six-width homepage checks verify
the removal, spacing, loaded data, no overflow and retained Film Room navigation.

On 2026-10-31 the owner requested an always-visible red Sunday 50K structure
button. PR review run `41234121778` passes all functional checks and the other
52 visual scenarios. All four Structures entrance actual/difference pairs were
inspected at 1440/820/390/320: the only changes are the added Sunday choice,
the resulting button wrapping and vertical movement of unchanged content.
Friday remains the initial selection. Only these four Linux references change;
all other references, masks and comparison tolerances remain unchanged. The
required Sunday browser test separately verifies the permanent reference sheet,
50K chip set, exact Friday ladder, PDF restoration and feed-outage independence,
plus optional live Sunday cards on Home and Schedule at every tested width.

## Reproducibility

CI uses the official Ubuntu 24.04 Playwright image pinned by version AND digest
in `environment.json`, matching the exact Playwright version in the lockfile.
It contains the browser, fonts and OS libraries; CI does not reinstall Ubuntu
dependencies on each release. Image pulls get at most three 180-second attempts.
The two original DejaVu fallback fonts are checksum-pinned under `fonts/` and
mounted read-only into the container; they are not website fonts or CSS overrides.
The preflight records the image, browser/Node versions and Arial/symbol font resolution
in `browser-results/environment.json`. No credentials are passed into the
disposable browser container, and it runs as the runner's non-root user.

Tests use headless Chromium, one worker, a fixed clock/timezone, reduced motion and public JSON
fixtures. Live RSVP responses are replaced only inside this test browser.
The frozen event snapshot predates the live open switch, so its mock feed marks
those previously reviewed games `rsvpOpen:true` explicitly. This preserves the
same visible games while production consumers require strict boolean true.
Optional Sunday lifecycle scenarios use a separate disposable browser fixture;
no Sunday is added to these frozen references or to production data.
External requests are blocked; no form is submitted and no payment/RSVP write
is performed. All existing functional browser checks still run separately
against the current generated data and their normal integration paths.

Only the browser-owned audio-control rectangle is masked: Chromium's narrow
native controls vary independently of TLPT styling. Norm's portrait, text,
read-me link and surrounding layout remain compared. The existing audio tests
still check playback, responsive geometry and pause/resume behavior.
Masks are scoped to the captured element, so an audio player behind a modal
cannot mask the modal text. The sticky header and its out-of-component skip link are hidden only for the tall
rules-chapter component capture; separate entrance/menu images test that header.
Visible images are decoded after scrolling before screenshots are taken.
Footer capture uses a separate Chromium process with the same pinned browser,
context settings and fixtures. A fresh tab alone still shares process-level
font/raster caches with previous viewport scenes. The isolated capture keeps
the original footer markup, styling, position, references and comparison limits;
it asserts the normal link color and attaches geometry/font/focus diagnostics.
The process-isolation change (`a62fc851`) passed all 168 comparisons in the
three-repeat stability run `40921713116` on 2026-10-29. No footer reference,
site CSS, mask or comparison tolerance was changed.

The fixture copies are public data captured from that release. They deliberately
do not update when league results change. Keep private exports, player links,
registration submissions and credentials out of this directory.

Coverage includes eight page entrances, rule-number badges/avatars, open Trophy
Room and Form Lab menus, the Dashboard help dialog, Norm's inline player,
expanded mobile navigation and the shared footer. These are selected high-risk
views, not a claim that every pixel or interaction is tested.

## Run

After the normal build and `python3 scripts/package-site.py`:

```sh
pnpm test:visual
```

The Linux CI wrapper is `python scripts/browser-ci.py prepare`, followed by
`python scripts/browser-ci.py parallel` on the sealed artifact. Functional and
visual tests run in separate containers and both must pass. GitHub runs two
functional scripts at a time and keeps one visual worker. Only environment
downloads are retried. A manual Site Quality run can request
`visual_repeats=3` to repeat all 60 visual test cases three times
on one unchanged revision. Every repetition must pass, with the existing references
and thresholds. Setup failure is reported separately from a site regression;
neither can publish. The container image version/digest must be reviewed together
with any future Playwright update, never replaced with a floating `latest` tag.

Linux references are in `baselines/linux/`. Run authoritative comparisons on
Ubuntu 24.04; macOS previews produce different font/emoji rendering and are not
interchangeable. To explore locally, explicitly run `pnpm test:visual
--update-snapshots`; local Darwin references are ignored by Git.

## Review and update

Missing or changed references fail closed. CI NEVER uses an update option.
The failure artifact contains actual/expected/difference images, a browsable
report (14-day retention). Full network traces are disabled to avoid duplicating
the site's large media files in visual artifacts. A reference update requires inspecting
those images and confirming an intentional, authorized design change; commit
only the reviewed Linux PNGs. Do not accept every screenshot merely to pass CI,
raise tolerances to hide drift, or update fixtures and references automatically.

For initial enrollment, collect the missing-reference actual PNGs from the
PR's Ubuntu run, review against the current design, then commit them and rerun
the unchanged suite. The initial failing PR cannot deploy.

The small 30-pixel allowance at a 0.15 color threshold is for rasterization
noise, not layout movement. Test reports, fixtures and references are excluded
from the public release package.

On 2026-11-07 the owner-approved NASA Al avatar was reviewed from staging run
`42396225178` (source `b966b7ce`). All functional checks and 46 visual scenarios
passed unchanged. Ten comparisons show the approved portrait change inside the
Rules avatar and Trophy Room artwork: Rules entrance at 1440/820, Rules Money
at all four widths, Trophy Room entrance at 1440 and Trophy dropdown at
1440/390/320. Their actual/expected/difference crops were inspected. Only those
local avatar areas were copied into the references, preserving every surrounding
pixel. No fixture, comparison tolerance, mask, layout or test configuration
changed. The shared metadata and story references use the exact approved PNG at
a content-based URL; the legacy JPEG renders the same approved composition.

On 2026-11-08 footer diagnostics reproduced the intermittent 204-pixel link
mismatch in the unchanged pinned environment. The failed link origin was
0.296875px left of the reference while its width, computed font, color and
focus state matched. The intervening word-space advance varied between
4.453125px and 4.15625px. Compact formatting alone did not eliminate the issue
in the focused stress test. The shared template now isolates that one breakable
space in `.site-footer-gap`, with kerning disabled only for the separator.
Visible letters retain their existing typography and kerning. Wording,
wrapping, the 44px touch target and reviewed references are preserved.

Each shared-footer scenario makes three independent captures in fresh
Chromium processes. Every capture must pass the same footer.png comparison;
a later success does not erase an earlier soft failure. This is additional
regression coverage, with no assertion retries or reference updates. The attached
render-state diagnostics include the separator width and kerning state.

On 2026-11-24 Hiro’s approved full-bleed v6 avatar was reviewed from staging run
`45427972399` (source `7775fa99`). All functional checks and 52 visual scenarios
passed unchanged. The four actual/expected/difference comparisons show only his
new portrait in Dashboard entrance at 1440/820 and Trophy Room entrance/dropdown
at 1440. Only those reviewed portrait rectangles were copied into the Linux
references; every surrounding reference pixel remains byte-identical after
image decoding. No fixture, tolerance, mask, layout or test setting changed.
The new portrait fills the existing circular masks without the former white
crescent; its exact master is `images/players/hiro-99e824230355a648.png`.

On 2026-11-26 the owner-approved Behind the Cards integration was reviewed from
PR run `45867516203` (source `e31a78f4`). All functional browser/registration
checks and 52 existing visual scenarios passed unchanged. Four new journey-map
references at 1440/820/390/320 were inspected for the actual felt, readable
stations, numbered/repeated steps and responsive details. Four footer
actual/expected/difference comparisons show the approved BostnMike Production
link color and its existing 44px link treatment, including the resulting 20px
phone footer-height increase. All three independent footer captures match at
each width. Only those eight references are added/updated. Existing unrelated
references, fixtures, masks, thresholds and zero-retry settings are unchanged.
The suite now contains 60 scenarios; the focused browser gate covers all
33 journey steps, direct step selection, keyboard use, play/pause, reset and
large-text/card fallbacks.

On 2026-12-03 the owner approved the default-off Norm Narrates switch.
Nineteen pinned Linux references were reviewed and updated. Dashboard,
Crew, Form Lab entrance and the expanded Norm panel change at all four
widths. The Form Lab axis dropdown also changes at 1440, 820 and 390px
because the shorter page moves the menu within the viewport. The remaining
41 references, fixtures, masks and tolerances stay unchanged.
The 320px Dashboard label polish changes only the Read-me link, keeping its
arrow with the word “guide”. Entrance captures show the red off chip and the
written guide. The Norm inline test opens the switch before capturing the
portrait and player. Functional checks cover both chip images, hidden state,
keyboard access and playback across all eight pages.

The Dashboard follow-up places the switch and Read-me guide on the left,
with the ranking summary beside them on wider screens and below on phones.
The pinned Linux review updates the four Dashboard entrance references.
The 390px expanded-player crop changes only along its bottom pixel row
after the layout shift. The other expanded-player and written-guide
references still match.

On 2026-12-05 the owner renamed the coffee label to “Caffeination”.
The pinned Linux review of source `2d89632d` updates the four Dashboard
entrance references for the new tab label and its compact fit. The one-line
mobile label lifts the controls below the tab row. The 390px and 320px
expanded Norm panel crops retain their size and content with a one-pixel
shift at the audio boundary. The other 54 reference scenes passed without
edits. Fixtures, masks and comparison tolerances are unchanged.
The 820px follow-up (`038343e9`) restores the original 24px cup and adjusts
label spacing. The reviewed difference is confined to that tab. The other
59 scenes passed against the preceding references.

The December 15, 2026 workflow update changes the four Behind the Cards
journey captures. Review of the pinned Linux actual, expected and difference
images at 1440, 820, 390 and 320 confirmed the intended nine-step joining
path, decision labels, step reader, map markers and guide history. On smaller
screens the reader precedes the illustrated stations. Only the corrected
320px control row was accepted (PNG SHA-256 starts with b90841900c28). The original artwork,
the other 56 comparisons, the fixtures and all tolerances are unchanged.

The December 16, 2026 Crew board update shows the qualified tier score as
Crew Ranking and places Overall below the six attributes. The reviewed
Linux comparisons from `fc3f3dbb` at 1440 and 820 show the changed score and
internal spacing on the two visible cards. The narrower entrance views end
above the cards. Only those two Crew references change. The Crew browser test
also checks the labels, tier, attributes and footer down to 320px.

The December 16, 2026 player card expansion updates the Trophy Room entrance
at 1440 and its dropdown views at 1440, 390 and 320. Review of the pinned
Linux differences from `750eb4e5` confirmed only the card ranking, portrait
spacing and identity row moved. The fixed October fixture predates historical
tier scores and exercises the NR fallback. The separate browser and integrity
checks use the generated data to verify actual historic scores and Overall
at issuance or upgrade. Fixtures, masks and thresholds are unchanged.

On December 16, 2026 the Dashboard moved to Performance Analytics. In Ubuntu
run 49951699442 on e6008710 the 48 unrelated images matched. Reviewed the
old, actual and difference images at 1440, 820, 390 and 320 for Dashboard
entrance (four categories, metric buttons, qualifications and ROI podium),
Dashboard help (new Performance rules and comparison instructions) and
Norm inline (Performance portrait and caption). These 12 references reflect
the approved redesign. No fixture, threshold or masking changes.

The December 16 Dashboard qualification correction applies the two-event
career minimum to every view. Reviewed Ubuntu run 49957398515 at d5e4f2f7.
At 1440, 820, 390 and 320 only the Dashboard entrance and help changed.
The field count, average, podium, qualification and guide text reflect
the new minimum on the fixed historical fixture. All other 52 comparisons
passed unchanged. Both Heater Meter boards have independent browser bounds
checks for Hot, Cold, Consistent and Volatile.

December 17, 2026. Reviewed the eight Dashboard comparisons from Linux run
50051007267 at 86843eff for the three-tournament minimum. At 1440, 820, 390
and 320 px, the entrance now reflects the eligibility copy and the updated
field, average and podium on the 56-event fixture. Help shows the three-game
rule and single-match MTT example with the resulting text reflow. All other
52 comparisons passed. Fixtures, masks and tolerances remain unchanged.

The December 19 Dashboard review of source `19c9af92` changes the 1440 and
820 entrance references. At 1440 the three podium cards show games played
below ROI and the guide line moves down with the taller cards. At 820 the
top of the first-place game count reaches the bottom of the viewport.
All 58 other Linux scenarios passed unchanged. The reviewed images retain
the original ranks, percentages, portraits, filters and field average.

December 27, 2026. Reviewed the expected, actual and difference images from
Linux run 52136967237 at a6620ac9 for the Heads-Up changes. Blind Structures
adds the 25K choice at all four widths, moving the paired MTT controls where
needed. Friday remains the default. At 390px the Rules shortcut fills the
empty cell beside MTT Bounties. Only these five references change. At 320px
the shortcut wrapped and shifted the first chapter and footer. The narrower
link padding keeps it on one line. Both original comparisons remain required,
including every independent footer capture. Fixtures and tolerances unchanged.

On January 2, 2027 the Behind the Cards guide added six journeys. The four
Linux comparisons from run 53308065539 at 84e7f3a6 show only the updated
Guide history date. At 320px the date still wraps to a second line. All four
image dimensions and all pixels outside the date match. The other 56 views
passed. Fixtures, masks and thresholds are unchanged.
