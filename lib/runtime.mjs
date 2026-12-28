import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const pluginRoot = fileURLToPath(new URL('../', import.meta.url));
export const manifest = JSON.parse(readFileSync(join(pluginRoot, 'plugin.json'), 'utf8'));
const artifacts = ['dist/cli.js', 'dist/index.js', 'vendor/calcite-probe.jar', 'vendor/calcite-hmc-agent.jar'];

function packageRootFrom(bin) {
  const folder = dirname(bin);
  if (process.platform !== 'win32') {
    // npm 的命令和包目录都可能是软链接，例如 npm install -g .。
    const cli = realpathSync(bin);
    const root = dirname(dirname(cli));
    if (cli === join(root, 'dist', 'cli.js')) return root;
    // 普通启动脚本保留在 <prefix>/bin，包安装在 <prefix>/lib。
    if (basename(folder) === 'bin') {
      const pkg = join(dirname(folder), 'lib', 'node_modules', '@wcpe', 'calcite');
      if (existsSync(join(pkg, 'package.json'))) return pkg;
    }
  }
  return join(folder, 'node_modules', '@wcpe', 'calcite');
}
function sourceRootFrom(folder) {
  let current = resolve(folder);
  for (;;) {
    try {
      const pkg = JSON.parse(readFileSync(join(current, 'package.json'), 'utf8'));
      if (pkg.name === '@wcpe/calcite' && existsSync(join(current, 'src', 'index.ts'))) return current;
    } catch {}
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}
function candidates(env) {
  const result = [];
  if (env.CALCITE_PACKAGE_ROOT) return [{ root: env.CALCITE_PACKAGE_ROOT, source: 'explicit' }];
  for (const key of ['CALCITE_SOURCE_ROOT', 'CALCITE_REPO']) if (env[key]) return [{ root: env[key], source: 'source' }];
  const source = sourceRootFrom(env.CALCITE_PROJECT_ROOT || process.cwd());
  if (source) result.push({ root: source, source: 'source' });
  for (const folder of (env.PATH ?? '').split(delimiter)) {
    if (!isAbsolute(folder)) continue;
    const bin = join(folder, process.platform === 'win32' ? 'calcite.cmd' : 'calcite');
    try {
      if (!statSync(bin, { throwIfNoEntry: false })?.isFile()) continue;
      const root = packageRootFrom(bin);
      result.push({ root, source: existsSync(join(root, 'src', 'index.ts')) ? 'local-global' : 'global' });
    } catch {
      // 跳过不可读或在查找过程中失效的 PATH 条目。
    }
  }
  return result;
}
export function findRuntime(env = process.env) {
  for (const candidate of candidates(env)) {
    if (!isAbsolute(candidate.root)) return { problem: 'Calcite package roots must be absolute paths.' };
    try {
      const root = realpathSync(candidate.root);
      const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
      if (pkg.name !== '@wcpe/calcite') continue;
      const missing = artifacts.filter((file) => !statSync(join(root, file), { throwIfNoEntry: false })?.isFile());
      return { root, version: pkg.version, source: candidate.source, missing, cli: join(root, 'dist', 'cli.js'), api: join(root, 'dist', 'index.js'), probe: join(root, 'vendor', 'calcite-probe.jar') };
    } catch {}
  }
  return { problem: '未定位到 @wcpe/calcite。插件会尝试安装最新公共版本。' };
}
export function ensureRuntime() {
  let runtime = findRuntime();
  if (!runtime.problem) return runtime;
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  try {
    execFileSync(npm, ['install', '-g', '@wcpe/calcite@latest', '--registry=https://registry.npmjs.org', '--@wcpe:registry=https://registry.npmjs.org', '--no-audit', '--no-fund'], { stdio: 'inherit', windowsHide: true });
  } catch (error) {
    throw new Error('RUNTIME_ERROR 自动安装 @wcpe/calcite@latest 失败：' + error.message);
  }
  runtime = findRuntime();
  if (runtime.problem) throw new Error(runtime.problem);
  return runtime;
}
export function runtimeInfo(env) {
  const runtime = findRuntime(env);
  return { node: process.versions.node, platform: process.platform, version: runtime.version ?? null, source: runtime.source ?? null, missing: runtime.missing ?? [], ready: !runtime.problem && runtime.missing.length === 0, advice: runtime.problem ?? (runtime.missing.length ? '请从 Calcite 源码根目录重新构建并全局安装。' : '可运行 verify 检查实际 MCP 协议。') };
}
export function requireRuntime() {
  const runtime = findRuntime();
  if (runtime.problem) throw new Error(runtime.problem);
  if (runtime.missing.length) throw new Error('缺少 ' + runtime.missing.join(', ') + '。请从 Calcite 源码根目录重新构建并全局安装。');
  return runtime;
}
