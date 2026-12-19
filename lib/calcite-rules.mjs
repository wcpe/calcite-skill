import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export function projectKind(cwd) {
  let folder = resolve(cwd);
  for (let depth = 0; depth < 12; depth++) {
    const file = join(folder, 'package.json');
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat?.isFile() && stat.size < 256000) {
      const pkg = JSON.parse(readFileSync(file, 'utf8'));
      if (pkg.name === '@wcpe/calcite' && existsSync(join(folder, 'probe/src/main/java/calcite/probe/Probe.java'))) {
        return 'source';
      }
      if (pkg.dependencies?.['@wcpe/calcite'] || pkg.devDependencies?.['@wcpe/calcite']) return 'consumer';
    }
    if (existsSync(join(folder, '.git')) || dirname(folder) === folder) break;
    folder = dirname(folder);
  }
}

export function edits(input = {}) {
  const patch = typeof input === 'string' ? input : input.command ?? input.patch ?? input.input;
  if (typeof patch === 'string' && /^\*\*\* (?:Add|Update|Delete) File:/m.test(patch)) {
    const changes = [];
    let current;
    for (const line of patch.split(/\r?\n/)) {
      const header = line.match(/^\*\*\* (Add|Update|Delete) File: (.+)$/);
      if (header) {
        current = header[1] === 'Delete' ? undefined : { file: header[2], lines: [] };
        if (current) changes.push(current);
      } else if (current && line.startsWith('+')) {
        current.lines.push(line.slice(1));
      }
    }
    return changes.map(({ file, lines }) => ({ file, content: lines.join('\n') }));
  }
  const file = input.file_path ?? input.path ?? input.filePath ?? '';
  const parts = Array.isArray(input.edits) ? input.edits : [input];
  const content = parts.map((part) => part.new_string ?? part.new_text ?? part.content ?? '').join('\n');
  return [{ file, content }];
}

const inputMethods = {
  mouseClicked: 'MouseButtonEvent',
  mouseReleased: 'MouseButtonEvent',
  keyPressed: 'KeyEvent',
  keyReleased: 'KeyEvent',
  charTyped: 'CharacterEvent',
};

export function checkCode(filename, content) {
  const file = filename.replaceAll('\\', '/');
  const java = file.endsWith('.java');
  const internal = /(^|\/)probe\/src\/main\/java\//.test(file) || /^package\s+calcite\.probe\s*;/m.test(content);
  const test = /\/src\/test\/|Test\.java$/.test(file);
  const findings = [];
  const seen = new Set();
  function hint(ruleId, line, message) {
    if (seen.has(ruleId)) return;
    seen.add(ruleId);
    findings.push({ ruleId, line, message });
  }
  const lines = content.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    if (/^\s*(?:\/\/|\/\*|\*)/.test(line)) continue;
    const at = index + 1;
    if (!java) {
      if (/(^|\/)src\/client\.ts$/.test(file) && /requireProbe\(\)\.request(?:<.*?>)?\(\s*['"]/.test(line)) {
        hint('CALC006', at, '核对新增调用是否需要公开类型、REPL、MCP、文档或回归用例。');
      }
      continue;
    }
    if (test) continue;
    if (/get(?:Declared)?Method\s*\(\s*"(?:mouseClicked|mouseReleased|keyPressed|keyReleased|charTyped)"/.test(line)) {
      hint('CALC001', at, '屏幕方法可能发生混淆，请检查 Ref.method 和目标版本的签名。');
    }
    const legacy = line.match(/\bref\.method\(.*?"(mouseClicked|mouseReleased|keyPressed|keyReleased|charTyped)"\s*,\s*[23]\s*,/);
    if (legacy && !content.includes(inputMethods[legacy[1]])) {
      hint('CALC002', at, '片段包含旧输入签名。如需兼容新版，请核对相应事件对象的处理分支。');
    }
    if (/get(?:Declared)?Field\s*\(\s*"(?:screen|mouseHandler|keyboardHandler)"/.test(line)) {
      hint('CALC003', at, '读取游戏字段时请检查官方名映射与游戏线程。');
    }
    if (internal && /^\s*import\s+(?:static\s+)?(?!(?:java|javax)\.|calcite\.probe\.)[\w.]+/.test(line)) {
      hint('CALC004', at, '内置 probe 的构建不带第三方 classpath，请核对依赖。');
    }
    if (/catch\s*\([^)]*\)\s*\{\s*\}/.test(line)) {
      hint('CALC005', at, '请确认空 catch 只用于允许失败的探测或清理，关键操作应返回可判断的错误。');
    }
  }
  return { findings };
}
