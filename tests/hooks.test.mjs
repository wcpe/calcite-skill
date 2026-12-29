import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkCode } from '../lib/calcite-rules.mjs';
import { pluginRoot } from '../lib/runtime.mjs';

function project(context, kind) {
  const root = mkdtempSync(join(tmpdir(), 'calcite-hooks-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  if (kind === 'source') {
    const probe = join(root, 'probe/src/main/java/calcite/probe');
    mkdirSync(probe, { recursive: true });
    writeFileSync(join(probe, 'Probe.java'), '');
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@wcpe/calcite' }));
    return probe;
  }
  const dependencies = kind === 'consumer' ? { '@wcpe/calcite': '*' } : {};
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'sample', dependencies }));
  return root;
}

function hook(cwd, event, toolInput) {
  const input = JSON.stringify({ hook_event_name: event, cwd, tool_input: toolInput });
  const result = spawnSync(process.execPath, [join(pluginRoot, 'hooks/guard-calcite.mjs')], {
    input, encoding: 'utf8', cwd, timeout: 5000,
  });
  assert.equal(result.status, 0, result.stderr);
  if (!result.stdout) return '';
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, event);
  assert.equal(hookSpecificOutput.permissionDecision, undefined);
  return hookSpecificOutput.additionalContext;
}

test('all host manifests register only one startup or resume hint', () => {
  const read = file => JSON.parse(readFileSync(join(pluginRoot, file), 'utf8'));
  const codex = read('plugin.json').extensions['com.openai'];
  assert.equal(codex.hooks, read('.codex-plugin/plugin.json').hooks);
  const claude = read('.claude-plugin/plugin.json');
  for (const hooks of [read(codex.hooks).hooks, read(claude.hooks)]) {
    assert.deepEqual(Object.keys(hooks), ['SessionStart']);
    assert.equal(hooks.SessionStart.length, 1);
    const [group] = hooks.SessionStart;
    const matcher = new RegExp(group.matcher);
    assert.ok(matcher.test('startup'));
    assert.ok(matcher.test('resume'));
    assert.ok(!matcher.test('Bash'));
    assert.equal(group.hooks.length, 1);
    assert.match(group.hooks[0].command, /PLUGIN_ROOT.*guard-calcite\.mjs/);
  }
  assert.match(read(codex.hooks).hooks.SessionStart[0].hooks[0].commandWindows, /\$\{PLUGIN_ROOT\}.*guard-calcite\.mjs/);
});

test('source subdirectories, consumers and unrelated projects receive different hints', (context) => {
  assert.match(hook(project(context, 'source'), 'SessionStart'), /calcite-dev/);
  assert.match(hook(project(context, 'consumer'), 'SessionStart'), /calcite-usage/);
  const unrelated = project(context, 'other');
  assert.equal(hook(unrelated, 'SessionStart'), '');
  assert.equal(hook(unrelated, 'PreToolUse', { path: 'src/client.ts', content: "requireProbe().request('op')" }), '');
  assert.match(hook(unrelated, 'PostToolUse', { path: 'Ext.java', content: 'implements CalciteExtension' }), /list_extensions/);
});

test('multi-file patches inspect only additions, never echo sensitive source', (context) => {
  const cwd = project(context, 'source');
  const command = [
    '*** Begin Patch', '*** Update File: README.md', '+unrelated',
    '*** Update File: probe/src/main/java/calcite/probe/Gui.java', '@@', '-getDeclaredMethod("keyPressed");',
    '+getDeclaredField("screen");', '+String privateValue = "do not echo";', '*** End Patch',
  ].join('\n');
  const hints = hook(cwd, 'PreToolUse', { command });
  assert.match(hints, /CALC003/);
  assert.doesNotMatch(hints, /CALC001|do not echo/);
  assert.match(hook(cwd, 'PostToolUse', { command }), /build:probe/);
});

test('probe rules recognize real reflection syntax and respect tests and API imports', () => {
  const check = (file, content) => checkCode(file, content).findings.map((item) => item.ruleId);
  const mouse = 'ref.method(screen.getClass(), "mouseClicked", 3, "double", "double", "int");';
  const modern = 'ref.method(screen.getClass(), "mouseClicked", 2, "net.minecraft.client.input.MouseButtonEvent", "boolean");';
  assert.deepEqual(check('Gui.java', mouse), ['CALC002']);
  assert.deepEqual(check('Gui.java', mouse + '\n' + modern), []);
  assert.deepEqual(check('probe/src/main/java/Ext.java', 'import calcite.probe.api.Calcite;\nimport java.util.Map;'), []);
  assert.deepEqual(check('probe/src/test/java/ProbeTest.java', 'import org.junit.jupiter.api.Test;'), []);
  assert.deepEqual(check('Any.java', 'catch (Exception ignored) {}'), ['CALC005']);
  assert.deepEqual(check('src/client.ts', "return this.requireProbe().request('new_op');"), ['CALC006']);
});
