# TLPT RSVP

A buildless, responsive browser app hosted by the account-owned `tlpt-rsvp`
Cloudflare Worker with **its own** `tlpt-rsvp` D1 database. No paid subscriptions,
payment method, SMS, native app, or Cloudflare Access enrollment is needed.

Player entry: https://tlpt-rsvp.tlpt-bostnmike.workers.dev/
Commish entry: https://tlpt-rsvp.tlpt-bostnmike.workers.dev/?commish=1
The player entry is one shared link: choose a canonical roster name, then tap In,
Maybe or Out. The browser remembers the selected name locally. The root URL always opens this
player flow, including for a signed-in Commish; `?commish=1` opens private controls. No player sign-in
or private link is required. Anyone with the URL can update a selected player's
RSVP; this is the league's explicitly requested trust-based flow. The main
website's RSVP buttons point to the relevant event in this app. Commish controls
and backups still require the separate private Commish session.

## TLPT visual identity

The RSVP app uses TLPT.org’s Arial typography, navy palette, `#ffb81c` gold,
league wordmark, 2007–2027 anniversary header and Friday purple / Saturday
green / MTT blue event accents. The player, Commish, coffee and ICM views use the approved
yellow anniversary chip with a matching gold rim in `public/assets/tlpt-20th-anniversary.png`.
Favicons and Home Screen icons use the same artwork at their advertised sizes
on the app's navy background.
The app keeps its own stylesheet rather than importing the full site
shell into the authenticated forms. Its theme is self-contained on workers.dev.

### Automatic player avatars

Player and Commish responses resolve avatar images by the existing canonical
player slug from `https://tlpt.org/data/player-metadata.json`. Approved additions
and changed filenames appear on the next feed read after the per-Worker cache
expires (five minutes); no RSVP redeploy, database image edit or cache purge is
needed. This also replaces a saved default or missing image for an existing
player. Only validated relative `images/players/` raster paths are accepted.
Names, aliases, credentials, RSVP responses and event/payment history stay in
RSVP's existing authority; the image overlay is never written back to D1.

The directory read has a 2.5-second deadline, a 100 KB response limit and a
500-player limit. Concurrent reads share one lookup. Failure retries after 30
seconds, retaining the last valid mapping in that Worker; a cold Worker falls
back to each saved image. Content-versioned filenames bypass stale image URLs.
See **Approved avatar publication and automatic app sync** in
[the maintenance runbook](../MAINTENANCE-RUNBOOK.md) for the upstream contract.

## Installation on players’ phones

The root page offers **Add to Home Screen**, with an **Installation** link in
both player and Commish footers. The Player manifest launches the public root.
The Commish entry serves a distinct manifest identity and start URL at
`/?commish=1`, so installing that page launches Commish view. Both are named
**TLPT RSVP** and use the yellow 20th anniversary chip on a navy background. No private
key or event-specific URL enters either manifest.

An installed app may have a separate session from the browser. If it shows
**Unlock Commish**, copy the complete private link from the password or website
field of **TLPT RSVP — Commish** in Bitwarden, paste it into the form, and unlock.
The form accepts only this origin's full private Commish link, clears the input,
and uses the existing same-origin exchange endpoint. Only a validated admin
session opens controls. The private link is never saved in web storage or the
manifest. Existing seven-day sessions and revocation rules are unchanged.
Old Home Screen icons installed with the Player manifest should be replaced by
adding the updated Commish entry. The old app's footer can also open Commish view
and its unlock form immediately.

On eligible Chromium browsers the button uses a captured, single-use native
install prompt after the player's click. Otherwise it opens device-specific
instructions; players can choose iPhone/iPad, Android or Computer. The guides use
the web browser's Share or install/home-screen menu, with supported browsers
listed as fallback help. Every phone owner confirms installation.
An accepted browser prompt alone is not reported as installed; `appinstalled`
or an actual standalone launch hides installation controls.

The service worker does **not** cache pages, assets, feeds, sessions, private
links or responses. Every navigation uses the network, and API requests bypass
it. A failed navigation gets a clear offline page with a Retry link. There is
no offline RSVP queue or background replay; live lineups and saving still need
an internet connection. This preserves the app's existing no-store behavior.

Platform references checked October 25, 2026:
- https://web.dev/articles/install-criteria
- https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios
- https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en

## Optional player notifications

After choosing their name, players can tap **Enable notifications**, then approve
one native permission prompt. Automatic alerts cover newly opened games,
waitlist-to-confirmed-seat transitions (including a capacity increase or
Commish priority change), and coffee orders marked complete by the Commish.
Enabling notifications does not send a backlog or alter an RSVP.
On iOS/iPadOS 16.4+, enable from the installed Home Screen app. Unsupported or
blocked browsers get plain instructions; RSVP remains usable without permission.
The TLPT anniversary chip identifies notifications; tapping opens that event in Player
view, preserving any separate Commish window.

