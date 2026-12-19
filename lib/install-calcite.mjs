import { execFileSync } from 'node:child_process';

export const DEFAULT_CALCITE_VERSION = '0.7.0';

export function installCalcite(version = DEFAULT_CALCITE_VERSION, dryRun = false) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error('Calcite version must be a semantic version such as 0.7.0.');
  }
  const packageSpec = '@wcpe/calcite@' + version;
  if (dryRun) {
    console.log('would install -g ' + packageSpec);
    return packageSpec;
  }
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npm, ['install', '-g', packageSpec, '--no-audit', '--no-fund'], {
    stdio: 'inherit',
    windowsHide: true,
  });
  console.log('installed ' + packageSpec);
  return packageSpec;
}
