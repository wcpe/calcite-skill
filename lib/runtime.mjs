import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const pluginRoot = fileURLToPath(new URL('../', import.meta.url));
export const manifest = JSON.parse(readFileSync(join(pluginRoot, 'plugin.json'), 'utf8'));

const artifacts = ['dist/cli.js', 'dist/index.js', 'vendor/calcite-probe.jar', 'vendor/calcite-hmc-agent.jar'];

export function findRuntime(env = process.env) {
  const candidates = new Set();
  if (env.CALCITE_PACKAGE_ROOT) {
    if (!isAbsolute(env.CALCITE_PACKAGE_ROOT)) return { problem: 'CALCITE_PACKAGE_ROOT 必须是包根目录的绝对路径。' };
    candidates.add(env.CALCITE_PACKAGE_ROOT);
  } else {
    for (const folder of (env.PATH ?? '').split(delimiter)) {
      if (!isAbsolute(folder)) continue;
      const bin = join(folder, process.platform === 'win32' ? 'calcite.cmd' : 'calcite');
      if (!existsSync(bin)) continue;
      const target = realpathSync(bin);
      candidates.add(resolve(dirname(target), '..'));
      candidates.add(join(folder, 'node_modules', '@wcpe', 'calcite'));
      candidates.add(resolve(folder, '../lib/node_modules/@wcpe/calcite'));
      break;
    }
  }
  for (const candidate of candidates) {
    try {
      const root = realpathSync(candidate);
      const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
      if (pkg.name !== '@wcpe/calcite' || pkg.bin?.calcite?.replace(/^\.\//, '') !== 'dist/cli.js') continue;
      const missing = artifacts.filter((file) => !statSync(join(root, file), { throwIfNoEntry: false })?.isFile());
      return {
        root, version: pkg.version, missing,
        cli: join(root, 'dist', 'cli.js'),
        api: join(root, 'dist', 'index.js'),
        probe: join(root, 'vendor', 'calcite-probe.jar'),
      };
    } catch {
      continue;
    }
  }
  return { problem: '未定位到 @wcpe/calcite。检查 PATH 与 npm root -g，或把 CALCITE_PACKAGE_ROOT 设为可信的包根目录。' };
}

export function runtimeInfo(env) {
  const { version, missing, problem } = findRuntime(env);
  return {
    node: process.versions.node,
    platform: process.platform,
    version: version ?? null,
    missing: missing ?? [],
    ready: !problem && missing.length === 0,
    advice: problem ?? (missing.length ? '请在 Calcite 源码根目录重新构建并全局安装。' : '可运行 verify 检查实际 MCP 协议。'),
  };
}

export function requireRuntime() {
  const runtime = findRuntime();
  if (runtime.problem) throw new Error(runtime.problem);
  if (runtime.missing.length) throw new Error(`缺少 ${runtime.missing.join(', ')}。请从源码运行 npm run dev:global。`);
  return runtime;
}