On supported installed apps, each new alert increments the numbered badge on that
device: 1, 2, 3 and so on. Opening or returning to the app, or tapping a
notification, clears that device's unread count. iOS requires a positive number;
it does not display a numberless flag badge. Each encrypted delivery includes a
stable opaque ID, so retries do not increment the count again. Only the local
unread count and the latest 512 delivery IDs are retained in a private Cache
Storage entry, across service-worker restarts; notification text, RSVP data,
identity and credentials are never cached. Overlapping pushes and clears are
serialized. Storage/badge failures or unsupported browsers never block banners,
notification clicks or RSVP actions. Each phone, browser and desktop app must
opt in separately; macOS must also allow alerts from the browser or installed app.

For device troubleshooting, `/notification-check.html` reads only the local unread
count, number of remembered delivery IDs, notification permission and badge API
availability. Loading it does not clear counts, enroll a device, send alerts or
read RSVP/session data. Its explicit test button requests a temporary badge of 6
without changing the saved counter. It is separate from the normal app flow.

Each browser/device opts in separately. A random, local device management token
controls its private subscription; the server stores only its hash. Switching
player names pauses that device's previous alerts and requires explicit opt-in
for the next name. **Turn off notifications** deletes the subscription and its
pending jobs. The existing shared-name trust model remains: this does not verify
any player's identity. No contact details are collected and there is no SMS. Notification setup has a
separate rate allowance so shared Wi-Fi setup cannot exhaust RSVP saves.
Push endpoints/keys are private delivery data, excluded from feeds and the
Commish JSON RSVP backup. Full D1 exports include both new tables.

`0002_notifications.sql` adds `push_subscriptions` and `push_jobs` without
changing existing state or sessions. Apply RSVP D1 migrations before deploying
this release. Run `node rsvp/scripts/setup-notifications.mjs` once to provision
only the Worker secret `VAPID_PRIVATE_JWK`; it preserves an existing secret and
never prints/writes its value. Keep this secret during future releases/restores;
rotating it requires every browser to subscribe again. The public key is served
by `/api/notifications/config`. Delivery uses native Web Crypto (RFC 8291/8292)
and browser-owned push services, with no added package or paid service.

The state compare-and-swap and notification outbox INSERT run in one D1 batch
transaction. Recipients are captured at the transition, with per-device binding
versions so an old job cannot follow a changed name. Small leased batches send
immediately after a save; a five-minute cron drains remaining/retry jobs. The
browser push service may deliver after the app closes. Transient failures retry
(up to five attempts within one hour); 404/410 expires a subscription. A delayed
seat alert is dropped if the player no longer has a seat or the game is closed.
Delivery is best-effort, subject to connectivity, permissions and phone settings;
it is not guaranteed or instant. Notification tags collapse possible retries.
Existing games are not broadcast merely because this release is deployed.

The sender uses Workers-compatible manual redirects and treats redirect responses
as terminal without forwarding credentials or payloads. The disposable Worker
integration test constructs a real encrypted push Request, without contacting a
push service. Delivery logs contain only the provider hostname and HTTP status,
or a generic exception name; they never contain device endpoints, keys or RSVP
content.

Validation includes recipient-side payload decryption/signature verification,
real local D1 outbox transactions, stale-save/rollback protection, retry/expiry,
name switching/opt-out and service-worker click routing. Final phone delivery
must also be confirmed on a player's opted-in physical device; desktop tests
cannot establish iOS/Android notification settings or delivery.

## Commish notifications

Authenticated Commish view offers **Enable Commish notifications** in
**Settings & links**. No player name is needed. These alerts report a player's
first In/Maybe/Out and subsequent answer changes. Repeating the same answer,
BostnMike's reserved host response, and edits entered by The Commish stay quiet.
Each alert includes the player, answer and game; tapping opens `?commish=1&event=…`
and preselects that game's response controls. A missing/expired Commish session
still requires sign-in: an alert URL never grants access.

The Player preview hides signup but preserves the Commish subscription. Player
and Commish opt-ins/off controls use separate local management tokens and D1
tables, so either can be disabled without affecting the other, including when
they share the browser's single push endpoint. `0003_commish_notifications.sql`
adds only `commish_push_subscriptions`; existing player tables/signing secret are
retained. Full D1 exports include all eight tables, including broadcast content and poll votes; public feeds/RSVP JSON backups
contain neither subscription table. No new service, key rotation or plan change.

Enrollment at `/api/commish-notifications` requires a current admin session. A
private device token can check/disable its own subscription without the session.
Commish recipients are tied to `adminGeneration`; replacing/revoking the Commish
credential makes old subscriptions ineligible for future and queued alerts.
Expired ordinary sign-in cookies do not themselves cancel an explicit push
opt-in. Delayed alerts with superseded answers are dropped, and notification
tags are per player/event. Existing best-effort delivery/retry limits apply.

## Authority and event identities

