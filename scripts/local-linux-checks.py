#!/usr/bin/env python3
"""Run the existing pinned CI browser gates on an isolated local Linux VM."""
import argparse
from datetime import datetime, timezone
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import uuid


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def artifact_receipt(folder, expected_source=None):
    if folder.is_symlink():
        raise ValueError('Artifact directory must not be a symlink')
    receipt = json.loads((folder / 'release.json').read_text())
    names = sorted(p.relative_to(folder).as_posix() for p in folder.rglob('*')
                   if p.is_file() and p.relative_to(folder).as_posix() != 'release.json')
    content = hashlib.sha256()
    for name in names:
        file = folder / name
        if file.is_symlink():
            raise ValueError('Artifact symlinks are not allowed: ' + name)
        file_hash = hashlib.sha256(file.read_bytes()).digest()
        if expected_source is not None and expected_source.get(name) != file_hash:
            raise ValueError('Artifact does not match the tracked source snapshot: ' + name)
        content.update(name.encode() + b'\0' + file_hash)
    if len(names) != receipt['publicFileCount'] or content.hexdigest() != receipt['contentSha256']:
        raise ValueError('Public artifact differs from its release receipt; rebuild before checking')
    return receipt


def freeze(source, destination):
    source = source.resolve()
    top = subprocess.check_output(['git', '-C', str(source), 'rev-parse', '--show-toplevel'], text=True).strip()
    if Path(top).resolve() != source:
        raise ValueError('Source must be the repository root')
    revision = subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip()
    receipt = artifact_receipt(source / '.site-release')
    if receipt['sourceRevision'] != revision:
        raise ValueError('Artifact source revision is stale; package the current checkout first')
    names = subprocess.check_output(['git', '-C', str(source), 'ls-files', '-z']).decode().split('\0')
    snapshot = hashlib.sha256()
    source_hashes = {}
    for name in sorted(n for n in names if n):
        relative = Path(name)
        if relative.is_absolute() or '..' in relative.parts or '.git' in relative.parts:
            raise ValueError('Unsafe tracked path: ' + name)
        file = source / relative
        if file.is_symlink():
            raise ValueError('Source symlinks are not allowed: ' + name)
        body = file.read_bytes()
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        source_hashes[name] = hashlib.sha256(body).digest()
        snapshot.update(name.encode() + b'\0' + source_hashes[name])
    shutil.copytree(source / '.site-release', destination / '.site-release')
    if artifact_receipt(destination / '.site-release', expected_source=source_hashes) != receipt:
        raise ValueError('Artifact changed while staging; no test was started')
    for name in ('node_modules', 'browser-results'):
        (destination / name).mkdir(exist_ok=True)
    return {'sourceRevision': revision, 'artifact': receipt, 'sourceSnapshotSha256': snapshot.hexdigest()}


