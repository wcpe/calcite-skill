import { pathToFileURL } from 'node:url';
import { requireRuntime } from '../lib/runtime.mjs';

try {
  const { cli } = requireRuntime();
  process.argv = [process.execPath, cli, 'mcp'];
  await import(pathToFileURL(cli).href);
} catch (error) {
  console.error(`[calcite] ${error.message}`);
  process.exitCode = 1;
}