D1 owns all live upcoming event metadata, capacities, open/closed state, queue
order and answers. `data/events.json` is the initial import and compatibility
snapshot, not an ongoing writable RSVP source. Do not edit its answers expecting
live changes. The website fetches `/api/public/events` on load and every minute
on home/schedule. Home selects the next open game per event type; the full public
schedule and Player app list all games open for RSVPs. On failure the website
hides unverified event cards until the connection returns. It never silently
substitutes obsolete static confirmations.

**Open RSVPs** is the public event on/off switch. A closed game is hidden from
the Player app, Commish's Player preview, and TLPT.org home/schedule. It remains
in Commish management and lineups so it can be edited or reopened with the same
ID and saved responses. A direct player link to a closed game shows a notice
without displaying its card. The website hides unverified fallback cards when
the live feed is unavailable. The feed retains closed games for existing lineup
consumers, including Cashier; closing a game does not erase its saved lineup or
alter financial records. After changing the checkbox, save the event.

Each event has a stable ID independent of its date. Commish can correct an
existing date while retaining responses and ID; game type remains fixed and a
duplicate live slot/date is rejected. Create a new event each week. Initial IDs include their
original date; new IDs are UUIDs. The undated Next MTT remains `Date TBD`, closed,
and has its own placeholder ID. Once its date is known, set its date and deliberately open RSVPs. Never invent a date to make an event payable.

Cashier selects the next/current qualifying open Friday and Saturday from the
live RSVP feed; dated open Sunday and MTT games are included when scheduled.
RSVP publishes the base buy-in, rebuy and offered bounty. A positive configured
bounty publishes `rsvpBountyOptional: true` for new and existing events.
Players can pay the base buy-in and must purchase a bounty to collect bounties.
`rsvpBountyOnRebuy` controls whether the add-on is offered on rebuys. Cashier
records each player's choice. Saved payment events keep their original slot + date identities,
amounts, allocations and receipt windows when a live game closes or rolls over.
The separate `live_rsvp_state` cache overlays lineup data for exact slot + date
matches. RSVP changes do not invoke payment deletion or move financial records.
Cancelled/deleted/archived/missing live events show no current confirmed lineup for a retained
payment event; they do not delete its payments. Refresh failure retains only the
last verified runtime lineup, labels it stale and displays its check time. With
no cached runtime lineup, the checklist says unavailable and shows no confirmed
seats. Cashier's minute refresh remains unchanged.

`rsvps.yes` means a confirmed seat. Waitlisted In requests are represented as
`maybe` for older read consumers plus an explicit ordered `waitlist` and
`requestedIn`. New consumers must use the waitlist separately. The website removes
these players from the Maybe forecast; Cashier excludes them from its checklist.
RSVP does not imply payment, attendance, a result, or official seating. Existing
manual preview positions stay in `data/events.json`; the website overlays only
those positions by exact type/date while live answers remain authoritative.
Editing preview positions remains in the established site workflow. Tournament Director owns official seating.

## Queue rules

Home, Schedule and the RSVP app show dated **NO GAME THIS FRIDAY/SATURDAY**
notices when no scheduled game exists on that upcoming weekend day. The live
feed calculates these using America/New_York dates; all formats count, including
closed-RSVP games. Cancelled/removed games do not count. Elapsed notices clear at
Eastern midnight; Sunday starts the next weekend. Feed failure hides the notices
rather than claiming a cancellation from missing data. This is display-only: no
fake event, RSVP, payment or history entry is created. Shared notice styling is
mirrored in `schedule-notices.css` and `rsvp/public/schedule-notices.css`, with a
parity test. Notice refresh must not depend only on the event-data revision.

BostnMike is automatically confirmed for each game.
This is enforced on reads for legacy events and persisted on every successful
save; even Commish cannot set the host to Maybe, Out or unanswered.
Other In requests get first-come priority. Atomic revision-checked saves serialize competing
requests for the last seat. Repeating In preserves priority; leaving In releases
it, automatically promoting the first waiting player. Returning In joins the end.
Maybe/Out do not hold seats. Capacity changes apply the same queue immediately;
reducing capacity moves the last confirmed players to the waitlist. Commish
**Move to front of line** overrides priority after the host and can displace the last confirmed player
when full; the UI explains this before saving. Closed events reject all player
changes. At capacity, each event card shows a separate Waitlist panel, including
an empty state before anyone is waiting. The Commish response panel shows the
same queue for its selected event. Player order comes directly from the saved
queue. Once the table has free seats and no waiting players, the panel is hidden.
Commish can correct answers. Cancel closes and removes a game from the live schedule; a direct link explains
that it was cancelled. Delete moves the event to the private removed list
(soft deletion). Both retain answers, identity and Cashier payment history.
Restore rejects duplicate slot/date identities and leaves RSVPs closed.
Legacy archived events are also restorable. These defaults are event-specific via capacity, open
state and Commish queue control; they are not a new financial or league policy.

## Commish controls and gallery

The Commish can toggle **Player view** to preview the hero, posters, lineups and
response controls, with a **Preview as** player selector. Preview replies are
disabled and the action handler rejects preview writes. The existing Commish
session and unsaved event form are retained; switching back restores controls.
The toggle is only offered to authenticated Commish users and does not exchange
or replace player credentials.