def load_ci(snapshot):
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location('frozen_browser_ci', snapshot / 'scripts/browser-ci.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def gate_plan(ci, config, mode):
    """Obtain CI's actual command without duplicating its test entry points."""
    commands = []

    def capture(command, **kwargs):
        commands.append(command)
        return subprocess.CompletedProcess(command, 0)

    ci.execute(mode, config, run=capture)
    if len(commands) != 1:
        raise ValueError('Unexpected CI gate plan; update the adapter rather than omit a check')
    return commands[0]


def browser_command(ci, config, cache, reports, command, bootstrap=False, planned=None):
    # Reuse CI's platform, user, shared memory, fonts and selected environment.
    result = list(planned) if planned is not None else ci.container_command(config, command)
    root_mount = f'{ci.ROOT}:/work'
    if not bootstrap:
        result[result.index(root_mount)] = root_mount + ':ro'
    position = result.index(config['image'])
    mounts = ['--volume', f'{cache}/node_modules:/work/node_modules' + ('' if bootstrap else ':ro'),
              '--volume', f'{reports}:/work/browser-results']
    if bootstrap:
        mounts += ['--volume', f'{cache}/pnpm-store:/pnpm-store',
                   '--volume', f'{cache}/npm-cache:/npm-cache',
                   '--env', 'NPM_CONFIG_CACHE=/npm-cache',
                   '--env', 'PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1']
    else:
        mounts += ['--network', 'none']
    result[position:position] = mounts
    return result


def run_logged(command, log, env):
    print('Running ' + log.name, flush=True)
    with log.open('w') as output:
        code = subprocess.run(command, env=env, stdout=output, stderr=subprocess.STDOUT, check=False).returncode
    if code:
        raise RuntimeError(f'{log.name} failed (exit {code}); publishing remains blocked. No assertion retry.')


def acquire_run_lock(lock, report, report_file):
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        message = 'Another local Linux check owns the workspace; do not overlap runs'
        report.update(status='BLOCKED', error=message,
                      finishedUTC=datetime.now(timezone.utc).isoformat())
        report_file.write_text(json.dumps(report, indent=2) + '\n')
        print(message, file=sys.stderr)
        return False
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['prepare', 'visual', 'functional', 'all'])
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--runtime', type=Path, required=True, help='Private local runtime.json, never a credential')
    parser.add_argument('--output', type=Path, required=True, help='New report directory outside the source tree')
    parser.add_argument('--offline', action='store_true', help='Require cached image/dependencies; never download')
    parser.add_argument('--keep-running', action='store_true', help='Keep this dedicated VM running after checks')
    args = parser.parse_args()
    runtime = json.loads(args.runtime.read_text())
    source = args.source.resolve()
    workspace = Path(runtime['workspace']).resolve()
    colima_home = Path(runtime['colimaHome']).resolve()
    if runtime['profile'] != 'tlpt-visual' or runtime['dockerHost'] != 'unix://' + str(colima_home / 'tlpt-visual/docker.sock'):
        raise ValueError('Only the dedicated local Unix-socket test engine is allowed')
    if workspace == Path.home() or workspace in Path.home().parents or workspace == source or workspace in source.parents:
        raise ValueError('Test workspace must be separate from source and home')
    output = args.output.resolve()
    if output.exists() or output == source or source in output.parents:
        raise ValueError('Use a new output directory outside the source tree')
    output.mkdir(parents=True)
    workspace.mkdir(parents=True, exist_ok=True)
    report = {'status': 'RUNNING', 'mode': args.mode, 'offline': args.offline,
              'startedUTC': datetime.now(timezone.utc).isoformat(), 'gates': {}}
    report_file = output / 'result.json'
    report_file.write_text(json.dumps(report, indent=2) + '\n')
    env = os.environ.copy()
    env['PATH'] = '/opt/homebrew/bin:' + env.get('PATH', os.defpath)
    env.update(COLIMA_HOME=str(colima_home), DOCKER_CONFIG=runtime['dockerConfig'], DOCKER_HOST=runtime['dockerHost'])
    for key in ('DOCKER_CONTEXT', 'DOCKER_AUTH_CONFIG', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH'):
        env.pop(key, None)
    job = workspace / ('run-' + uuid.uuid4().hex[:12])
    snapshot, results = job / 'input', job / 'reports'
    with (args.runtime.parent / 'run.lock').open('a') as lock:
        if not acquire_run_lock(lock, report, report_file):
            return 1
        try:
            status = subprocess.run(['colima', 'status', 'tlpt-visual'], env=env, capture_output=True, check=False)
            if status.returncode:
                run_logged(['colima', 'start', 'tlpt-visual', '--activate=false', '--ssh-config=false'], output / 'vm-start.log', env)
            snapshot.mkdir(parents=True)
            results.mkdir()
            report.update(freeze(source, snapshot))
            ci = load_ci(snapshot)
            config = ci.environment()
            report.update(image=config['image'], platform=config['platform'], playwright=config['playwrightVersion'])
            image = subprocess.run(['docker', 'image', 'inspect', config['image']], env=env, capture_output=True, check=False)
            if image.returncode:
                if args.offline:
                    raise RuntimeError('Pinned Linux image is not cached; offline run refused')
                run_logged(['docker', 'pull', '--platform', config['platform'], config['image']], output / 'image-download.log', env)
            key = hashlib.sha256((config['image'] + digest(snapshot / 'package.json') + digest(snapshot / 'pnpm-lock.yaml')).encode()).hexdigest()
            cache = workspace / 'cache' / key
            for name in ('node_modules', 'pnpm-store', 'npm-cache'):
                (cache / name).mkdir(parents=True, exist_ok=True)
            manager = json.loads((snapshot / 'package.json').read_text())['packageManager']
            if not re.fullmatch(r'pnpm@\d+\.\d+\.\d+', manager):
                raise ValueError('Package manager must be an exact pnpm version')
            ready = cache / 'ready.json'
            expected = {'key': key, 'playwright': config['playwrightVersion'], 'manager': manager}
            installed = cache / 'node_modules/playwright/package.json'
            valid = ready.exists() and json.loads(ready.read_text()) == expected and installed.exists() and json.loads(installed.read_text())['version'] == config['playwrightVersion']
            if not valid:
                if args.offline:
                    raise RuntimeError('Locked Linux dependencies are not cached; offline run refused')
                install = ['npm', 'exec', '--yes', '--package=' + manager, '--', 'pnpm', 'install',
                           '--frozen-lockfile', '--ignore-scripts', '--store-dir', '/pnpm-store']
                run_logged(browser_command(ci, config, cache, results, install, bootstrap=True), output / 'dependencies.log', env)
                if json.loads(installed.read_text())['version'] != config['playwrightVersion']:
                    raise ValueError('Installed Playwright differs from the locked version')
                ready.write_text(json.dumps(expected, indent=2) + '\n')
            commands = [('preflight', 'prepare')]
            if args.mode in ('functional', 'all'):
                commands.append(('functional', 'functional'))
            if args.mode in ('visual', 'all'):
                commands.append(('visual', 'visual'))
            for name, mode in commands:
                report['gates'][name] = 'RUNNING'
                report_file.write_text(json.dumps(report, indent=2) + '\n')
                planned = gate_plan(ci, config, mode)
                run_logged(browser_command(ci, config, cache, results, None, planned=planned), output / (name + '.log'), env)
                report['gates'][name] = 'PASS'
            report['status'] = 'PASS'
        except Exception as error:
            report.update(status='FAIL', error=str(error))
            for gate in report['gates']:
                if report['gates'][gate] == 'RUNNING':
                    report['gates'][gate] = 'FAIL'
            print(str(error), file=sys.stderr)
        finally:
            if results.exists():
                shutil.copytree(results, output / 'browser-results', dirs_exist_ok=True)
            if job.exists():
                shutil.rmtree(job)
            if not args.keep_running:
                stop = subprocess.run(['colima', 'stop', 'tlpt-visual'], env=env, capture_output=True, check=False)
                report['vmStopped'] = stop.returncode == 0
            report['finishedUTC'] = datetime.now(timezone.utc).isoformat()
            report_file.write_text(json.dumps(report, indent=2) + '\n')
    print(str(report_file), flush=True)
    return 0 if report['status'] == 'PASS' else 1


if __name__ == '__main__':
    sys.exit(main())
