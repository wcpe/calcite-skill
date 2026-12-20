import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pluginRoot, requireRuntime } from './runtime.mjs';

export async function withServer(service, run) {
  const runtime = requireRuntime();
  const fromCalcite = createRequire(runtime.api);
  const { Client } = fromCalcite('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = fromCalcite('@modelcontextprotocol/sdk/client/stdio.js');
  const client = new Client({ name: 'calcite-check', version: '1.0.0' });
  const directCalcite = service === 'calcite';
  const transport = new StdioClientTransport({
    command: directCalcite ? (process.platform === 'win32' ? 'calcite.cmd' : 'calcite') : process.execPath,
    args: directCalcite ? ['mcp'] : [join(pluginRoot, 'mcp', 'calcite-mcp.mjs')],
    env: { ...process.env, ...(directCalcite ? {} : { CALCITE_PACKAGE_ROOT: runtime.root }) },
    stderr: 'inherit',
  });
  try {
    await client.connect(transport, { timeout: 15000 });
    const { tools } = await client.listTools();
    const call = async (name, args = {}, timeout = 15000) => {
      const result = await client.callTool({ name, arguments: args }, undefined, { timeout });
      const text = result.content.filter((item) => item.type === 'text').map((item) => item.text).join('\n');
      if (result.isError) throw new Error(`${name} ${text}`);
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    };
    return await run({ names: tools.map((tool) => tool.name), call });
  } finally {
    await client.close();
  }
}
