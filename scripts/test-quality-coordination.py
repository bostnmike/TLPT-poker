#!/usr/bin/env python3
"""Regression guards: only checked immutable packages may reach Cloudflare."""
import re
import json
import unittest
import subprocess
import sys
import tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]


def coordination_errors(pipeline, quality):
    errors = []
    def require(ok, message):
        if not ok:
            errors.append(message)
    require("\n  push:" not in quality, "PR checks must not race the main publisher")
    require("\n  pull_request:" in quality and "\n  workflow_dispatch:" in quality,
            "independent PR/manual checks are required")
    require("branches: [main]" in pipeline and "if: github.ref == 'refs/heads/main'" in pipeline,
            "only main can publish")
    require("cancel-in-progress: false" in pipeline, "release order must be serialized")
    paths = lambda text: set(re.findall(r'^      - "([^"]+)"$', text, re.M))
    require(paths(pipeline) == paths(quality), "main and PR path coverage must match")
    for path in ["images/**", "media/**", "audio/**", "fonts/**", "data/events.json", "data/coffee-consumption.json", "pnpm-lock.yaml", "templates/site/**", "site-src/**"]:
        require(path in paths(pipeline), f"missing release input: {path}")
    for path in ["data/parsed/events/**", "data/generated/**", "knockouts.json",
                 "knockout-events-full.json", "knockout-name-map-full.json"]:
        require(path in paths(pipeline), f"checked-in generated corrections must trigger release checks: {path}")
    require('!images/fw/gallery-manifest.json' not in paths(pipeline),
            "approved gallery manifest corrections must trigger checks and publication")
    for text in (pipeline, quality):
        require("ref: ${{ github.sha }}" in text, "checkout must pin source, never moving main")
        for command in ["bash scripts/run-data-build.sh", "bash scripts/run-quality-gates.sh",
                        "node scripts/build-gallery-manifest.mjs", "bash scripts/check-built-site-source.sh",
                        "python scripts/package-site.py",
                        "python scripts/browser-ci.py parallel"]:
            require(text.count(command) == 1, f"exactly one canonical step required: {command}")
        require(text.find("bash scripts/run-data-build.sh") < text.find("bash scripts/run-quality-gates.sh") <
                text.find("bash scripts/check-built-site-source.sh") < text.find("python scripts/package-site.py") <
                text.find("node scripts/cloudflare-release.mjs seal --root . --source") <
                text.find("python scripts/browser-ci.py parallel") <
                text.find("node scripts/cloudflare-release.mjs verify --root . --source"),
                "build, validation, package sealing, both browser checks and exact-byte verification must stay ordered")
        require("pnpm install --frozen-lockfile --ignore-scripts" in text and
                "python scripts/browser-ci.py prepare" in text,
                "browser dependencies must be locked and available")
        require('playwright install --with-deps' not in text, 'browser CI must not reinstall Ubuntu packages per release')
        require("runs-on: ubuntu-24.04" in text, "visual runner OS must remain pinned")
        require(not any(f"python scripts/browser-ci.py {mode}" in text for mode in ("functional", "visual")),
                "both required browser suites must run in the combined step")
        require("tests/visual/**" in paths(text), "visual baselines must trigger checks")
        require("--update-snapshots" not in text, "CI must never approve its own screenshots")
        require("cache: pip" in text and "hashFiles('pnpm-lock.yaml')" in text and
                "--prefer-offline" in text, "dependency caches must stay lock-keyed")
        require("timeout-minutes: 11" in text and "timeout-minutes: 13" in text,
                "setup and the combined browser step must have bounded timeouts")
        require('python scripts/report-release-failure.py' in text, 'failures must distinguish setup from site checks')
    require('python scripts/browser-ci.py parallel --repeat-each "$VISUAL_REPEATS"' in quality and
            "VISUAL_REPEATS: ${{ inputs.visual_repeats || '1' }}" in quality and
            'options: ["1", "3"]' in quality,
            "manual visual stability rehearsal must repeat on the same checked source")
    require("needs: build" in pipeline.split("\n  deploy:")[-1], "deployment must wait for all checks")
    require("if: needs.build.outputs.ready == 'true'" in pipeline, "obsolete builds must not publish")
    require("actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9" in pipeline and
            "actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333" in pipeline,
            "Cloudflare must receive this run's immutable checked artifact")
    require(pipeline.count("cloudflare/wrangler-action@953926a2e2182532811c01a25e53647d93bf07c0") == 2,
            "both static projects must use the pinned official publisher")
    require('pages deploy checked-release/.site-release --project-name tlpt-site --branch main' in pipeline and
            'pages deploy checked-release/.registration-release --project-name tlpt-registration --branch main' in pipeline,
            "only the two packaged existing Cloudflare projects may publish")
    require('name: cloudflare-pages-production' in pipeline and
            'secrets.CF_PAGES_API_TOKEN' in pipeline and
            'pages: write' not in pipeline and 'id-token: write' not in pipeline and
            'deploy-pages' not in pipeline and 'upload-pages-artifact' not in pipeline,
            "obsolete GitHub Pages publication must be retired")
    for text in (pipeline, quality):
        require('node registration-domain/build-cloudflare.mjs .registration-release' in text and
                'node --test registration-domain/tests/*.test.mjs' in text and
                'node scripts/cloudflare-release.mjs seal --root . --source' in text and
                'node scripts/cloudflare-release.mjs verify --root . --source' in text,
                "both static packages must be checked before and after browser tests")
    require(pipeline.find("python scripts/browser-ci.py parallel") <
            pipeline.find("node scripts/cloudflare-release.mjs verify --root . --source") <
            pipeline.find('git ls-remote --exit-code origin refs/heads/main | cut -f1') <
            pipeline.find("uses: actions/upload-artifact@cf430"),
            "only browser-tested artifacts from current main may upload")
    require("contents: write" not in pipeline + quality and
            "git push" not in pipeline + quality and "git commit" not in pipeline + quality and
            pipeline.count("persist-credentials: false") == 2 and
            quality.count("persist-credentials: false") == 1,
            "the release publisher must not be able to write source or generated files to GitHub")
    require(pipeline.count('node scripts/cloudflare-release.mjs head --expected-head "$EXPECTED_SHA"') == 3 and
            'git ls-remote --exit-code origin refs/heads/main | cut -f1' in pipeline and
            'if [ "$CURRENT_SHA" != "$SOURCE_SHA" ]; then' in pipeline,
            "stale revisions must be checked before upload and deployment")
    require('fetch-depth: 1' in pipeline and 'fetch-depth: 0' not in pipeline and
            'git fetch' not in pipeline, "release checkout must not download full history")
    require(pipeline.count("ref: ${{ github.sha }}") == 2 and
            pipeline.count("EXPECTED_SHA: ${{ github.sha }}") == 3,
            "both checkouts and all deployment head guards must use the same tested source")
    require('node scripts/cloudflare-release.mjs live --root checked-release --source "$SOURCE_SHA"' in pipeline,
            "production release must be verified")
    require(not any(x in pipeline.split("\n  replace_superseded:")[0] + quality for x in
                    ["continue-on-error:", "always()", "|| true", "git reset --hard", "--force", "git rebase"]),
            "failures cannot be hidden and checked content cannot be rebased/replaced")
    require("needs: [build, deploy]" in pipeline and
            "needs.build.outputs.superseded == 'true' || needs.deploy.outputs.superseded == 'true'" in pipeline,
            "replacement requires an explicit superseded result, never a failed test")
    require('gh workflow run tlpt-update.yml --repo "$GITHUB_REPOSITORY" --ref main' in pipeline,
            "superseded releases must queue current main through all original gates")
    require("if: steps.head.outputs.current == 'true'" in pipeline and
            "if: steps.registration_head.outputs.current == 'true'" in pipeline and
            "if: steps.final_head.outputs.current == 'true'" in pipeline,
            "fresh main checks must authorize each publication and live verification")
    require('node scripts/cloudflare-release.mjs preflight --root checked-release' in pipeline and
            'node scripts/cloudflare-release.mjs verify --root checked-release' in pipeline and
            'node scripts/cloudflare-release.mjs live --root checked-release' in pipeline and
            'node registration-domain/verify-live.mjs "$SOURCE_SHA"' in pipeline,
            "existing project bindings, privacy, content and registration must be verified")
    require('".github/workflows/**"' not in pipeline + quality,
            "app workflow changes must not invoke the full public visual gate")
    return errors


class ReleaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pipeline = (ROOT / ".github/workflows/tlpt-update.yml").read_text()
        cls.quality = (ROOT / ".github/workflows/site-quality.yml").read_text()

    def test_current_contract(self):
        self.assertEqual(coordination_errors(self.pipeline, self.quality), [])

    def test_browser_environment_guards(self):
        subprocess.run([sys.executable, str(ROOT/'scripts/test-browser-ci.py')], check=True)
        subprocess.run([sys.executable, str(ROOT/'scripts/test-local-linux-checks.py')], check=True)
        subprocess.run(['node', '--test', str(ROOT/'scripts/test-run-browser-gates.cjs')], check=True)
        runner = (ROOT / 'scripts/run-browser-gates.cjs').read_text()
        self.assertIn("'test-sunday-games-browser.cjs'", runner,
                      'Optional Sunday lifecycle must remain a required public-artifact check')

    def test_cloudflare_transport_and_registration_owner(self):
        registration = (ROOT / '.github/workflows/registration-checks.yml').read_text()
        self.assertNotIn('\n  publish:', registration)
        self.assertNotIn('git -C publisher push', registration)
        self.assertNotIn('REGISTRATION_PUBLISH_SSH_KEY', registration)
        config = json.loads((ROOT / 'cloudflare-pages.json').read_text())
        self.assertEqual(config['accountId'], '4d5ea071300fa71b8fa947c06d8ba314')
        self.assertEqual(config['projects']['main']['name'], 'tlpt-site')
        self.assertEqual(config['projects']['registration']['name'], 'tlpt-registration')
        self.assertEqual(config['branch'], 'main')
        self.assertIn('node --test scripts/test-cloudflare-release.mjs',
                      (ROOT / 'scripts/run-quality-gates.sh').read_text())

    def test_visual_gate_keeps_review_and_coverage_contract(self):
        config = (ROOT / 'tests/visual/playwright.config.cjs').read_text()
        suite = (ROOT / 'tests/visual/site.spec.cjs').read_text()
        package = json.loads((ROOT / 'package.json').read_text())
        self.assertEqual(package['scripts']['test:visual'],
                         'playwright test --config tests/visual/playwright.config.cjs')
        self.assertIn("updateSnapshots: 'none'", config)
        self.assertIn('[1440, 820, 390, 320]', config)
        self.assertIn('maxDiffPixels: 30', config)
        self.assertIn('threshold: 0.15', config)
        self.assertIn('retries: 0', config)
        self.assertIn("mask: [target.locator('audio')]", suite)
        self.assertIn('test.info().outputPath', suite)
        self.assertNotIn('writeFile', suite)
        for scene in ['rules badges and avatars', 'trophy dropdown above artwork',
                      'form lab axis dropdown', 'dashboard help dialog',
                      'Norm inline player and read-me', 'shared navigation expanded and footer']:
            self.assertIn(scene, suite)
        self.assertIn("return route.abort()", suite)
        self.assertIn("page.clock.setFixedTime", suite)
        self.assertNotIn('addStyleTag', suite)

    def test_regression_guards(self):
        for before, after in [
            ("needs: build", "needs: missing"),
            ("ref: ${{ github.sha }}", "ref: main"),
            ("fetch-depth: 1", "fetch-depth: 0"),
            ("git ls-remote --exit-code origin refs/heads/main | cut -f1", "git fetch origin main"),
            ('if [ "$CURRENT_SHA" != "$SOURCE_SHA" ]; then', 'if false; then'),
            ("python scripts/browser-ci.py parallel", "echo skipped"),
            ("python scripts/browser-ci.py parallel", "python scripts/browser-ci.py functional"),
            ("python scripts/browser-ci.py parallel", "python scripts/browser-ci.py visual"),
            ("node scripts/cloudflare-release.mjs seal --root . --source", "echo unsealed"),
            ("python scripts/browser-ci.py prepare", "echo skipped-setup"),
            ("runs-on: ubuntu-24.04", "runs-on: ubuntu-latest"),
            ("bash scripts/run-quality-gates.sh", "echo skipped"),
            ("bash scripts/check-built-site-source.sh", "echo unchecked-source"),
            ('node scripts/cloudflare-release.mjs head --expected-head "$EXPECTED_SHA"', 'echo unchecked'),
            ("cancel-in-progress: false", "cancel-in-progress: true"),
            ("cloudflare/wrangler-action@953926a2e2182532811c01a25e53647d93bf07c0", "echo skipped"),
            ('      - "media/**"\n', ""),
            ('      - "data/generated/**"\n', ""),
            ('echo "ready=true"', 'git push origin HEAD:main\n          echo "ready=true"'),
            ("EXPECTED_SHA: ${{ github.sha }}", "EXPECTED_SHA: main"),
        ]:
            with self.subTest(regression=before):
                self.assertTrue(coordination_errors(self.pipeline.replace(before, after), self.quality))

    def test_shallow_publication_requires_committed_outputs_and_current_source(self):
        # Exercise real Git against disposable local repos, never GitHub/main.
        with tempfile.TemporaryDirectory(prefix='tlpt-shallow-release-') as directory:
            root = Path(directory)
            remote, author, release = (root / name for name in ('remote.git', 'author', 'release'))

            def git(cwd, *args, check=True):
                return subprocess.run(['git', '-c', 'user.name=Release Test',
                                       '-c', 'user.email=release-test@example.invalid', *args],
                                      cwd=cwd, text=True, capture_output=True, check=check)

            git(root, 'init', '--bare', str(remote))
            git(root, 'init', '-b', 'main', str(author))
            git(author, 'remote', 'add', 'origin', remote.as_uri())
            (author / 'scripts').mkdir()
            source_check = 'scripts/check-built-site-source.sh'
            (author / source_check).write_bytes((ROOT / source_check).read_bytes())
            (author / 'generated.txt').write_text('checked-in output')
            (author / '.gitignore').write_text('/.site-release/\n')
            git(author, 'add', 'scripts', 'generated.txt', '.gitignore')
            for version in range(3):
                (author / 'source.txt').write_text(str(version))
                git(author, 'add', 'source.txt')
                git(author, 'commit', '-m', f'Source {version}')
            git(author, 'push', 'origin', 'HEAD:main')
            source_sha = git(author, 'rev-parse', 'HEAD').stdout.strip()

            git(root, 'init', str(release))
            git(release, 'remote', 'add', 'origin', remote.as_uri())
            git(release, 'fetch', '--no-tags', '--depth=1', 'origin', source_sha)
            git(release, 'checkout', '--detach', 'FETCH_HEAD')
            self.assertEqual(git(release, 'rev-list', '--count', 'HEAD').stdout.strip(), '1')

            def remote_head():
                return git(release, 'ls-remote', '--exit-code', 'origin', 'refs/heads/main').stdout.split()[0]

            self.assertEqual(remote_head(), source_sha)
            (release / '.site-release').mkdir()
            (release / '.site-release/index.html').write_text('<p>Checked package</p>')

            def check_source():
                return subprocess.run(['bash', source_check], cwd=release, text=True, capture_output=True)

            self.assertEqual(check_source().returncode, 0, 'Ignored package files may be built')
            (release / 'generated.txt').write_text('stale tracked output')
            self.assertNotEqual(check_source().returncode, 0)
            git(release, 'add', 'generated.txt')
            self.assertNotEqual(check_source().returncode, 0, 'Staged changes still differ from the checked commit')
            git(release, 'restore', '--source=HEAD', '--staged', '--worktree', 'generated.txt')
            (release / 'new-parsed-event.json').write_text('{}')
            missing_output = check_source()
            self.assertNotEqual(missing_output.returncode, 0)
            self.assertIn('new-parsed-event.json', missing_output.stderr)
            self.assertIn('commit the generated updates in the same PR', missing_output.stderr)
            (release / 'new-parsed-event.json').unlink()
            self.assertEqual(check_source().returncode, 0)

            # A newer source after the build must still block the stale release.
            (author / 'source.txt').write_text('newer source')
            git(author, 'commit', '-am', 'Concurrent update')
            git(author, 'push', 'origin', 'HEAD:main')
            self.assertNotEqual(remote_head(), source_sha, 'An obsolete source must not publish')
            self.assertEqual(git(release, 'rev-parse', 'HEAD').stdout.strip(), source_sha)

    def test_single_manifest_writer(self):
        diagnostic = (ROOT / ".github/workflows/build-gallery-manifest.yml").read_text()
        self.assertNotIn("\n  push:", diagnostic)
        self.assertNotIn("git push", diagnostic)
        self.assertIn("git diff --exit-code", diagnostic)

    def test_product_isolation(self):
        cashier = (ROOT / ".github/workflows/cashier-checks.yml").read_text()
        self.assertNotIn("bash scripts/run-quality-gates.sh", cashier)
        for command in ("pnpm check", "pnpm test:integration", "scripts/test-recovery.py --product cashier"):
            self.assertIn(command, cashier)
        for source in (ROOT / "rsvp/scripts").glob("*.mjs"):
            self.assertNotIn("../cashier/", source.read_text(), str(source))
        self.assertIn("working-directory: rsvp", (ROOT / ".github/workflows/rsvp-checks.yml").read_text())

    def test_cross_app_contract_blocks_cashier_publication(self):
        cashier = (ROOT / '.github/workflows/cashier-checks.yml').read_text()
        rsvp = (ROOT / '.github/workflows/rsvp-checks.yml').read_text()
        joint = (ROOT / '.github/workflows/app-compatibility.yml').read_text()
        for workflow in (cashier, rsvp):
            self.assertIn('uses: ./.github/workflows/app-compatibility.yml', workflow)
        self.assertIn('node scripts/test-app-feed-contract.mjs', (ROOT / 'scripts/run-quality-gates.sh').read_text())
        self.assertIn('needs: [test, compatibility]', cashier)
        self.assertIn('node rsvp/scripts/test-closeout-integration.mjs', joint)
        self.assertIn('node scripts/test-app-feed-contract.mjs', joint)
        self.assertIn('workflow_call:', joint)
        self.assertIn('timeout-minutes: 10', joint)
        self.assertNotIn('--remote', joint)
        self.assertNotIn('secrets: inherit', cashier + rsvp + self.quality)
        self.assertNotIn('continue-on-error', joint)
        for workflow in (cashier, rsvp):
            self.assertEqual(workflow.count('pnpm audit --audit-level high'), 1)
            self.assertEqual(workflow.count('.github/workflows/app-compatibility.yml'), 3)
        routing = (ROOT / '.github/workflows/quality-routing.yml').read_text()
        self.assertIn('pull_request:', routing)
        self.assertNotIn('paths:', routing, 'Cheap wiring guard must report on every PR')

    def test_generated_shell_uses_single_guarded_publisher(self):
        runner = (ROOT / 'scripts/run-data-build.sh').read_text()
        self.assertEqual(runner.count('scripts/build-site-shell.py'), 1)
        for workflow in (self.pipeline, self.quality):
            self.assertEqual(workflow.count('bash scripts/check-built-site-source.sh'), 1)
        self.assertIn('synchronize(check=True)', (ROOT / 'scripts/package-site.py').read_text())
        diagnostic = (ROOT / '.github/workflows/rotate-shared-css-cache.yml').read_text()
        self.assertNotIn('git push', diagnostic)
        self.assertNotIn('contents: write', diagnostic)
        registration = (ROOT / '.github/workflows/registration-checks.yml').read_text()
        self.assertEqual(registration.count("'templates/site/**'"), 2)
        self.assertEqual(registration.count("'site-src/**'"), 2)
        self.assertIn('canonicalSource()', (ROOT / 'registration-domain/build.mjs').read_text())


if __name__ == "__main__":
    unittest.main()
