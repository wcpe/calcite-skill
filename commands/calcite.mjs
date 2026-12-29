import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { withServer } from '../lib/connection.mjs';
import { buildExtension } from '../lib/extension.mjs';
import { DEFAULT_CALCITE_VERSION, installCalcite } from '../lib/install-calcite.mjs';
import { manifest, requireRuntime, runtimeInfo } from '../lib/runtime.mjs';

const help = `Calcite Skill ${manifest.version}
  doctor                         本地检查，不联网
  verify                         两个 stdio 服务的握手和工具调用
  tools [filter]                 查询本机运行服务的工具名称
  visual [template|render|check|record|import]   录屏、截图与回放，render --card 仅生成视频卡片，纯截图交付报告
  extension <new-directory>      用全局探针 API 编译示例 JAR
  e2e --title <version>          启动客户端，在标题界面验证扩展
  e2e --world <version>          在临时单人世界验证背包和屏幕输入
  e2e --paper <version> --accept-eula   创建一次性本地 Paper 服并验收
  install [options]              安装 @wcpe/calcite、Skills、MCP 和 Hooks
  uninstall                      无市场移除 Skills、MCP 和 Hooks`;

async function verify() {
  await withServer('calcite-guide', async ({ names, call }) => {
    const info = await call('calcite_info');
    assert.equal(info.version, manifest.version);
    assert.equal((await call('calcite_doctor')).ready, true);
    assert.ok(info.docs.includes('calcite-usage/SKILL.md'));
    assert.ok(info.docs.includes('calcite-visual-acceptance/references/recording.md'));
    console.log(`calcite-guide ${info.version}: ${names.length} tools, ${info.docCount} documents`);
  });
  await withServer('calcite', async ({ names, call }) => {
    for (const name of ['launch_client', 'get_state', 'get_gui', 'click_gui', 'key_gui', 'type_gui', 'list_extensions', 'call_extension']) {
      assert.ok(names.includes(name), `Missing tool: ${name}`);
    }
    assert.deepEqual(await call('list_clients'), []);
    console.log(`calcite ${runtimeInfo().version}: ${names.length} tools, fresh session, no clients started`);
  });
}

async function main([command, ...args]) {
  if (!command || ['help', '-h', '--help'].includes(command)) return console.log(help);
  if (command === 'doctor' && !args.length) {
    const info = runtimeInfo();
    console.log(JSON.stringify(info, null, 2));
    if (!info.ready) process.exitCode = 1;
    return;
  }
  if (command === 'verify' && !args.length) return verify();
  if (command === 'tools' && args.length <= 1) {
    return withServer('calcite', ({ names }) => console.log(names.filter((name) => name.includes(args[0] ?? '')).join('\n')));
  }
  if (command === 'extension' && args.length === 1 && args[0].trim()) return console.log(buildExtension(args[0]));
  if (command === 'visual') {
    const runtime = requireRuntime();
    if (!existsSync(join(runtime.root, 'scripts', 'visual', 'run.mjs'))) {
      throw new Error('当前 Calcite 缺少可视化验收功能。请将 CALCITE_PACKAGE_ROOT 指向包含 visual 的本机构建。');
    }
    if (args[0] === 'render' && args.includes('--card') && !existsSync(join(runtime.root, 'scripts/visual/quality.mjs'))) {
      console.warn('当前运行库可能仍会生成低帧率预览。请更新 Calcite，勿自行转码。完整报告请打开 index.html。');
    }
    const result = spawnSync(process.execPath, [runtime.cli, 'visual', ...args], { stdio: 'inherit' });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    return;
  }
  if (command === 'e2e') {
    const { runScenario } = await import('../assets/e2e-harness.mjs');
    return runScenario(args);
  }
  if (command === 'install') {
    const skillsOnly = args.includes('--skills-only');
    const dryRun = args.includes('--dry-run');
    const versionIndex = args.indexOf('--calcite-version');
    const version = versionIndex >= 0 ? args[versionIndex + 1] : DEFAULT_CALCITE_VERSION;
    if (versionIndex >= 0 && !version) throw new Error('--calcite-version requires a value');
    if (args.some((arg) => !['--skills-only', '--dry-run', '--calcite-version', version].includes(arg))) {
      throw new Error('install supports --skills-only, --dry-run and --calcite-version <version>');
    }
    if (!skillsOnly) installCalcite(version, dryRun);
    else if (dryRun) console.log('would skip @wcpe/calcite installation');
    if (dryRun) return;
    if (skillsOnly) console.log('skipping @wcpe/calcite installation');
    const { configure } = await import('../lib/local-install.mjs');
    return configure('install');
  }
  if (command === 'uninstall' && !args.length) {
    const { configure } = await import('../lib/local-install.mjs');
    return configure('uninstall');
  }
  throw new Error(help);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`[calcite] ${error.message}`);
  process.exitCode = 1;
});