Dated events are listed by date and Eastern start time in both player and
Commish lists. An undated MTT stays last; assigning its date puts it into the
normal chronological sequence. An event-specific URL does not reorder the list.

**Reset to no decision** clears the selected player's response for the selected
game using the existing unanswered (`tbd`) state. They leave the In/Maybe/Out
lineups and waitlist. Resetting a confirmed player frees their seat for the next
waitlisted player; rejoining later uses the normal queue rules. The host remains
locked In. As with other Commish response edits, the reset does not send a
Commish alert; a resulting waitlist promotion can notify that player.

Upcoming lineups is the default Commish tab. Separate activity tabs contain
Manage a response, Create / edit event, Send a message, Send a poll, Results & sent,
Player view and Settings & links. Lineup cards can open/close RSVPs directly,
edit that event or jump to its response queue. Undated games must receive a date
before opening. Opening/closing retains event metadata, responses and waitlist priority.
Tab changes retain independent message/poll drafts and unsaved event fields; keyboard
arrows, Home and End select tabs. Notification links open the relevant response or poll
results activity. Player selectors and lineups list
active players before alumni, with BostnMike first. Waitlists retain queue order.
New events use a native calendar date picker, with a Date TBD option that keeps
RSVPs closed. Game day presets copy the existing Friday, Saturday or MTT format,
structure, times and capacity; these can be adjusted before saving. Friday
always defaults to 50/100 starting blinds, matching the main Blind Structures
page, even when an older saved Friday event has a stale or abbreviated description. Selecting a
Friday/Saturday/Sunday calendar date also selects its matching game preset, unless MTT
was explicitly chosen for a new event. Existing events also allow changing Game day:
selecting Friday, Saturday, Sunday or MTT fills the matching format, blind structure,
times, location, area and capacity before Save event. Opening an existing event
keeps its saved custom details until a different game day is selected. Title,
calendar date, poster choice, event ID and saved responses are retained. The
normal queue recalculates if capacity changes, and duplicate type/date combinations
remain blocked. Changing an RSVP day or date does not
rewrite Cashier schedule configuration or move any payment. Old payment events
remain retained; attendance overlays only the exact corrected slot/date and new
payable dates still require the existing financial setup.

Posters match dated `fwYY-MM-DD.jpg` or `fwYY-MM-DD.png` files in the existing
TLPT Art Gallery automatically, resolving the actual filename from its canonical
catalog rather than guessing an extension.
The Commish can select a different gallery date or No poster. The public gallery
catalog endpoint only returns validated JPG/PNG filenames from the canonical manifest;
no arbitrary image URL or upload is accepted. Thumbnails open the original art
in a modal. Missing art falls back to the original, then hides the thumbnail;
an undated game has no automatic poster. A missing gallery date has no automatic
poster. The server caches and coalesces catalog reads for five minutes; on failure
it retains its last verified catalog and retries after 30 seconds. Without a
verified catalog, automatic art is omitted; explicit saved choices still work.
Gallery failure never blocks RSVP. Catalog reads do not write event metadata or answers.
The catalog includes separate content versions for full-size images and thumbnails.
The feed and Commish preview preserve these versions in image URLs so replacing
poster artwork refreshes cached images. Older manifests without versions remain
supported, and the original poster filenames remain valid shared links.

## Shared player entry and private Commish access

`POST /api/respond` accepts only a canonical roster slug, existing event ID, and
In/Maybe/Out answer. It ignores caller-supplied operation types, role and event
settings. Same-origin JSON, rate limits, atomic queue saves, closed/removed-event
checks and the host lock apply. Successful audit entries use `shared:<slug>` to
distinguish this unverified name selection from private-session actions. Expired
rate-limit rows are cleaned during writes, without requiring player sign-ins.
Private `/api/action`, `/api/me` and `/api/backup` retain their auth boundaries.

### Legacy private player links and recovery

32 random bytes identify each player link. Only SHA-256 hashes are durably stored.
The browser strips the URL fragment, exchanges it for a secure HttpOnly,
SameSite=Strict cookie, and never puts link material into a query string, referrer,
public feed, source repository or audit. Sessions last seven days; reopen the
private link on another device or after expiry. Link revocation/replacement
invalidates all that player's sessions, checked on every request. Links cover
all that player's upcoming games. Alumni use their original canonical identities. These legacy links remain valid,
but are no longer needed to RSVP. Revoking a legacy link does not remove access
to the shared-name flow.

The separate Commish link grants admin access. It never reuses Cashier credentials.
Create or recover it locally with `node rsvp/scripts/owner-link.mjs --remote`.
The command rotates only the RSVP admin hash/generation and opens a loopback-only
15-minute setup page at http://127.0.0.1:8795/setup. Save the link in a private
password manager/bookmark. Do not paste it into chat, screenshots, shell arguments,
Git, logs or Actions secrets. Anyone possessing it can act as Commish.

