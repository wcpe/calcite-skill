import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { findRuntime, pluginRoot, runtimeInfo } from '../lib/runtime.mjs';

function folder(context) {
  const root = mkdtempSync(join(tmpdir(), 'calcite test '));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function cli(args, env) {
  return spawnSync(process.execPath, [join(pluginRoot, 'commands/calcite.mjs'), ...args], {
    cwd: tmpdir(), env: { ...process.env, ...env }, encoding: 'utf8', timeout: 20000,
  });
}

function createPackage(root, name) {
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name, version: '1.0.0', bin: { calcite: 'dist/cli.js' } }));
}

function fixture(context, root = folder(context)) {
  mkdirSync(root, { recursive: true });
  createPackage(root, '@wcpe/calcite');
  const env = { CALCITE_PACKAGE_ROOT: root };
  for (const file of runtimeInfo(env).missing) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), 'fixture');
  }
  return env;
}

const windows = process.platform === 'win32';

test('doctor finds a global npm package on PATH without running its launcher', (context) => {
  const prefix = folder(context);
  const bin = windows ? prefix : join(prefix, 'bin');
  const root = join(windows ? prefix : join(prefix, 'lib'), 'node_modules/@wcpe/calcite');
  fixture(context, root);
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, windows ? 'calcite.cmd' : 'calcite'), 'exit 1', { mode: 0o755 });
  const result = cli(['doctor'], {
    PATH: bin, CALCITE_PACKAGE_ROOT: '', CALCITE_REPO: '', CALCITE_SOURCE_ROOT: '', CALCITE_PROJECT_ROOT: '',
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const info = JSON.parse(result.stdout);
  assert.equal(info.source, 'global');
  assert.equal(info.ready, true);
  assert.ok(!result.stdout.includes(prefix));
});

test('npm links resolve to the actual source checkout, including through a second bin directory', { skip: windows }, (context) => {
  const prefix = folder(context);
  const bin = join(prefix, 'bin');
  const pkg = join(prefix, 'lib/node_modules/@wcpe/calcite');
  const source = fixture(context).CALCITE_PACKAGE_ROOT;
  mkdirSync(join(source, 'src'));
  writeFileSync(join(source, 'src/index.ts'), '');
  mkdirSync(dirname(pkg), { recursive: true });
  symlinkSync(relative(dirname(pkg), source), pkg);
  mkdirSync(bin);
  symlinkSync('../lib/node_modules/@wcpe/calcite/dist/cli.js', join(bin, 'calcite'));
  const alias = folder(context);
  symlinkSync(join(bin, 'calcite'), join(alias, 'calcite'));
  for (const PATH of [bin, alias]) {
    const runtime = findRuntime({ PATH, CALCITE_PROJECT_ROOT: prefix });
    assert.equal(runtime.source, 'local-global');
    assert.equal(runtime.root, realpathSync(source));
    assert.deepEqual(runtime.missing, []);
  }
  const explicit = fixture(context);
  assert.equal(findRuntime({ PATH: bin, ...explicit }).root, realpathSync(explicit.CALCITE_PACKAGE_ROOT));
});

test('ignore broken and unrelated command links and respect PATH order', { skip: windows }, (context) => {
  const broken = folder(context);
  symlinkSync('missing', join(broken, 'calcite'));
  const bins = ['@other/calcite', '@wcpe/calcite', '@wcpe/calcite'].map((name) => {
    const root = fixture(context).CALCITE_PACKAGE_ROOT;
    createPackage(root, name);
    const bin = folder(context);
    symlinkSync(join(root, 'dist/cli.js'), join(bin, 'calcite'));
    return { bin, root };
  });
  const env = { PATH: [broken, ...bins.map(({ bin }) => bin)].join(delimiter), CALCITE_PROJECT_ROOT: broken };
  assert.equal(findRuntime(env).root, realpathSync(bins[1].root));
});

