#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

# A fresh checkout must match all generated files, including new parsed events
# that the packager would otherwise miss because they are not yet tracked.
changes=$(git status --porcelain=v1 --untracked-files=all)
if [[ -n "$changes" ]]; then
  printf '%s\n' 'The rebuilt site files differ from the checked-in revision:' "$changes" >&2
  printf '%s\n' 'On the topic branch, run bash scripts/run-data-build.sh, node scripts/build-gallery-manifest.mjs, and bash scripts/run-quality-gates.sh. Review and commit the generated updates in the same PR.' >&2
  exit 1
fi