Commish **Create / replace private link** returns a fresh link for the selected
canonical player, immediately revoking the previous link and sessions. Copy it
before dismissing the dialog; clear text is not recoverable later. On October 26,
2026, the 36 individual player items were moved to Bitwarden Trash and replaced
by **TLPT RSVP — Player**, containing the shared public root URL. The private
**TLPT RSVP — Commish** item retains the verified admin link in both its website
and password fields. Vault cleanup did not revoke existing legacy player links.
Clipboard failure on Safari/Android falls back
to a selected input for manual copying. The app does not send private sign-in links to players.

Origin checks, JSON/size limits, host-bound cookies, indexed session lookup and
per-IP minute write limits protect private endpoints. UI and public feed use
explicit public allowlists: no contact data, hashes, sessions or admin audit.
Never enable request-body logging or analytics that capture private fragments.
Audit retains the most recent 500 successful actions; it contains actor/type/IDs,
not keys or contact/payment data.

## Backups and bounded free operation

Download the authenticated RSVP backup after event creation and significant
Commish changes, and before releases. It includes response queues/event metadata
and the last 500 audit entries, excluding all access credentials. Store it
privately. For exact disaster recovery, use a private D1 export or available D1
Time Travel; these contain authentication hashes/session records and must never
enter Git or chat. Time Travel on Free is limited; consult current Cloudflare docs.
Restore requires reconciling responses received after the snapshot. Never restore
a database as an automatic code rollback. After a sanitized backup restore,
recover Commish access and replace any legacy private links still in use. Shared
player RSVP does not require credential recovery. No automatic restore endpoint is exposed.

The model is intentionally bounded to 100 event records and 500 audit entries.
Archiving hides events but retains them; when 100 total events are reached,
new-event creation stops with an explicit limit message. Export/review and a
separate maintenance change are needed for retention rather than silent deletion.

Workers Free currently includes 100,000 requests/day account-wide, with 10 ms
CPU per invocation; D1 Free includes 5 million rows read/day, 100,000 rows
written/day and 5 GB account storage (500 MB per database). These allowances are
shared with other account apps. Static app assets use Workers Static Assets.
No paid fallback is configured. Exhaustion yields explicit unavailable/unsaved
states; it never upgrades a plan. Keep the account on Workers Free.

Pricing references:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/d1/platform/limits/

## Heads-Up · private championship preset

In Commish, choose Create / edit event, Create a new event, then Heads-Up.
Selecting the preset does not create a game. The default is closed with Date
TBD and empty Eastern start and end times. Saving a draft uses the usual
authenticated event operation. A dated start is required before opening.
The championship is a distinct event type, not a conversion of an existing
game. The 16 seats include the host. The regular RSVP queue promotes the
first waiting entrant when a seat opens. Individual match outcomes never
change the event roster.

The stable slot is `heads-up` and the dated identity is `heads-up:YYYY-MM-DD`.
The title is TLPT Heads-Up Championship. The format is 16-player double
elimination · Best of three. Each match ends at two game wins, including GF1
and a full best-of-three GF2 reset if required. Each game starts with fresh
25K stacks, 150/300 opening blinds and a new 15-minute clock. There are no
antes or rebuys. The slot has no table count. Capacity is the entrant count, independent
of physical stations. The model sets startingStack to 25000, both buy-in and
rebuy cents to null, bounty cents to zero and both bounty flags to false.
There is no per-match payment, ICM calculator or regular game close-out.
The proposed fee and prizes require separate approval.

The RSVP Worker ships with HEADS_UP_PUBLIC set to 0. It keeps these drafts
in the authenticated Commish view, rejects attempts to open them and leaves
the public v1 feed and player views compatible with current consumers.
Before enabling public access, Website Changes must handle the explicit slot,
all 16 entrants, independent scheduling and bracket display. Cashier must
accept the slot in feed validation while excluding it from payment schedules,
imports and price defaults. Verify a mixed feed with both consumers before
enabling HEADS_UP_PUBLIC=1 in a separately approved release. A later payment
or results workflow requires its own approved contract.

## Checks and release

Run from the repository root with Node 24 for the SQLite unit test adapter:

```
cd rsvp
pnpm install --frozen-lockfile --ignore-scripts
cd ..
node --test rsvp/tests/*.test.mjs
node rsvp/scripts/test-integration.mjs
node rsvp/scripts/test-closeout-integration.mjs
```

RSVP owns its pinned Wrangler installation and date parser. No Cashier
installation is needed. The offline recovery rehearsal is
`python scripts/test-recovery.py --product rsvp`; it uses synthetic local data,
never a production connection.

