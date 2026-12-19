import { checkCode, edits, projectKind } from '../lib/calcite-rules.mjs';

function hints(input) {
  const event = input.hook_event_name;
  if (!['SessionStart', 'PreToolUse', 'PostToolUse'].includes(event)) return [];
  const kind = projectKind(input.cwd || process.cwd());
  if (event === 'SessionStart') {
    if (kind === 'source') return ['Calcite 源码开发可用 $calcite-dev。全局链接可能指向当前工作树，更新前确认目标。'];
    if (kind === 'consumer') return ['此项目依赖 Calcite。使用方式见 $calcite-usage，独立探针扩展见 $calcite-probe-patterns。'];
    return [];
  }
  const messages = new Set();
  for (const change of edits(input.tool_input)) {
    const file = change.file.replaceAll('\\', '/');
    const content = change.content;
    if (!content.trim()) continue;
    const extension = /\.java$/.test(file) && /\b(?:calcite\.probe\.api|implements\s+CalciteExtension)\b/.test(content);
    const probe = /(^|\/)probe\/src\/main\/java\/calcite\/probe\/.*\.java$/.test(file);
    const client = /(^|\/)src\/(?:client(?:-core)?|repl|cli|mcp\/[^/]+)\.ts$/.test(file);
    const packaging = /(^|\/)(?:package\.json|scripts\/(?:prepare|build-probe|build-hmc-agent)\.mjs)$/.test(file);
    if (!extension && !(kind === 'source' && (probe || client || packaging))) continue;
    if (event === 'PreToolUse') {
      for (const finding of checkCode(file, content).findings) messages.add(`[${finding.ruleId}] ${finding.message}`);
    } else if (extension && !probe) {
      messages.add('请检查服务描述文件、编译用 probe JAR 和 list_extensions 的加载结果。');
    } else if (probe) {
      messages.add('内置探针改动可用 npm run build:probe 和 npm test 验证。涉及映射时补目标版本的实际状态断言。');
    } else if (client) {
      messages.add('先构建 dist，再运行对应 REPL 或 MCP 测试。已启动的 MCP 进程可能仍在使用旧代码。');
    } else if (packaging) {
      messages.add('打包变更可用 npm run build 和 npm pack --dry-run --ignore-scripts 检查 dist 与 vendor。');
    }
  }
  return [...messages].slice(0, 5);
}

try {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    if (raw.length + chunk.length > 1000000) process.exit(0);
    raw += chunk;
  }
  const input = JSON.parse(raw);
  const additionalContext = hints(input).join('\n');
  if (additionalContext) {
    const hookSpecificOutput = { hookEventName: input.hook_event_name, additionalContext };
    process.stdout.write(JSON.stringify({ hookSpecificOutput }) + '\n');
  }
} catch {
  process.exitCode = 0;
}
