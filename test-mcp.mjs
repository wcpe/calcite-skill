import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { manifest, pluginRoot } from './lib/runtime.mjs';

const json = (file) => JSON.parse(readFileSync(join(pluginRoot, file), 'utf8'));
const guide = (requests) => {
  const input = requests.map((message) => typeof message === 'string' ? message : JSON.stringify({ jsonrpc: '2.0', ...message })).join('\n');
  const result = spawnSync(process.execPath, [join(pluginRoot, 'mcp/calcite-mcp.mjs')], {
    input: input + '\n', cwd: tmpdir(), encoding: 'utf8', timeout: 10000,
    env: { ...process.env, CALCITE_PACKAGE_ROOT: join(pluginRoot, 'nonexistent') },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line));
};

function call(id, name, args = {}) {
  return { id, method: 'tools/call', params: { name, arguments: args } };
}

function resultText(reply) {
  assert.ok(!reply.error, JSON.stringify(reply.error));
  return reply.result.content[0].text;
}

test('portable and Codex manifests declare the same MCP, hooks, skills and icon', () => {
  const overlay = json('.codex-plugin/plugin.json');
  const config = manifest.extensions['com.openai'];
  assert.equal(overlay.name, manifest.name);
  assert.equal(overlay.version, manifest.version);
  assert.deepEqual(config.interface, overlay.interface);
  assert.equal(overlay.onboardingSkill, config.onboardingSkill);
  assert.equal(overlay.hooks, config.hooks);
  for (const file of [config.interface.logo, config.interface.composerIcon, config.onboardingSkill, config.hooks]) {
    assert.ok(statSync(join(pluginRoot, file)).isFile());
  }
  assert.ok(statSync(join(pluginRoot, overlay.skills)).isDirectory());
  const portable = json('mcp.json').mcpServers;
  const legacy = json(overlay.mcpServers).mcpServers;
  assert.deepEqual(Object.keys(portable).sort(), ['calcite', 'calcite-guide']);
  assert.deepEqual(Object.keys(portable), Object.keys(legacy));
  for (const [name, server] of Object.entries(portable)) {
    assert.equal(server.type, 'stdio');
    if (name === 'calcite') {
      assert.equal(server.command, 'calcite');
      assert.deepEqual(server.args, ['mcp']);
    } else {
      assert.equal(server.command, 'node');
      assert.ok(server.args[0].endsWith('calcite-mcp.mjs'));
    }
    assert.equal(resolve(pluginRoot, server.cwd), resolve(pluginRoot, legacy[name].cwd));
  }
});

test('guide supports initialize, notifications, list and ping without global Calcite', () => {
  const [init, list, ping] = guide([
    { id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 1, method: 'tools/list' },
    { id: 2, method: 'ping' },
  ]);
  assert.equal(init.id, 0);
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'calcite-guide');
  assert.equal(init.result.serverInfo.version, manifest.version);
  assert.deepEqual(ping.result, {});
  assert.deepEqual(list.result.tools.map((tool) => tool.name).sort(),
    ['calcite_check_code', 'calcite_doctor', 'calcite_info', 'calcite_read', 'calcite_search', 'calcite_version_matrix']);
  for (const tool of list.result.tools) assert.ok(tool.annotations.readOnlyHint);
});

test('every listed document is readable, including the visual acceptance workflow', () => {
  const [reply, status] = guide([call(1, 'calcite_info'), call(2, 'calcite_doctor')]);
  const info = JSON.parse(resultText(reply));
  assert.equal(info.docCount, info.docs.length);
  const skills = info.docs.filter((name) => name.endsWith('/SKILL.md'));
  assert.deepEqual(skills.sort(), [
    'calcite-debug', 'calcite-e2e-testing', 'calcite-probe-patterns', 'calcite-usage', 'calcite-visual-acceptance',
  ].map((name) => name + '/SKILL.md'));
  assert.ok(info.docs.includes('calcite-visual-acceptance/references/recording.md'));
  assert.ok(info.docs.includes('calcite-visual-acceptance/assets/singleplayer.json'));
  assert.ok(info.docs.includes('calcite-visual-acceptance/assets/singleplayer.yaml'));
  assert.ok(info.docs.includes('calcite-visual-acceptance/assets/review.yaml'));
  assert.ok(info.docs.includes('calcite-visual-acceptance/assets/review.json'));
  const reports = guide(info.docs.map((name, index) => call(index, 'calcite_read', { name })));
  for (const [index, report] of reports.entries()) {
    assert.ok(!report.result.isError);
    assert.equal(resultText(report), readFileSync(join(pluginRoot, 'skills', info.docs[index]), 'utf8'));
  }
  assert.equal(JSON.parse(resultText(status)).ready, false);
  assert.ok(!resultText(status).includes(pluginRoot));
});

test('document search, matrix lookup and code checking return actionable results', () => {
  const [hits, version, check] = guide([
    call(1, 'calcite_search', { query: 'MouseButtonEvent', limit: 2 }),
    call(2, 'calcite_version_matrix'),
    call(3, 'calcite_check_code', { filename: 'probe/src/main/java/Gui.java',
      content: 'package calcite.probe;\nimport com.google.gson.Gson;\ngetDeclaredMethod("mouseClicked");' }),
  ]);
  const results = JSON.parse(resultText(hits)).results;
  assert.ok(results.length <= 2 && results.some((entry) => entry.file.endsWith('version-matrix.md')));
  assert.match(resultText(version), /CharacterEvent/);
  assert.deepEqual(JSON.parse(resultText(check)).findings.map((item) => item.ruleId), ['CALC004', 'CALC001']);
});

test('unexpected inputs do not break the protocol or expose files outside the documentation set', () => {
  const [parse, invalid, unknown, forbidden, empty, limit, ping] = guide([
    '{', null, call(1, 'missing'), call(2, 'calcite_read', { name: '../plugin.json' }),
    call(3, 'calcite_search', { query: ' ' }), call(4, 'calcite_search', { query: 'gui', limit: 99 }), { id: 5, method: 'ping' },
  ]);
  assert.equal(parse.error.code, -32700);
  assert.equal(invalid.error.code, -32600);
  assert.equal(unknown.error.code, -32602);
  for (const report of [forbidden, empty, limit]) assert.equal(report.result.isError, true);
  assert.deepEqual(ping.result, {});
});
