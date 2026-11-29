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

## Automation transition

The repository's old GitHub Pages jobs and registration satellite workflow have
not been reconnected to Cloudflare while GitHub is restricted. They are not the
production publishers. Local checked Cloudflare deployment is the current path.
After reinstatement, Site Maintenance must replace their transport with these
same projects, using a separately approved scoped CI credential and retaining
every build/data/browser/visual/privacy/staleness check. Retire the old satellite
publication trigger as part of that coordinated change. A passing old workflow
does not establish that Cloudflare was updated. Do not point domains back to GitHub.

Registration still sends submissions/photos directly to the existing FormSubmit
endpoint and Gmail inbox. No test application or RSVP write is needed for hosting
verification. Keep per-player identity/avatar approval and all financial/history
boundaries intact.
