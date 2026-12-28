import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { checkCode } from '../lib/calcite-rules.mjs';
import { manifest, pluginRoot, runtimeInfo } from '../lib/runtime.mjs';

const documents = new Map();
for (const name of ['review', 'singleplayer']) {
  for (const extension of ['yaml', 'json']) {
    const sample = 'calcite-visual-acceptance/assets/' + name + '.' + extension;
    documents.set(sample, join(pluginRoot, 'skills', sample));
  }
}
for (const skill of readdirSync(join(pluginRoot, 'skills'), { withFileTypes: true })) {
  if (!skill.isDirectory()) continue;
  const root = join(pluginRoot, 'skills', skill.name);
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === 'SKILL.md') {
      documents.set(`${skill.name}/SKILL.md`, join(root, entry.name));
    }
    if (entry.isDirectory() && entry.name === 'references') {
      for (const file of readdirSync(join(root, entry.name), { withFileTypes: true })) {
        if (file.isFile() && file.name.endsWith('.md')) {
          documents.set(`${skill.name}/references/${file.name}`, join(root, entry.name, file.name));
        }
      }
    }
  }
}

function readDoc(name) {
  const file = documents.get(name.replaceAll('\\', '/'));
  if (!file) throw new Error('不允许读取未列入 calcite_info 的文档。');
  return readFileSync(file, 'utf8');
}

function searchDocs({ query, limit = 8 }) {
  const terms = [...new Set(query.toLowerCase().trim().split(/\s+/))];
  const hits = [];
  for (const file of documents.keys()) {
    readDoc(file).split(/\r?\n/).forEach((text, index) => {
      const lower = text.toLowerCase();
      const score = terms.filter((term) => lower.includes(term)).length;
      if (score) hits.push({ file, line: index + 1, score, text: text.trim().slice(0, 240) });
    });
  }
  hits.sort((left, right) => right.score - left.score || left.file.localeCompare(right.file) || left.line - right.line);
  return { results: hits.slice(0, limit) };
}

const string = { type: 'string', minLength: 1 };
const tools = [];
const handlers = new Map();
function register(name, description, properties, required, handler) {
  const inputSchema = { type: 'object', properties, required, additionalProperties: false };
  tools.push({ name, description, inputSchema, annotations: { readOnlyHint: true } });
  handlers.set(name, (args) => {
    if (!args || Array.isArray(args) || typeof args !== 'object') throw new Error('需要参数对象。');
    for (const key of Object.keys(args)) {
      if (!Object.hasOwn(properties, key)) throw new Error('参数不受支持。');
    }
    for (const [key, spec] of Object.entries(properties)) {
      if (!Object.hasOwn(args, key) && !required.includes(key)) continue;
      const value = args[key];
      if (spec.type === 'string' && (typeof value !== 'string' || !value.trim() || value.length > spec.maxLength)) {
        throw new Error(`请检查 ${key} 的字符串长度。`);
      }
      if (spec.type === 'integer' && (!Number.isInteger(value) || value < spec.minimum || value > spec.maximum)) {
        throw new Error(`请检查 ${key} 的整数范围。`);
      }
    }
    return handler(args);
  });
}

register('calcite_info', '列出插件版本、技能文档和两个服务的职责。', {}, [], () => ({
  name: manifest.name, version: manifest.version, docCount: documents.size, docs: [...documents.keys()],
  runtime: 'calcite · list_clients / launch_client / get_state',
  guide: 'calcite-guide · 本地文档与检查，不管理游戏实例',
}));
register('calcite_doctor', '检查 Node、全局 Calcite 和构建文件，不启动游戏或输出用户路径。', {}, [], () => runtimeInfo());
register('calcite_search', '检索使用方式、扩展、调试与验收文档。', {
  query: { ...string, maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 30, default: 8 },
}, ['query'], searchDocs);
register('calcite_read', '读取 calcite_info 列出的完整文档。', { name: string }, ['name'], ({ name }) => readDoc(name));
register('calcite_check_code', '检查给定 Java 或 TypeScript 片段，仅提供静态提示，不读取项目文件。', {
  filename: { ...string, description: '用于判断代码类型的相对路径，默认 Gui.java' },
  content: { ...string, maxLength: 200000 },
}, ['content'], ({ filename = 'Gui.java', content }) => checkCode(filename, content));
register('calcite_version_matrix', '查询屏幕输入签名、键码和窗口坐标的版本样本。', {}, [],
  () => readDoc('calcite-e2e-testing/references/version-matrix.md'));

const revisions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
function handle(message) {
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return { error: { code: -32600, message: 'Invalid Request' } };
  }
  const { id, method, params } = message;
  if (id === undefined) return;
  if (method === 'initialize') {
    return { result: {
      protocolVersion: revisions.includes(params?.protocolVersion) ? params.protocolVersion : revisions[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'calcite-guide', version: manifest.version },
    } };
  }
  if (method === 'ping') return { result: {} };
  if (method === 'tools/list') return { result: { tools } };
  if (method !== 'tools/call') return { error: { code: -32601, message: 'Method not found' } };
  const handler = handlers.get(params?.name);
  if (!handler) return { error: { code: -32602, message: 'Unknown tool' } };
  try {
    const value = handler(params.arguments ?? {});
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return { result: { content: [{ type: 'text', text }] } };
  } catch (error) {
    const text = error.code ? '读取插件资源失败，请检查安装。' : error.message;
    return { result: { isError: true, content: [{ type: 'text', text }] } };
  }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  let response;
  try {
    const request = JSON.parse(line);
    const reply = handle(request);
    if (!reply) continue;
    response = { jsonrpc: '2.0', id: request?.id ?? null, ...reply };
  } catch {
    response = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } };
  }
  process.stdout.write(JSON.stringify(response) + '\n');
}
