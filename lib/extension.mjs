import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pluginRoot, requireRuntime } from './runtime.mjs';

function jdkTool(name) {
  const exe = process.platform === 'win32' ? name + '.exe' : name;
  if (process.env.JAVA_HOME) {
    const candidate = join(process.env.JAVA_HOME, 'bin', exe);
    if (existsSync(candidate)) return candidate;
  }
  return exe;
}

export function buildExtension(output) {
  const { probe } = requireRuntime();
  const root = resolve(output);
  if (existsSync(root)) throw new Error('输出目录已存在，请指定新的目录。');
  const classes = join(root, 'classes');
  const services = join(classes, 'META-INF', 'services');
  const source = join(root, 'StatusExtension.java');
  const jar = join(root, 'sample.jar');
  mkdirSync(root);
  mkdirSync(services, { recursive: true });
  copyFileSync(join(pluginRoot, 'skills/calcite-probe-patterns/assets/StatusExtension.java'), source);
  const options = { stdio: 'inherit', windowsHide: true };
  execFileSync(jdkTool('javac'), [
    '--release', '8', '-Xlint:all,-options', '-Werror', '-encoding', 'UTF-8', '-cp', probe, '-d', classes, source,
  ], options);
  writeFileSync(join(services, 'calcite.probe.api.CalciteExtension'), 'example.calcite.StatusExtension\n');
  execFileSync(jdkTool('jar'), ['cf', jar, '-C', classes, '.'], options);
  return jar;
}
