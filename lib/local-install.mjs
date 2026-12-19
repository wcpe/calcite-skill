import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { pluginRoot, requireRuntime } from './runtime.mjs';

const windows = process.platform === 'win32';
const home = process.env.CODEX_HOME || join(homedir(), '.codex');
const skills = join(home, 'skills');
const hooksFile = join(home, 'hooks.json');

function codex(...args) {
  const binary = windows ? 'codex.exe' : 'codex';
  return execFileSync(binary, args, { cwd: pluginRoot, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
}

function standaloneHooks() {
  const definitions = JSON.parse(readFileSync(join(pluginRoot, 'hooks/codex.json'), 'utf8'));
  const script = join(pluginRoot, 'hooks/guard-calcite.mjs');
  if (/[\r\n]/.test(script) || (windows && /[%!"]/.test(script))) throw new Error('请选择不含 shell 特殊字符的插件目录。');
  for (const groups of Object.values(definitions.hooks)) {
    for (const group of groups) {
      for (const hook of group.hooks) {
        hook.command = "node '" + script.replaceAll("'", "'\\''") + "'";
        if (windows) hook.commandWindows = 'node "' + script + '"';
        else delete hook.commandWindows;
      }
    }
  }
  return JSON.stringify(definitions, null, 2) + '\n';
}

function plan(install) {
  const steps = [];
  const register = (present, add, remove) => {
    if (present !== install) steps.push(install ? { apply: add, undo: remove } : { apply: remove, undo: add });
  };
  const source = join(pluginRoot, 'skills');
  for (const name of readdirSync(source)) {
    const target = join(source, name);
    if (!existsSync(join(target, 'SKILL.md'))) continue;
    const link = join(skills, name);
    const current = lstatSync(link, { throwIfNoEntry: false });
    if (current && (!current.isSymbolicLink() || realpathSync(link) !== realpathSync(target))) {
      throw new Error(`已有其他来源的技能 ${name}，未更改配置。`);
    }
    register(Boolean(current), () => symlinkSync(target, link, windows ? 'junction' : 'dir'), () => unlinkSync(link));
  }

  const configured = JSON.parse(codex('mcp', 'list', '--json'));
  const { mcpServers } = JSON.parse(readFileSync(join(pluginRoot, '.mcp.json'), 'utf8'));
  for (const [name, server] of Object.entries(mcpServers)) {
    const script = resolve(pluginRoot, server.args[0]);
    const existing = configured.find((entry) => entry.name === name);
    const transport = existing?.transport;
    if (existing && (!existing.enabled || transport?.type !== 'stdio' || transport.command !== process.execPath ||
      transport.args?.length !== 1 || transport.args[0] !== script || transport.cwd ||
      Object.keys(transport.env ?? {}).length || transport.env_vars?.length)) {
      throw new Error(`MCP ${name} 已有不同配置，未更改配置。`);
    }
    register(Boolean(existing),
      () => codex('mcp', 'add', name, '--', process.execPath, script),
      () => codex('mcp', 'remove', name));
  }

  const hooks = standaloneHooks();
  const current = lstatSync(hooksFile, { throwIfNoEntry: false });
  if (current && (!current.isFile() || readFileSync(hooksFile, 'utf8') !== hooks)) {
    throw new Error('已有其他 hooks.json 或内容已改动。保留原文件，未更改配置。');
  }
  register(Boolean(current),
    () => writeFileSync(hooksFile, hooks, { flag: 'wx', mode: 0o600 }),
    () => unlinkSync(hooksFile));
  return steps;
}

export function configure(action) {
  const install = action === 'install';
  if (!['install', 'uninstall'].includes(action) || !isAbsolute(home) || !existsSync(home)) {
    throw new Error('请先初始化 Codex，CODEX_HOME 必须是已有目录的绝对路径。');
  }
  if (install) requireRuntime();
  const steps = plan(install);
  if (install) mkdirSync(skills, { recursive: true });
  const completed = [];
  try {
    for (const step of steps) {
      step.apply();
      completed.push(step);
    }
  } catch (error) {
    const failures = [];
    for (const step of completed.reverse()) {
      try { step.undo(); } catch (failure) { failures.push(failure); }
    }
    if (failures.length) throw new Error(`${error.message}；部分更改未能回滚，请检查技能、MCP 和 hooks.json。`);
    throw error;
  }
  console.log(`${action}: ${completed.length} 项变更，无市场注册。`);
  if (install) console.log('在新会话中查看技能和 MCP；在 /hooks 中审核钩子后才会执行。');
}
