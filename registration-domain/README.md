# Registration address

Cloudflare Pages project `tlpt-registration` serves the unlisted form at
https://register.tlpt.org/. Its Cloudflare DNS CNAME points to
`tlpt-registration.pages.dev`. The main site uses the separate `tlpt-site`
project; existing Cashier and RSVP services must not change.
See [the current hosting/release procedure](../docs/cloudflare-hosting.md).

The form's source of truth is still this repository's `register.html`.
`build.mjs` generates the approved static registration HTML: main-site
assets/navigation, local skip link, and a branded FormSubmit success URL.
Shared navigation and script/style versions are rendered through
`scripts/build-site-shell.py --page register.html` (Python 3, standard library).
This does not rewrite source files. The satellite therefore uses the same menu
and content hashes even before the main publisher commits generated HTML.
Template, renderer and shared CSS/JS changes also trigger registration checks.
The shared `style.css` hash is derived from `site-src/` when needed, so a
source-only stylesheet edit does not leave this domain using a stale cache key.
Source-section/manifest changes also trigger the main gated publisher.
`build-cloudflare.mjs` wraps that same build with a source-revision marker and
the existing branded 404 page. Upload only its output directory to Cloudflare.
No registration Worker or runtime database is needed.

The existing registration tests and dual-domain verification remain mandatory.
Publish the exact checked source to Cloudflare and verify both public registration
addresses plus the shared CSS/JS. A successful source push alone is not completion.
The main TLPT pipeline builds, seals, tests and publishes both Cloudflare packages
together. Activation requires its separate Pages-only environment credential and
a verified complete main run. Registration checks are validation-only; the old
GitHub satellite publisher is retired. The checked local procedure remains the
fallback. See the hosting procedure for the exact credential and activation proof.
The displayed contact address uses Cloudflare's documented per-address
`<!--email_off-->` exemption so the root domain does not inject an email link
and decoder script. Verification accepts the exact canonical root HTML or that
same HTML with only the exemption's two comments consumed by Cloudflare on either host.
Every other byte, the contact address, form action and shared assets remain
compared exactly. The revision marker retains its exact/verified-ancestry check.
Never expand this into general HTML normalization
or disable the zone-wide security setting.
See https://developers.cloudflare.com/waf/tools/scrape-shield/email-address-obfuscation/.

## Previous GitHub publisher — recovery reference only

Do not reactivate the old manual/hourly GitHub publisher or use it as evidence of
a Cloudflare release. Main no longer writes a satellite source marker or reads
`REGISTRATION_PUBLISH_SSH_KEY`; the historical repository/key is not part of the
Cloudflare publication path. Do not rotate or reuse that legacy key for Pages.
No DNS change is needed. Shared assets still load directly from the main site and need no separate copy.

## Intake and checks

Submissions, JSON and photos still go directly to FormSubmit and the same Gmail
inbox. No registration details are stored in either GitHub repository. The legacy
https://tlpt.org/register.html also continues working. The form is unlisted, not
password protected, and retains its no-index metadata and restrictive robots.txt.

Checks:

    node --test registration-domain/tests/*.test.mjs
    node scripts/test-register-page.mjs

Build into an empty output directory:

    node registration-domain/build-cloudflare.mjs /tmp/tlpt-register-static

The retired Cloudflare registration gateway is recoverable in Git history
(commit `de6a4eca`); never remove or edit the separate cashier projects.