test('visual uses the selected local runtime, keeps arguments intact and forwards failures', (context) => {
  const env = fixture(context);
  const root = env.CALCITE_PACKAGE_ROOT;
  const args = ['visual', 'render', 'previous run', '--out', 'review draft'];
  const oldVersion = cli(args, env);
  assert.equal(oldVersion.status, 1);
  assert.match(oldVersion.stderr, /CALCITE_PACKAGE_ROOT/);
  mkdirSync(join(root, 'scripts/visual'), { recursive: true });
  writeFileSync(join(root, 'scripts/visual/run.mjs'), '');
  writeFileSync(join(root, 'dist/cli.js'), 'console.log(JSON.stringify(process.argv.slice(2)));process.exitCode=7;');
  const render = [...args, '--card'];
  const legacy = cli(render, env);
  assert.match(legacy.stderr, /勿自行转码/);
  assert.deepEqual(JSON.parse(legacy.stdout), render);
  writeFileSync(join(root, 'scripts/visual/quality.mjs'), '');
  // 由 Calcite 根据本轮证据模式生成视频卡片或仅报告清单。
  for (const invocation of [render, [...render, '--evidence', 'both'], [...render, '--evidence', 'screenshots']]) {
    const updated = cli(invocation, env);
    assert.equal(updated.status, 7);
    assert.equal(updated.stderr, '');
    assert.deepEqual(JSON.parse(updated.stdout), invocation);
  }
  for (const invocation of [args, ['visual', 'template', '--out', 'my review.html'], ['visual', 'check', 'my plan.yaml'], ['visual', 'record', 'my plan.yml'], ['visual', 'check', 'my plan.json']]) {
    const result = cli(invocation, env);
    assert.equal(result.status, 7);
    assert.deepEqual(JSON.parse(result.stdout), invocation);
  }
});

test('doctor rejects a foreign package and identifies missing build files without leaking paths', (context) => {
  const root = folder(context);
  const env = { CALCITE_PACKAGE_ROOT: root };
  createPackage(root, '@other/calcite');
  const foreign = cli(['doctor'], env);
  assert.equal(foreign.status, 1);
  assert.equal(JSON.parse(foreign.stdout).ready, false);
  createPackage(root, '@wcpe/calcite');
  const partial = JSON.parse(cli(['doctor'], env).stdout);
  assert.ok(partial.missing.includes('dist/cli.js'));
  assert.ok(partial.missing.includes('vendor/calcite-probe.jar'));
  assert.ok(!JSON.stringify(partial).includes(root));
  assert.equal(runtimeInfo({ CALCITE_PACKAGE_ROOT: 'relative' }).ready, false);
});

test('CLI resolves a full package from a path with spaces, regardless of cwd', (context) => {
  const check = cli(['doctor'], fixture(context));
  assert.equal(check.status, 0, check.stderr);
  const report = JSON.parse(check.stdout);
  assert.equal(report.version, '1.0.0');
  assert.equal(report.ready, true);
});

test('extension build refuses an existing directory and leaves files intact', (context) => {
  const destination = folder(context);
  const marker = join(destination, 'sample.jar');
  writeFileSync(marker, 'keep');
  const result = cli(['extension', destination], fixture(context));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /已存在/);
  assert.equal(readFileSync(marker, 'utf8'), 'keep');
});

test('a malformed E2E command cannot launch a game or start Paper implicitly', (context) => {
  const env = fixture(context);
  for (const args of [['--paper', '1.21.11'], ['--title', '../bad'], [], ['--title', '1.20.1', 'unexpected']]) {
    const result = cli(['e2e', ...args], env);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Specify --title/);
  }
});

test('a skill name conflict stops local installation before making changes', (context) => {
  const home = folder(context);
  const other = join(home, 'skills', 'calcite-usage');
  mkdirSync(other, { recursive: true });
  writeFileSync(join(other, 'SKILL.md'), 'other');
  const result = cli(['install', '--skills-only'], { ...fixture(context), CODEX_HOME: home });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /已有其他来源/);
  assert.equal(readFileSync(join(other, 'SKILL.md'), 'utf8'), 'other');
  assert.throws(() => readFileSync(join(home, 'hooks.json')), { code: 'ENOENT' });
});

test('install dry-run targets the expected public Calcite package without touching npm', () => {
  const result = cli(['install', '--dry-run']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /@wcpe\/calcite@latest|using local Calcite source/);
});