Both integration scripts create only disposable local Worker/D1 resources. Each
run owns a system temporary tree, allocated loopback port and unique readiness
identity; no generated config or state enters the checkout. Fixture configs
allowlist only local bindings and synthetic database IDs. Child processes drop
Cloudflare credential variables, refuse remote D1 commands and reject unexpected
external fetches. Strict concurrent coffee and queue assertions are unchanged;
failed responses and runtime/D1 errors now have bounded, credential-redacted
diagnostics. Requests (including response bodies), CLI operations, startup and
shutdown have deadlines. Shutdown is awaited before temporary files are removed.
The original integration also checks the existing D1 export CLI argument shape
against its local synthetic database; it does not export production data.

`CASHIER_CLOSEOUT_FIXTURE_ROOT` may select another Cashier source checkout for
coordination rehearsals. Normal checks use this repository's actual Cashier
source. The release command deliberately ignores that override and refuses
interactive preview mode as release proof. Browser preview
uses `wrangler dev --local` and a separate `.wrangler/preview` state. Test keys
must only enter that disposable local database. Do not seed production from
preview exports. Node's SQLite adapter is a test dependency only; the Worker
uses Cloudflare D1.

For cross-component releases, run the authoritative `bash scripts/run-data-build.sh`
and `bash scripts/run-quality-gates.sh`, Cashier `pnpm check`, `pnpm test:integration`
and both deployment dry runs. Do not duplicate the main runners' component list.
Cashier changes require PR checks, merge, normal account-token CI deployment and
exact production verification per `cashier/DEPLOYMENT.md`.

Verified on October 25, 2026 in the account dashboard: **Workers Free, $0, Current plan**. The separate RSVP database is `79de1ed8-302a-4d25-b7f1-5f423e6ea321`.

Before future provisioning, verify **actual Workers Free in the account dashboard**.
Never treat `workers/standard` or `default_usage_model: standard` as proof of Free;
those identify a usage model shared by multiple plans. No upgrade/checkout is
permitted. Create only the separate `tlpt-rsvp` D1 and update its ID in
`wrangler.jsonc`; it must never equal Cashier's DB ID. Apply `0001_rsvp.sql`, then
seed **once** using `node rsvp/scripts/seed.mjs` (hash-only SQL, no private links).
`ON CONFLICT DO NOTHING` prevents reseeding from overwriting live responses.
Generate the Commish link through the local recovery command after publication.

Deploy tested source through the account owner's existing Wrangler access:
`node rsvp/scripts/deploy.mjs` with `RSVP_FREE_PLAN_CONFIRMED=1` after the dashboard
check. This script pins the exact existing Worker, account and RSVP database,
requires the installed tooling to match its exact package pin, and refuses dirty
RSVP or actual shared contract/toolchain inputs. It freshly fetches main and
requires those scoped inputs to match before and after strict units, actual
Worker/D1 and actual two-app RPC integration checks. Unrelated site or Cashier
UI cosmetic edits are allowed. `--check-only` performs these gates without
publishing. Publication bundles a temporary snapshot of the checked Git revision,
so ignored/untracked files or later edits cannot enter the deployment, then
verifies the public version/feed/privacy and anonymous denials. No database
export is involved in that source snapshot.
It has no command to change plans, DNS, Cashier, registration or other apps.
Do not copy personal OAuth credentials into GitHub. Future unattended RSVP
publication requires a separately approved account-owned scoped token; the
RSVP CI workflow is validation-only.

Main website/cashier integration must not merge until the RSVP feed is published
and verified. Follow TLPT Data Pipeline → data/static/browser checks →
tested Pages artifact, and the independent Cashier production workflow. Verify the same actual
RSVP lineup through the site feed and Cashier source integration. Authenticated
Cashier inspection needs the owner's existing session; never create test payments
or rotate credentials to perform verification.

Rollback Worker code with the same D1 binding and credential data. Reverting
site integration restores prior behavior only after explicit reconciliation;
do not silently make the obsolete static RSVP snapshot authoritative again.

## Optional Sunday games

Sunday is an optional fourth game-day choice, off by default. There is no seeded
Sunday event or separate service-wide activation flag. Selecting Sunday (or a
Sunday date for a new non-MTT event) fills a 50K starting stack, Friday's 40K blind
ladder beginning 50/100 with 20-minute levels, one table and nine seats. Sunday
capacity is limited to nine. The default evening times remain editable. Its
RSVP cards use a red theme. Switching an existing game to Sunday keeps its ID,
title, calendar date, poster and responses, and turns Open RSVPs off for review.
Opening an already saved Sunday preserves its current switch setting.

Check Open RSVPs and Save event to publish that Sunday. Uncheck and save to hide
it from player view and the downstream website/Cashier selection; saved payment
history must be retained independently. Existing closed events remain in the
public feed with rsvpOpen:false, so all consumers must accept slot:sunday even
while it is off and filter visibility using rsvpOpen===true. No synthetic Sunday
event is created in production during release verification.

Public feed contract: schemaVersion:1, slot:sunday, day:Sunday, tables:1,
startingStack:50000, blindStructure:40k (the Friday ladder), capacity:1..9,
format:50K Format, ordinary ISO date, rsvpOpen boolean and the existing RSVP /
waitlist fields. The additive machine fields are derived by the server for
Sunday, removed if converting away, and never identify Sunday as an MTT.

