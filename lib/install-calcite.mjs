import { execFileSync } from 'node:child_process';
import { findRuntime } from './runtime.mjs';

export const DEFAULT_CALCITE_VERSION = 'latest';

export function installCalcite(version = DEFAULT_CALCITE_VERSION, dryRun = false) {
  if (version !== 'latest' && !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error('Calcite version must be latest or a semantic version such as 0.7.0.');
  }
  const packageSpec = '@wcpe/calcite@' + version;
  const local = findRuntime();
  if (local.source === 'source' || local.source === 'local-global') {
    console.log('using local Calcite source: ' + local.root);
    return local.root;
  }
  if (dryRun) {
    console.log('would install -g ' + packageSpec);
    return packageSpec;
  }
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npm, ['install', '-g', packageSpec, '--registry=https://registry.npmjs.org', '--@wcpe:registry=https://registry.npmjs.org', '--no-audit', '--no-fund'], {
    stdio: 'inherit',
    windowsHide: true,
  });
  console.log('installed ' + packageSpec);
  return packageSpec;
}
