# Cloudflare static hosting and recovery

Effective November 28, 2026, Cloudflare Pages is the primary host:

| Public address | Direct Upload project | Production branch |
| --- | --- | --- |
| https://tlpt.org and https://www.tlpt.org | tlpt-site | main |
| https://register.tlpt.org | tlpt-registration | main |

Account: `4d5ea071300fa71b8fa947c06d8ba314`. Zone: `tlpt.org`.
These static projects use the existing Free plan, with no Functions, databases
or new Workers. RSVP, Cashier, FormSubmit, the Gmail intake and Marchand's
external media storage retain their existing services and ownership.
Keep the registered Marchand redirect rules and all unrelated DNS records.

## Release procedure

1. Use an isolated checkout of the latest approved source. Verify main has not
   advanced; if GitHub is unavailable, record the last verified approved source
   and obtain a reliable head comparison before asserting it is the latest.
2. Run the existing data/gallery build, complete static/data quality suite,
   `scripts/package-site.py`, functional browser gates and applicable reviewed
   visual gates. Never retry assertions or regenerate references to clear a failure.
   Hosting-only recovery of unchanged content may retain the successful exact-source
   Linux visual evidence, alongside fresh local artifact/browser verification.
   The [local Linux runner](local-linux-checks.md) can execute the same required
   browser/screenshot gates independently of GitHub. Its report must match the
   exact artifact digest being uploaded; keep its input frozen throughout testing.
3. Build the registration package with
   `node registration-domain/build-cloudflare.mjs .registration-release`.
   Run its existing tests. This preserves the approved form and adds only the
   source marker and existing branded 404 page with the correct main-site base.
4. Verify `.site-release/release.json` against the exact file count/content digest.
   Only `.site-release` and `.registration-release` may be uploaded. Never upload
   the repository, raw imports, private operations, app source or credentials.
5. Use `wrangler pages deploy .site-release --project-name tlpt-site --branch main`
   and the corresponding `.registration-release` command for `tlpt-registration`.
   Attach the exact source SHA with `--commit-hash`. Do not recreate the projects,
   use Git integration, or add Workers permissions to resolve a Pages-only error.
6. Verify public `release.json`, registration `source-revision.txt`, exact form
   content/shared assets, desktop/mobile pages, poster hashes and read-only app
   feed adoption. `node registration-domain/verify-live.mjs <source-sha>` remains
   required. Its strict HTML check permits only Cloudflare consuming the existing
   email_off comment pair on either Cloudflare host; form/scripts remain exact.
7. Save the deployment URLs, source comparison, checks and screenshots outside
   the public package. Roll back only to a previously checked Cloudflare deployment.

For the local Mac, the Pages-only sign-in uses the private configuration directory
`private-ops/cloudflare-pages-auth` via `XDG_CONFIG_HOME`. This leaves the existing
app connection unchanged. Its token is private; do not copy it into the repository,
chat messages, CI secrets or receipts. The approved scope is Pages publishing plus
basic account lookup. Existing app/D1 permissions are not part of this connection.

## Gated GitHub publishing

The transport migration in `.github/workflows/tlpt-update.yml` replaces the
GitHub Pages publisher with Direct Upload to the two existing projects pinned in
`cloudflare-pages.json`. Do not call the connection active until the environment
credential is installed and a complete main run passes live verification.

The one main pipeline retains the complete data/static, functional and pinned
Linux screenshot gates. It builds both public packages before browser checks,
seals their exact source/inventory/hashes, and rejects changes afterwards. Only
those packages and the sealed manifest enter the deployment artifact. The
publisher revalidates the public-path policy, approved registration form, source,
symlink/Functions exclusions and exact bytes after downloading that same-run
artifact. It never uploads the checkout.

Production uses environment `cloudflare-pages-production`, restricted to `main`,
with a separate account-scoped **Cloudflare Pages Edit only** token in environment
secret `CF_PAGES_API_TOKEN`. Never store the Mac's interactive OAuth connection in
Actions. The publisher needs no DNS, R2, Workers, D1 or billing permissions. It
preflights the existing project/domain/branch bindings; it cannot silently switch
projects, hosts or accounts. Official Wrangler and artifact actions are pinned,
and Wrangler itself is version-pinned.

Fresh GitHub main checks precede each of the two uploads and live verification.
A superseded run skips the remaining publication and queues current main through
all gates. A normal fast-forward-only bot commit may retain tested generated
outputs; the manifest still identifies the exact input source, not an untested
rebuild. Accepted upload alone is insufficient: main/www receipts and runtime
asset hashes plus both registration forms/shared assets must verify. Delivery
propagation is polled at most six times, ten seconds apart; this does not retry
quality assertions, builds or uploads. Save the workflow's verified release receipt.

`registration-checks.yml` is validation-only. The former satellite marker-push,
hourly GitHub publisher and GitHub Pages deployment transport are retired; do not
reactivate them or restore DNS to GitHub. Keep historical repositories and records.
The checked local release procedure above and independent Linux runner remain the
fallback when GitHub is unavailable.

### External media boundary

`media.tlpt.org` is the existing R2 custom domain, not a Pages project. Registered
local-path redirects and their verified inventory remain intact. The separately
hosted Marchand photo library still has working absolute GitHub image URLs; its
477 objects were not part of the original 871-object R2 inventory. Do not rewrite
those origins until every destination is uploaded and verified against the
approved library hashes through the media owner's separate release. A Pages CI
credential must never be reused for that repair. Neither Pages publication nor
this migration changes R2 billing or grants bucket access.

Registration still sends submissions/photos directly to the existing FormSubmit
endpoint and Gmail inbox. No test application or RSVP write is needed for hosting
verification. Keep per-player identity/avatar approval and all financial/history
boundaries intact.

## Marchand production media

The existing R2 Standard bucket `tlpt-marchand-public-media` serves `https://media.tlpt.org/`. Both the tracked-file inventory in `scripts/marchand-external-media.json` and separate photo-library inventory in `data/marchand-photo-library.json` are required; neither alone covers the collection. Upload approved objects before publishing associations, verify every public size/hash, preserve existing objects and revoke temporary upload credentials after verification. `node scripts/marchand-media-host.mjs` verifies the union before PR approval and production publication. Historical sourceData remains unchanged; active evidence links resolve through the canonical media origin. GitHub image-host URLs are archival references, not current delivery dependencies.
