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
all gates. Generated data, reports, gallery manifest and site bundles are included
in the approved PR. Prepare them on the topic branch with
`bash scripts/run-data-build.sh`, `node scripts/build-gallery-manifest.mjs` and
`bash scripts/run-quality-gates.sh`. Both PR and main checks rebuild and require
the checkout to match the committed source, including new generated files.
The site publisher has read-only GitHub access. Accepted upload alone is
insufficient: main/www receipts and runtime
asset hashes plus both registration forms/shared assets must verify. Delivery
propagation is polled at most six times, ten seconds apart; this does not retry
quality assertions, builds or uploads. Save the workflow's verified release receipt.

`registration-checks.yml` is validation-only. The former satellite marker-push,
hourly GitHub publisher and GitHub Pages deployment transport are retired; do not
reactivate them or restore DNS to GitHub. Keep historical repositories and records.
The checked local release procedure above and independent Linux runner remain the
fallback when GitHub is unavailable.

### External media boundary

`media.tlpt.org` is the custom domain of the existing R2 Standard bucket
`tlpt-marchand-public-media`, not a Pages project. Original `tlpt.org` image-path
redirects remain intact. The November 28 completion verified all 1,348 objects:
871 originally registered files plus 477 separately hosted library images.

Both `scripts/marchand-external-media.json` and
`data/marchand-photo-library.json` are required; neither inventory alone covers
the collection. Current photograph, COA and evidence links use the canonical
Cloudflare media origin. Historical sourceData remains unchanged; archived
GitHub URLs are preserved as source evidence, not current delivery dependencies.
`node scripts/marchand-media-host.mjs` verifies the union's public byte counts
and hashes before PR acceptance and production publication.

Upload approved objects and verify every destination before publishing new
associations. Preserve existing objects and revoke temporary upload credentials
after verification. Bucket upload access is separate from the Pages-only CI
credential; Pages publication does not grant R2 access or change R2 billing.

### Automated approved-media staging

The publishing chat owns the complete approved handoff: prepare an isolated
source change, stage any new external media, run PR checks, merge the approved
exact revision once green, and follow the automatic main release to its verified
live receipt. Routine tests, merges and publication within an existing content
approval do not need another content-approval question. New player identity/avatar
approval and explicitly separate access permissions remain required.

`publish-approved.yml` removes manual check-watching/merging after that approval.
Dispatch it on main with the PR number and its exact approved head hash. Only
same-repository, open non-draft PRs targeting main qualify. The branch must already
include current main. RSVP/Cashier source or app workflow changes (including renamed
files) are refused by this queue; their owners retain their separate Worker release
procedures. This avoids a bot merge silently suppressing an app's push-triggered
publisher. Static registration-domain content belongs to the shared site pipeline.
The queue waits at most 30 minutes for required site/routing
checks and every other reported check, stops on any failure, and rechecks content,
checks and base before merging with the exact-head constraint. A changed head or
advanced main holds the request for a checked refresh; it does not silently approve
new content. The bot explicitly dispatches the existing main publisher because a
GITHUB_TOKEN merge does not itself trigger push workflows. The queue has no
Cloudflare credential, bypass route or direct production deploy. Its success means
the checked publisher was queued, not that the live deployment finished; require
the ordinary verified release receipt. The bot merges through GitHub's ordinary PR
merge API and needs no branch-protection exception.

`stage-approved-media.yml` provides the missing external-media step. After content
approval, dispatch it on `main` with full immutable site and image-library commit
hashes. Its trusted main script reads only registered public images from those
pinned revisions. It never executes candidate code or uploads raw/master files.
The two library inventories must agree exactly; the existing 871-file external
inventory remains part of the same union. `plan` mode requires no credential.

`stage` mode requires a separately approved Object Read & Write connection limited
to existing bucket `tlpt-marchand-public-media`, stored as `R2_ACCESS_KEY_ID` and
`R2_SECRET_ACCESS_KEY` in a **main-branch-only** environment named
`cloudflare-media-staging`. This persistent connection is an activation prerequisite,
not granted by the earlier 24-hour repair. Do not broaden the Pages token or reuse
the revoked temporary token. Keep all credentials out of source and local receipts.

The uploader verifies all existing public hashes, validates the full missing-file
batch against pinned source bytes before any write, authenticates the bucket
connection, rechecks trusted main immediately before each PUT, and uses atomic
`If-None-Match: *` creation. Approved content and trusted uploader revisions remain
separate. The Object Read & Write credential is bucket-wide; create-only behavior
is enforced by this reviewed uploader, not by a put-only credential scope.
It never overwrites or
deletes. Conflicting replacements require a separately reviewed/versioned path;
do not silently relax this rule. Each batch is bounded to 100 new images / 256 MiB.
Signed readback, fresh public full-union verification, and all actual bare/versioned
R2 and original TLPT URLs from the approved manifests are mandatory on every stage,
even when zero objects are missing. The existing Cloudflare zone Dynamic Redirect
rule already routes `/images/pucks/` and `/images/marchand-games/` to the same R2
path with status 307 and the query preserved. Staging requires the exact redirect
Location and then verifies the destination bytes before site publication.
A cached visitor URL failure blocks the handoff; a random cache-busting success
cannot clear it, including on a subsequent zero-missing run. Attempts are recorded before PUT, acceptance
after a response, and verified readback separately. Ambiguous or partial uploads
are preserved for authenticated reconciliation; a failed check blocks the handoff. The ordinary
PR/main media gate remains unchanged and still runs after Linux screenshots.

After the original content approval, dispatch with the actual pinned hashes:

```sh
gh workflow run stage-approved-media.yml --ref main \
  -f source_sha=APPROVED_SITE_COMMIT -f library_sha=APPROVED_LIBRARY_COMMIT -f mode=stage
```

Wait for its receipt before creating/refreshing the site PR checks. A staging
success is not a site release: the normal full PR/main gates and live Cloudflare
verification still follow. Failures remain visible in GitHub Actions; no assertion
retries, screenshot approvals or new backup/intake schedules are introduced.

Verification before activation: run the full repository quality suite and PR
Linux/browser gates, `node --test scripts/test-media-staging-http.mjs` with the
existing local rclone binary, the read-only live plan, and
`node scripts/verify-marchand-delivery.mjs`. The disposable integration uses dummy
keys and actual loopback HTTP/S3, covers create/readback/public URLs, wrong signature,
existing protection, unknown outcomes, failed readback/reconciliation, stale cache
with zero missing and superseded source. It stops its server and removes its own
temporary directory. This is not a real credentialed Cloudflare write test; that
remains explicitly pending while production staging access is off.

Registration still sends submissions/photos directly to the existing FormSubmit
endpoint and Gmail inbox. No test application or RSVP write is needed for hosting
verification. Keep per-player identity/avatar approval and all financial/history
boundaries intact.