The TLPT Cashier and TLPT Site Maintenance - Work chats own their consumer
updates, red styling, single-table previews, and Friday-ladder presentation with
50K effective stack sizes. They must accept the new slot without invalidating
the complete live feed, follow the single RSVP open/close switch, and leave
Sunday absent/off unless a real event is explicitly opened. No new payment
amount, bounty choice, financial ledger migration or separate activation screen
is implied by the Sunday poker format.


## Commish announcements and polls

**Send a message** and **Send a poll** are separate Commish tabs with independent
drafts. Enter a title (80 characters), message (300), or a poll question with two
to four distinct choices (60 each). Preview shows the exact message and current
audience; Send now durably records it and queues push delivery. **Results & sent**
shows the last ten sends, poll totals, voter lists and a Close voting button. No broadcast is sent by installing or publishing this feature.

The audience is opted-in roster player devices plus devices enrolled for the
current Commish generation. A browser enrolled in both receives one Commish copy.
The overview counts receiving players/devices, not the whole roster. Subscriptions
remain optional and device-specific; people without notifications enabled can still
find polls in the player app. Existing opt-outs, provider retries/expiry, invalid
subscription cleanup and numbered unread badges apply. A queued count does not
claim provider delivery or an alert seen. Announcements retry for up to one hour.
Client-generated send IDs make retries idempotent even after their jobs are drained;
reusing an ID for different content is rejected. Broadcast insertion and outbox
creation are one atomic D1 batch. RSVP state and event response queues are untouched.

Tapping a poll notification opens the poll in the appropriate Player or Commish
view. Players use their existing selected roster identity, with one editable vote
per player while open. As with shared-link RSVPs, name selection is trusted and
anyone with the shared link can vote/change a selected player's vote. These are
informal league polls, not authenticated ballots. Player view shows choice totals;
Commish also sees who voted. Poll votes never change event RSVPs, seats or waitlists.
Closing voting retains results and rejects subsequent writes atomically. Public
poll data contains only poll content, roster slugs and choices, never device data,
endpoints, authentication material, or announcement history. The authenticated
/api/broadcasts endpoint owns audience/history/send/close. /api/poll-vote requires
same-origin JSON, canonical names, bounded choices and the ordinary write limiter.
Migration 0004 adds private broadcasts and poll_votes tables; exact D1 backups
include these, while the existing sanitized RSVP-only backup format stays unchanged.


## Coffee pre-orders

Players pick their existing roster name, then **Coffee pre-order** on an open,
dated upcoming game. The menu lists Americano, Cappuccino, Coffee, Double Espresso (Doppio),
Espresso, Flat White, Latte and Macchiato alphabetically, with Coffee selected by default.
Creamer follows Drink and offers None, Splash of oat milk or Oat milk foam. Cappuccino,
Flat White, Latte and Macchiato include oat milk before any extra creamer. Saved Doppio orders
display as Double Espresso (Doppio). Players can choose Hot/Iced, DeCaf/Regular, Stevia in the Raw packets and
extra espresso shots. Orders can be edited or cancelled;
each player has one editable pre-order per game. Ordering does not change an RSVP or reserve a seat. The shared-name trust model
also applies to coffee orders.

The **Coffee orders** Commish tab shows pending, completed and cancelled orders.
Use **Mark complete** when the drink is ready. The ordering player sees the
completed order in their pre-order form and receives “Your Coffee Awaits.
See you soon.” on devices with player notifications enabled. For a postponed game, select the game and use
**Clear pending orders**. This cancels only its pending orders, preserves served
drinks, and lets affected players order again when RSVPs are open. Games with
orders remain available in the queue before close-out, even if the date is TBD
or the game has already passed. Current Commish notification devices receive new,
changed and cancelled order alerts using the existing opt-in, retries and numbered
badges. Players need no notification permission to order. The queue remains usable
if push is off.

Orders are additive fields on the existing event state, included in backups.
Regular is the default; older orders without a caffeine choice display as
Regular. Edits from an older cached form preserve a saved DeCaf choice.
The caffeine option and Stevia packet count appear in summaries, the queue and
Commish alerts. The previous checked Stevia option is treated as one packet.
Version checks prevent stale-device overwrites; request IDs suppress retry alerts.
State changes and notification outbox jobs commit atomically. Public event feeds omit
coffee data. `/api/coffee` reads/updates a selected player's order, while
`/api/coffee-orders` requires a current Commish session. No schema migration,
new signing key, service or paid plan is required.


## Close out a finished game

Commish can click **Close out event** on a current/past dated game's Upcoming
lineups card or in Create / edit event. Cashier's **Event settings** link may open
`/?commish=1&closeout=slot:YYYY-MM-DD`, which selects the exact event for review.
Future and undated games cannot be closed out. There is no automatic close-out.
Publishing this feature does not clear any event.

