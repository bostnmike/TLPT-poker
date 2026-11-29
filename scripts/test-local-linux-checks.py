"""Regression checks for the local runner's snapshot, privacy and failure boundary."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


local = module('local_checks', 'local-linux-checks.py')
ci = module('browser_ci_local_test', 'browser-ci.py')


class LocalLinuxChecksTests(unittest.TestCase):
    def artifact(self, folder, revision='a' * 40):
        folder.mkdir()
        body = b'<h1>Public site</h1>'
        (folder / 'index.html').write_bytes(body)
        digest = hashlib.sha256(b'index.html\0' + hashlib.sha256(body).digest()).hexdigest()
        receipt = {'sourceRevision': revision, 'publicFileCount': 1, 'contentSha256': digest}
        (folder / 'release.json').write_text(json.dumps(receipt))
        return receipt

    def test_changed_artifact_cannot_receive_a_passing_source_receipt(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / 'artifact'
            receipt = self.artifact(folder)
            self.assertEqual(local.artifact_receipt(folder), receipt)
            (folder / 'index.html').write_text('different unchecked page')
            with self.assertRaisesRegex(ValueError, 'differs from its release receipt'):
                local.artifact_receipt(folder)

    def test_untracked_private_files_are_not_staged(self):
        with tempfile.TemporaryDirectory() as temp:
            source, target = Path(temp) / 'source', Path(temp) / 'input'
            source.mkdir()
            self.artifact(source / '.site-release')
            (source / 'index.html').write_bytes((source / '.site-release/index.html').read_bytes())
            (source / 'tracked.txt').write_text('approved source')
            (source / 'private.local').write_text('must not be mounted')
            outputs = [str(source), 'a' * 40, b'tracked.txt\0index.html\0']
            with patch.object(local.subprocess, 'check_output', side_effect=outputs):
                report = local.freeze(source, target)
            self.assertEqual(report['sourceRevision'], 'a' * 40)
            self.assertEqual((target / 'tracked.txt').read_text(), 'approved source')
            self.assertFalse((target / 'private.local').exists())
            self.assertFalse((target / '.git').exists())

    def test_edit_after_packaging_cannot_silently_test_the_previous_public_page(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / 'source'
            source.mkdir()
            self.artifact(source / '.site-release')
            (source / 'index.html').write_text('new source, not yet packaged')
            with patch.object(local.subprocess, 'check_output', side_effect=[str(source), 'a' * 40, b'index.html\0']):
                with self.assertRaisesRegex(ValueError, 'does not match the tracked source snapshot'):
                    local.freeze(source, Path(temp) / 'input')

    def test_tracked_symlink_cannot_read_a_host_file_into_the_snapshot(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / 'source'
            source.mkdir()
            self.artifact(source / '.site-release')
            outside = Path(temp) / 'outside'
            outside.write_text('not part of source')
            (source / 'tracked.txt').symlink_to(outside)
            with patch.object(local.subprocess, 'check_output', side_effect=[str(source), 'a' * 40, b'tracked.txt\0']):
                with self.assertRaisesRegex(ValueError, 'Source symlinks'):
                    local.freeze(source, Path(temp) / 'input')

    def test_stale_artifact_is_rejected_before_source_copy(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / 'source'
            source.mkdir()
            self.artifact(source / '.site-release', revision='b' * 40)
            with patch.object(local.subprocess, 'check_output', side_effect=[str(source), 'a' * 40]):
                with self.assertRaisesRegex(ValueError, 'source revision is stale'):
                    local.freeze(source, Path(temp) / 'input')

    def test_checks_are_networkless_and_source_and_dependencies_readonly(self):
        config = ci.environment()
        command = local.browser_command(ci, config, Path('/cache'), Path('/reports'), ['node', 'script.cjs'])
        self.assertEqual(command[command.index('--network') + 1], 'none')
        self.assertIn(f'{ci.ROOT}:/work:ro', command)
        self.assertIn('/cache/node_modules:/work/node_modules:ro', command)
        self.assertIn('/reports:/work/browser-results', command)
        self.assertIn('--user', command)
        self.assertNotIn('--privileged', command)
        self.assertFalse(any('docker.sock' in value or 'GITHUB_TOKEN' in value or 'CLOUDFLARE' in value for value in command))
        self.assertNotIn('--update-snapshots', command)

    def test_dependency_download_is_separate_from_networkless_checks(self):
        command = local.browser_command(ci, ci.environment(), Path('/cache'), Path('/reports'), ['npm', 'exec'], bootstrap=True)
        self.assertNotIn('--network', command)
        self.assertIn('PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1', command)
        self.assertIn('/cache/node_modules:/work/node_modules', command)

    def test_failed_assertions_stop_after_one_process(self):
        with tempfile.TemporaryDirectory() as temp:
            run = Mock(return_value=Mock(returncode=1))
            with patch.object(local.subprocess, 'run', run):
                with self.assertRaisesRegex(RuntimeError, 'No assertion retry'):
                    local.run_logged(['test'], Path(temp) / 'visual.log', {})
            self.assertEqual(run.call_count, 1)

    def test_overlapping_run_records_blocked_without_touching_running_vm(self):
        with tempfile.TemporaryDirectory() as temp:
            report = {'status': 'RUNNING', 'gates': {}}
            path = Path(temp) / 'result.json'
            with patch.object(local.fcntl, 'flock', side_effect=BlockingIOError), patch.object(local.subprocess, 'run') as run:
                self.assertFalse(local.acquire_run_lock(Mock(), report, path))
            self.assertEqual(json.loads(path.read_text())['status'], 'BLOCKED')
            self.assertEqual(report['gates'], {})
            run.assert_not_called()

    def test_ci_entrypoint_changes_are_used_without_a_second_gate_implementation(self):
        config = ci.environment()
        planned = ['docker', 'run', config['image'], 'node', 'authoritative-new-suite.cjs', '--strict']

        def execute(mode, config, run):
            self.assertEqual(mode, 'visual')
            return run(planned, check=False).returncode

        with patch.object(ci, 'execute', execute):
            self.assertEqual(local.gate_plan(ci, config, 'visual'), planned)

    def test_unexpected_ci_plan_blocks_instead_of_silently_dropping_a_gate(self):
        with patch.object(ci, 'execute', return_value=0):
            with self.assertRaisesRegex(ValueError, 'Unexpected CI gate plan'):
                local.gate_plan(ci, ci.environment(), 'visual')


if __name__ == '__main__':
    unittest.main()
