# GitHub-independent Linux browser checks

The local runner executes the existing CI browser tests, without GitHub login,
Actions, a repository download or a paid service. It uses the same immutable
Playwright image and `linux/amd64` container, browser/package versions, reviewed
font hashes, frozen public fixtures, screenshot references, limits and timeouts.
The Apple Silicon Mac uses a dedicated Colima/VZ VM with Rosetta; the preflight
still requires Linux and an x64 process. Architecture checks are never spoofed.

## Run a check

First build and validate the source using the existing authoritative runners,
then package it with `python3 scripts/package-site.py`. Do not rebuild or edit
the package while a check is running.

From this repository, run:

```sh
python3 scripts/local-linux-checks.py all \
  --source /absolute/path/to/approved-checkout \
  --runtime /absolute/path/to/private-ops/linux-runner/runtime.json \
  --output /absolute/path/to/a/new/report-directory \
  --offline
```

The mode can be `prepare` (preflight), `functional`, `visual`, or `all`.
Every mode runs the original environment preflight first. `all` then runs the
complete functional suite and the original screenshot suite. A nonzero exit
blocks publication. No failed assertion is retried or baseline regenerated.
Reports include the exact source commit, source snapshot digest, public artifact
digest, image pin, gate results and logs; visual differences remain available in
`browser-results`. A passing `prepare` is not a passing visual/functional gate.

The Mac project's stable launcher is `automation/site-release/linux-checks.py`.
It supplies the private local runtime configuration and creates a new report
directory automatically. It verifies a checksum-pinned installed copy of the
tested driver under `private-ops/linux-runner/tools`; the development worktree
is not a runtime dependency. Update that installed copy/checksum only from a
tested source revision. Use an explicit `--source` so an old working branch
cannot silently become the release source. Its default is offline `all`.

The VM starts on demand and stops after the run to return its memory to the Mac.
`--keep-running` is available for a deliberate multi-step verification session.
The Mac must be awake; these checks do not provide an always-on cloud service.

## Cache and isolation

The runner shares only `private-ops/linux-runner/workspace` with the dedicated VM.
It never shares the home folder, SSH agent, live app/publisher credentials or
Docker socket with a test container. It does not change the global Docker context.
The saved profile has four CPUs, 8 GiB RAM and a 30 GiB virtual disk. No login
service, subscription, account connection or production setting is required.

Each run copies tracked source and the receipt-verified public artifact into a
new isolated input directory. Untracked files, `.git`, and the project's separate
private-operations folders are not copied. Every public artifact file must match
its tracked source snapshot as well as its receipt; editing source after packaging
cannot silently test an older public page.
Test containers mount that input and the dependency cache read-only, with only
their report directory writable. The checked source and screenshot references
therefore cannot be rewritten by a test. A lock prevents overlapping runs from
modifying the shared cache. The temporary input is removed after results are saved.
An overlapping invocation exits with a `BLOCKED` receipt and leaves the existing
run and VM untouched. Wait for that run to finish before starting another.

Browser checks use `--network none`; they cannot reach GitHub, production APIs,
registration or payment endpoints. The tests use the same frozen public fixtures
as CI and a server listening inside the container. No VM/container ports are
published to the network.

The exact image and locked dependencies are cached locally. Dependencies are
keyed by image, package file and lockfile hashes. Offline mode refuses missing or
stale caches rather than downloading a replacement or using a different version.
After an intentional image/lockfile upgrade, run once without `--offline` (or use
the project launcher's `--bootstrap`) to cache the approved replacements. Only
that setup phase downloads packages; the actual checks always have no network.
Package lifecycle scripts and extra browser downloads are disabled during setup.

## One-time Mac setup

Install the official Homebrew `colima` and `docker` packages. Create a dedicated
`tlpt-visual` profile, with only the workspace mounted, SSH-agent/config sharing
disabled, global context activation disabled and no port forwarder. On Apple
Silicon use VZ, VirtioFS and the already installed Rosetta support. The private
runtime JSON identifies that profile, its local Unix socket, Colima/config paths
and the one workspace. The driver rejects remote Docker endpoints and broad
home/source workspace mounts.

The original GitHub CI commands remain unchanged. This local path is an additional
execution venue for the same gates, not a waiver. Retain both paths after GitHub
access returns. Publish only the exact package whose successful report is checked;
an old report or a passing source push is not evidence for a new artifact.