The preview is authenticated and read-only. Cashier independently verifies the
matching canonical raw report, parsed result, generated event history, passing
validation/integrity reports and published parsed file at one pinned Git revision.
Date and title must match; only a trailing 9-Max/18-Max display suffix is ignored.
The actual canonical finish time must be in the past. A verified, explicitly
finished game can close before the legacy next-day 6 a.m. receipt boundary.

The screen shows RSVP/waitlist/coffee counts and Cashier payment/review counts.
Commish must explicitly confirm that payouts are complete, Cashier payments and
receipts have been reviewed, and the published final results are correct. This
permanently clears the game's RSVP event, responses, waitlist and coffee orders,
plus its Cashier working payment/receipt/batch data. Canonical original reports,
processed results and pipeline evidence stay intact. This is not the reversible
Close RSVPs, Cancel, Delete or legacy Archive operation, and cannot be restored
through RSVP. Only a small completion receipt remains in each app for retry safety.

RSVP first freezes the exact event/date/title/state revision and durably saves a
request UUID plus the confirmed Cashier/results revisions. Responses, coffee,
metadata and cancellation/restoration changes are blocked while close-out is
pending. The public game is closed to new RSVPs before the private Cashier RPC
runs. Cashier atomically clears only the selected working ledger, stores its
anti-replay marker and a stable completion receipt, and blocks late receipt
re-insertion. Shared ambiguous receipts retain their other event candidates.
Unrelated/future events and amounts are preserved. Existing cancellation markers
remain separate and cannot be removed by this flow.

Only a matching Cashier receipt permits RSVP's final compare-and-swap purge,
which also removes queued pushes for that event in the same transaction. A failed
or lost reply leaves the game closed/pending with **Resume close-out** visible;
retrying the same UUID returns the original Cashier receipt without clearing
again, even if result services are offline or canonical main has advanced.
A stale preview requires renewed review. Pending close-outs must never be
silently reopened. Generic `/api/action` calls cannot invoke the internal
prepare/finalize operations.

`CASHIER_CLOSEOUT` is a private same-account service binding to the existing
`tlpt-cashier-staging` Worker's named `EventCloseout` entrypoint. Deploy Cashier's
export and additive schema first, then RSVP. No public destructive Cashier route
or new shared secret is introduced. See `cashier/CLOSEOUT-PROTOCOL.md` for the
versioned protocol. The real two-Worker/two-D1 regression is
`node rsvp/scripts/test-closeout-integration.mjs`; it uses synthetic evidence and
disposable databases, never production data. RSVP's existing 100-event working
limit is reclaimed by final close-out; minimal retry receipts are bounded to 500.


## ICM Chop wizard

Every game card has an ICM Chop link in both Commish and player views. Regular
browsers open a separate tab; installed apps keep the wizard in the app so the
Commish session is preserved. Back to RSVP returns to the appropriate view.

Choose 2–5 remaining players from that game’s confirmed lineup (including the
host), enter their actual whole-chip stacks, and enter the original remaining
payouts in dollars. The number of name, stack and prize fields follows the player
count. Use zero for an unpaid place. Everyone still playing must be included;
RSVP does not track tournament eliminations. Commish can use closed games;
players see games with RSVPs open, consistent with the public on/off switch.

The standalone calculator at `/icm.html?event=<stable-event-id>` uses exact
Malmuth–Harville enumeration of at most 120 finishing orders. Currency input is
parsed into integer cents. Largest fractional remainders allocate sub-cent
residue, with deterministic ties by stack and selection order; displayed payouts
sum to the full entered prize pool. No whole-dollar rounding or held-back prize
option is included. Enter collected bounty money rolled into the prize pool on
its own optional line. It is added in the original payout proportions and shown
separately in the result and copied summary. Leave already-paid money and
bounties that are still separate out of the calculation.

Calculation inputs and results remain in the tab’s memory. There is no write API,
new database table, payment action, automatic notification, or change to RSVP,
Cashier or the canonical result pipeline. Copy results provides a proposed deal
for the table to review. Static numeric guards cap the combined pool at
$1,000,000,000 and require safe whole-chip totals and descending original prizes.

The result cue is the exact existing Cashier clip, copied from
`cashier/public/audio/payment-confirmed.m4a` to
`rsvp/public/assets/pay-that-man-his-money.m4a`. It is the owner-selected Rounders
“Pay that man his money” sound (approximately 2.69 seconds); original provenance
is recorded in `cashier/public/audio/README.md`. It plays only after a successful
calculation, with a Replay sound button and non-blocking audio recovery. Audio is
unlocked within a user tap for Safari/iOS and served locally. No Yarn request is
made by the app.

Validation covers the [ICMIZER published example](https://www.icmizer.com/icmcalculator/),
a heads-up closed form, 2–5-player conservation and chip scaling, flat payouts,
unpaid places, fractional cents, extreme stacks, invalid inputs, game visibility,
new-tab/app navigation and audio recovery. Browser review uses disposable local
games and never creates a production event or payment.
