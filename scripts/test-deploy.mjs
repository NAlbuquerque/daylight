import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function run(command, args, env = process.env, cwd) {
  const result = spawnSync(command, args, { encoding: 'utf8', env, cwd });
  if (result.error) throw result.error;
  return result;
}

test('release notes travel with the annotated tag through a failed push and retry', () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-release-test-'));
  const checkout = join(dir, 'checkout');
  const remote = join(dir, 'remote.git');
  const notes = join(dir, 'notes with spaces.md');
  const script = join(process.cwd(), 'scripts/release.sh');
  const contents = '## Changes\n\n- Show **release notes** in Daylight.\n- Keep the update in Settings.';
  const git = (...args) => {
    const result = run('git', args, process.env, checkout);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trimEnd();
  };
  try {
    mkdirSync(checkout);
    git('init', '-b', 'main');
    git('config', 'user.name', 'Daylight Test');
    git('config', 'user.email', 'daylight@example.test');
    git('config', 'commit.gpgsign', 'false');
    git('config', 'tag.gpgsign', 'false');
    writeFileSync(join(checkout, 'package.json'), '{"name":"daylight","version":"0.1.3"}\n');
    writeFileSync(join(checkout, 'package-lock.json'), '{"name":"daylight","version":"0.1.3","lockfileVersion":3}\n');
    git('add', 'package.json', 'package-lock.json');
    git('commit', '-m', 'Initial release');
    git('remote', 'add', 'origin', remote);
    writeFileSync(notes, contents + '\n');
    const first = run('sh', [script, '0.1.4', '--notes', notes], process.env, checkout);
    assert.notEqual(first.status, 0);
    assert.equal(git('for-each-ref', '--format=%(contents:body)', 'refs/tags/v0.1.4'), contents);
    const tag = git('rev-parse', 'v0.1.4');
    assert.equal(git('rev-parse', 'v0.1.4^{commit}'), git('rev-parse', 'main'));

    rmSync(notes);
    git('init', '--bare', remote);
    const retried = run('sh', [script, '0.1.4'], process.env, checkout);
    assert.equal(retried.status, 0, retried.stderr);
    assert.equal(git('--git-dir', remote, 'rev-parse', 'v0.1.4'), tag);
    assert.equal(git('--git-dir', remote, 'rev-parse', 'main'), git('rev-parse', 'main'));

    const generated = run('sh', [script, '0.1.5'], process.env, checkout);
    assert.equal(generated.status, 0, generated.stderr);
    assert.equal(git('--git-dir', remote, 'for-each-ref', '--format=%(contents:body)', 'refs/tags/v0.1.5'), '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Pi installer checks the exact supported Node version range before requesting sudo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-node-test-'));
  try {
    const node = join(dir, 'node');
    writeFileSync(node, '#!/bin/sh\nprintf "%s\\n" "$TEST_NODE_VERSION"\n', { mode: 0o755 });
    for (const [version, expected] of [['v24.12.0', 0], ['v24.22.3', 0], ['v24.11.9', 1], ['v25.0.0', 1], ['unknown', 1]]) {
      const result = run('bash', ['deploy/setup-pi.sh', '--check-node', node], { ...process.env, TEST_NODE_VERSION: version });
      assert.equal(result.status, expected, version);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SD-card listing uses external disks and refuses a partition argument', () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-sd-test-'));
  try {
    writeFileSync(join(dir, 'uname'), '#!/bin/sh\nprintf "Darwin\\n"\n', { mode: 0o755 });
    writeFileSync(join(dir, 'diskutil'), '#!/bin/sh\nprintf "%s\\n" "$*"\n', { mode: 0o755 });
    const env = { ...process.env, PATH: `${dir}:${process.env.PATH}` };
    const list = run('bash', ['deploy/flash-sd.sh', '--list'], env);
    assert.equal(list.status, 0);
    assert.equal(list.stdout.trim(), 'list external physical');
    const rejected = run('bash', ['deploy/flash-sd.sh', '/dev/disk2s1'], env);
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /Usage/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

for (const scenario of ['success', 'already current', 'health failure', 'digest mismatch', 'GitHub error']) {
  test(`Pi update helper handles ${scenario}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'daylight-updater-test-'));
    const root = join(dir, 'root');
    const state = join(dir, 'state');
    const trigger = join(dir, 'trigger');
    const tools = join(dir, 'tools');
    const launcher = join(dir, 'launcher');
    const archive = join(dir, 'release.tar.gz');
    const app = join(dir, 'next');
    const installedVersion = join(root, 'app/deploy/release-version');
    const metadata = join(dir, 'release.json');
    const systemCalls = join(dir, 'systemctl.log');
    try {
      for (const path of [join(root, 'node/bin'), join(root, 'app/deploy'), state, tools, join(app, 'deploy'), join(app, 'server'), join(app, 'dist')]) {
        mkdirSync(path, { recursive: true });
      }
      symlinkSync(process.execPath, join(root, 'node/bin/node'));
      const current = scenario === 'already current' ? 'v0.1.4' : 'v0.1.1';
      writeFileSync(installedVersion, current + '\n');
      writeFileSync(trigger, '');
      writeFileSync(join(app, 'deploy/release-version'), 'v0.1.4\n');
      writeFileSync(join(app, 'deploy/daylight-kiosk'), 'new launcher');
      writeFileSync(join(app, 'server/start.ts'), 'server');
      writeFileSync(join(app, 'dist/index.html'), 'html');
      const packed = run('tar', ['-czf', archive, '-C', app, 'deploy', 'server', 'dist']);
      assert.equal(packed.status, 0, packed.stderr);

      const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
      writeFileSync(metadata, JSON.stringify({
        tag_name: 'v0.1.4', assets: [{ name: 'daylight.tar.gz', digest: 'sha256:' + (scenario === 'digest mismatch' ? '0'.repeat(64) : digest) }],
      }));
      writeFileSync(join(tools, 'curl'), `#!/bin/bash
case "$*" in
  *api.github.com*)
    [[ "$*" == *"releases/latest?refresh="* ]] || exit 1
    if [[ $TEST_SCENARIO == "GitHub error" ]]; then echo 503; exit 22; fi
    cp "$TEST_META" "\${@: -1}";;
  *github.com*)
    [[ "$*" == *"download/v0.1.4/daylight.tar.gz"* ]] || exit 1
    cp "$TEST_ARCHIVE" "\${@: -1}";;
  *) [[ $TEST_HEALTH == yes ]];;
esac
`);
      writeFileSync(join(tools, 'systemctl'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$TEST_SYSTEM_CALLS"\n');
      for (const name of ['curl', 'systemctl']) chmodSync(join(tools, name), 0o755);
      writeFileSync(systemCalls, '');

      const helper = join(dir, 'update.sh');
      writeFileSync(helper, readFileSync('deploy/daylight-update', 'utf8')
        .replace('root=/opt/daylight', `root="${root}"`)
        .replace('state=/var/lib/daylight-updater', `state="${state}"`)
        .replace('trigger=/var/lib/daylight/update-request', `trigger="${trigger}"`)
        .replace('/usr/local/bin/daylight-kiosk', `"${launcher}"`));
      const result = run('bash', [helper], {
        ...process.env, PATH: `${tools}:${process.env.PATH}`, TEST_META: metadata, TEST_SCENARIO: scenario, TEST_ARCHIVE: archive,
        TEST_HEALTH: scenario === 'success' ? 'yes' : 'no', TEST_SYSTEM_CALLS: systemCalls,
      });
      const skipped = scenario === 'already current';
      assert.equal(result.status === 0, scenario === 'success' || skipped, result.stderr);
      assert.equal(readFileSync(installedVersion, 'utf8').trim(), scenario === 'success' ? 'v0.1.4' : current);
      assert.throws(() => readFileSync(trigger), { code: 'ENOENT' });
      const status = readFileSync(join(state, 'status'), 'utf8');
      if (skipped) {
        assert.equal(status.trim(), 'Update skipped. Installed v0.1.4. GitHub reported v0.1.4.');
        assert.equal(readFileSync(systemCalls, 'utf8'), '');
        return;
      }
      assert.match(status, scenario === 'success' ? /^Updated to v0\.1\.4/ : /^Update failed/);
      assert.match(result.stdout, /Step 1 of 8: checking GitHub/);
      if (scenario === 'success') assert.match(result.stdout, /Step 8 of 8/);
      if (scenario === 'health failure') assert.match(status, /checking that v0.1.4 starts.*previous version was restored/);
      if (scenario === 'GitHub error') assert.match(status, /checking GitHub.*HTTP 503/);
      if (scenario === 'digest mismatch') assert.match(status, /verifying the checksum.*previous version was kept/);
      if (scenario === 'digest mismatch' || scenario === 'GitHub error') assert.equal(readFileSync(systemCalls, 'utf8'), '');
      else assert.match(readFileSync(systemCalls, 'utf8'), /restart daylight/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('kiosk restores its locked display after reconnect without waking or changing other displays', () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-rotation-'));
  try {
    const script = readFileSync('deploy/daylight-kiosk', 'utf8');
    const functions = script.slice(script.indexOf('display=idle'), script.indexOf('\nheartbeat\n'));
    const result = run('bash', ['-c', `set -euo pipefail
      base_url=http://localhost
      export TEST_DIR="$PWD"
      timeout() { shift; "$@"; }
      curl() { echo "$reply_text"; }
      power_state=on
      wlopm() { echo "$screen $power_state"; }
      wlr-randr() {
        if (( $# )); then
          echo "$*" >> "$TEST_DIR/changes"
          echo "$4" > "$TEST_DIR/rotation"
        else
          echo "$screen Model"
          echo "  Enabled: $powered"
          echo "  Transform: $(cat "$TEST_DIR/rotation")"
          if [[ $second == yes ]]; then printf 'DP-2 Other\\n  Enabled: yes\\n  Transform: normal\\n'; fi
        fi
      }
      ${functions}
      reply_text='kiosk HDMI-A-1 270'
      screen=HDMI-A-1
      powered=yes
      second=no
      echo normal > rotation
      heartbeat
      [[ $rotation == 270 ]]
      heartbeat
      echo normal > rotation
      powered=no
      heartbeat
      [[ $display == disconnected ]]
      powered=yes
      power_state=off
      heartbeat
      [[ $display == disconnected ]]
      power_state=on
      screen=HDMI-A-2
      heartbeat
      screen=HDMI-A-1
      second=yes
      heartbeat
      [[ $display == multiple ]]
      second=no
      heartbeat
      [[ $rotation == 270 ]]
      reply_text='kiosk HDMI-A-1 90 30 270'
      heartbeat
      [[ $rotation == 90 ]]
      reply_text='kiosk auto'
      heartbeat
      [[ $rotation == 270 ]]
      echo normal > rotation
      heartbeat
      [[ $display == idle ]]
    `], process.env, dir);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(readFileSync(join(dir, 'changes'), 'utf8').trim().split('\n'),
      ['270', '270', '90', '270'].map((rotation) => '--output HDMI-A-1 --transform ' + rotation));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Batocera drive selection, one-time reboot and failure recovery', () => {
  const result = run('python3', ['scripts/test-games.py']);
  assert.equal(result.status, 0, result.stderr);
});

test('Batocera rotation filters motion and switches both ways without restarting', () => {
  const shell = run('sh', ['-n', 'deploy/BATOCERA_AUTO_ROTATE']);
  assert.equal(shell.status, 0, shell.stderr);
  const result = run('python3', ['-c', `
import struct
from pathlib import Path
from unittest.mock import patch, Mock, call
mod = {'__name__': 'rotation'}
source = Path('deploy/BATOCERA_AUTO_ROTATE').read_text().split("<<'PYTHON'")[1].split("PYTHON")[0]
exec(source, mod)
portrait = struct.pack('>hhh', 0, -16000, 0)
landscape = struct.pack('>hhh', -16000, 0, 0)
bus = Mock()
bus.write.return_value = 1
bus.read.side_effect = ([portrait]*3 + [bytes(6)] + [landscape]*6
                                     + [portrait]*4 + [landscape]*4)
with patch('time.sleep'), patch('subprocess.run') as rotate:
    try:
        mod['monitor'](bus, 'HDMI-A-1', {'-y': '90', '-x': 'normal'}, False)
    except StopIteration:
        pass
    assert rotate.call_args_list == [
        call(['wlr-randr', '--output', 'HDMI-A-1', '--transform', value], check=True, timeout=3)
        for value in ('normal', '90', 'normal')]
bus.write.assert_called_with(bytes([0x3B]))
`]);
  assert.equal(result.status, 0, result.stderr);
});

test('Batocera installer adds a writable automount only on first opt-in', () => {
  const setup = readFileSync('deploy/setup-pi.sh', 'utf8');
  const configure = setup.slice(setup.indexOf('configure_games_mount()'), setup.indexOf('kiosk=false'));
  for (const [entries, consent, writes] of [
    ['/dev/sda2 /mnt/custom', 'yes', false],
    ['/dev/sdb2 /mnt/batocera', 'yes', false],
    ['/dev/mmcblk0p2 /', 'no', false],
    ['/dev/mmcblk0p2 /', 'yes', true],
  ]) {
    const result = run('bash', ['-ec', `
      ${configure.replaceAll('/mnt/batocera', '/nonexistent/daylight-test-mount')}
      ask() { [[ $consent == yes ]]; }
      readlink() { echo /dev/sda2; }
      sudo() {
        case "$1" in
          */daylight-games) echo /dev/sda2 ;;
          blkid) echo 00000000-1111-2222-3333-444444444444 ;;
          findmnt) echo "$mock_entries" ;;
          tee) cat >&2 ;;
          mkdir|systemctl) echo "$@" >&2 ;;
          *) return 1 ;;
        esac
      }
      configure_games_mount
    `], { ...process.env, mock_entries: entries.replace('/mnt/batocera', '/nonexistent/daylight-test-mount'), consent });
    assert.equal(result.status, 0, result.stderr);
    if (writes) {
      assert.match(result.stderr, /ext4 rw,nofail,nosuid,nodev,noexec,x-systemd.automount/);
      assert.match(result.stderr, /systemctl start mnt-batocera.automount/);
    } else assert.equal(result.stderr, '');
  }
});
