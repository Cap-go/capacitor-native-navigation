#!/usr/bin/env node
/**
 * Ensures iOS 27.1-only UIKit code only appears inside an active
 * canImport(UIKit, _version: 9127.0.85) branch, not behind the Swift compiler version.
 *
 * - Conditional compilation blocks are tracked with a stack through their matching #endif.
 * - Only code is analyzed: comments and string literal text are blanked, while string
 *   interpolation expressions are kept.
 * - Besides the fixed iOS 27.1 UIKit list, every func/type declared inside an SDK guard
 *   (and not also declared outside one) is tracked, so calls to SDK-only helpers are checked.
 *
 * Usage: node scripts/check-ios-sdk-guards.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SDK_GUARD = 'canImport(UIKit, _version: 9127.0.85)';

/** iOS 27.1 UIKit identifiers, matched as whole identifiers in code. */
export const IOS_271_SYMBOLS = [
  'UIHingeInteraction',
  'UIVerticalBarBehavior',
  'UIBarButtonItem.AxisBehavior',
  'UIVerticalBarCompressionBehavior',
  'duoReservedRegions',
  'axisBehavior',
  'verticalBarCompressionBehavior',
  'setNeedsUpdateOfVerticalBarConfiguration',
  'systemTraitsAffectingVerticalBarEdge',
  'childViewControllerForPreferredVerticalBarBehavior',
  'preferredVerticalBarBehavior',
];

/** iOS 27.1 UIKit members whose names are also used as plain keys, matched only after a dot. */
export const IOS_271_MEMBERS = ['verticalBarEdge', 'reservedRegions'];

const DIRECTIVE = /^\s*#(if|elseif|else|endif)\b(.*)$/;

const compact = (text) => text.replace(/\s+/g, '');
const SDK_GUARD_COMPACT = compact(SDK_GUARD);

/** Whole-identifier match, or a literal dotted type name such as UIBarButtonItem.AxisBehavior. */
function symbolMatcher(name) {
  if (name.includes('.')) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped);
  }
  return new RegExp('\\b' + name + '\\b');
}

/** Removes parentheses that wrap the whole expression, e.g. ((a)) becomes a. */
function stripOuterParens(expr) {
  let current = expr;
  while (current.startsWith('(') && current.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < current.length; i += 1) {
      if (current[i] === '(') depth += 1;
      else if (current[i] === ')') depth -= 1;
      if (depth === 0 && i < current.length - 1) {
        wrapsAll = false;
        break;
      }
    }
    if (!wrapsAll) break;
    current = current.slice(1, -1);
  }
  return current;
}

/** Splits on a top-level binary operator (&& or ||), ignoring nested parentheses. */
function splitTopLevel(expr, operator) {
  const parts = [];
  let depth = 0;
  let last = 0;
  for (let i = 0; i < expr.length; i += 1) {
    if (expr[i] === '(') depth += 1;
    else if (expr[i] === ')') depth -= 1;
    else if (depth === 0 && expr.startsWith(operator, i)) {
      parts.push(expr.slice(last, i));
      last = i + operator.length;
      i += operator.length - 1;
    }
  }
  parts.push(expr.slice(last));
  return parts;
}

/**
 * True only when the condition logically implies the SDK guard: the guard itself, or a
 * top-level && conjunction with the guard as one operand. Any || (at any level that reaches
 * the guard) or a negation makes the guard optional, so it is rejected.
 */
function impliesSdkGuard(expr) {
  const e = stripOuterParens(expr);
  if (e === SDK_GUARD_COMPACT) return true;
  const disjuncts = splitTopLevel(e, '||');
  if (disjuncts.length > 1) return disjuncts.every((part) => impliesSdkGuard(part));
  const conjuncts = splitTopLevel(e, '&&');
  if (conjuncts.length > 1) return conjuncts.some((part) => impliesSdkGuard(part));
  return false;
}

export function isSdkCondition(condition) {
  return condition !== null && impliesSdkGuard(compact(condition));
}

/**
 * Returns the source with comments and string literal text replaced by spaces. Line breaks
 * are kept so line numbers stay stable. String interpolation (\( ) or \#( ) for raw strings)
 * stays as code. Block comments nest as they do in Swift. Extended regex literals (#/.../#,
 * ##/.../## and so on) are blanked like strings, so a // inside one is not read as a comment.
 * Bare /.../ literals need no handling: an unescaped / ends them, so they never hold //.
 */
export function codeOnly(source) {
  const out = source.split('');
  const n = source.length;
  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };

  const isStringStart = (i) => source[i] === '"' || (source[i] === '#' && /^#+"/.test(source.slice(i, i + 64)));
  const isRegexStart = (i) => source[i] === '#' && /^#+\//.test(source.slice(i, i + 64));

  // Scans code from i. With untilParen, stops after the ) closing an interpolation.
  function scanCode(i, untilParen) {
    let depth = 0;
    while (i < n) {
      if (source.startsWith('//', i)) {
        const stop = source.indexOf('\n', i);
        const lineEnd = stop === -1 ? n : stop;
        blank(i, lineEnd);
        i = lineEnd;
      } else if (source.startsWith('/*', i)) {
        let nested = 0;
        let j = i;
        while (j < n) {
          if (source.startsWith('/*', j)) {
            nested += 1;
            j += 2;
          } else if (source.startsWith('*/', j)) {
            nested -= 1;
            j += 2;
            if (nested === 0) break;
          } else {
            j += 1;
          }
        }
        blank(i, j);
        i = j;
      } else if (isStringStart(i)) {
        i = scanString(i);
      } else if (isRegexStart(i)) {
        i = scanRegex(i);
      } else if (untilParen && source[i] === '(') {
        depth += 1;
        i += 1;
      } else if (untilParen && source[i] === ')') {
        if (depth === 0) return i + 1;
        depth -= 1;
        i += 1;
      } else {
        i += 1;
      }
    }
    return i;
  }

  // Scans a string literal starting at i (on the first # or quote) and returns the index after it.
  function scanString(i) {
    let hashes = 0;
    while (source[i + hashes] === '#') hashes += 1;
    const quoteStart = i + hashes;
    const multiline = source.startsWith('"""', quoteStart);
    const opener = multiline ? '"""' : '"';
    const closer = opener + '#'.repeat(hashes);
    const escape = '\\' + '#'.repeat(hashes);
    let j = quoteStart + opener.length;
    let textStart = j;
    while (j < n) {
      if (source.startsWith(escape + '(', j)) {
        blank(textStart, j);
        j = scanCode(j + escape.length + 1, true);
        textStart = j;
      } else if (source.startsWith(escape, j)) {
        j += escape.length + 1;
      } else if (source.startsWith(closer, j)) {
        blank(textStart, j);
        return j + closer.length;
      } else if (!multiline && source[j] === '\n') {
        break;
      } else {
        j += 1;
      }
    }
    blank(textStart, j);
    return j;
  }

  // Scans an extended regex literal starting at i (on the first #) and returns the index after it.
  // A single-line literal ends at its line break; one whose #/ is followed by a newline is multiline.
  function scanRegex(i) {
    let hashes = 0;
    while (source[i + hashes] === '#') hashes += 1;
    const textStart = i + hashes + 1;
    const multiline = source[textStart] === '\n' || source.startsWith('\r\n', textStart);
    const closer = '/' + '#'.repeat(hashes);
    let j = textStart;
    while (j < n) {
      if (source[j] === '\\') {
        j += 2;
      } else if (source.startsWith(closer, j)) {
        blank(textStart, j);
        return j + closer.length;
      } else if (!multiline && source[j] === '\n') {
        break;
      } else {
        j += 1;
      }
    }
    blank(textStart, j);
    return j;
  }

  scanCode(0, false);
  return out.join('');
}

/** Calls visit(text, lineNo, guarded) for each non-directive code line; returns directive problems. */
function walkLines(source, file, visit) {
  const problems = [];
  const stack = [];
  codeOnly(source)
    .split('\n')
    .forEach((text, index) => {
      const lineNo = index + 1;
      const directive = DIRECTIVE.exec(text);
      if (directive) {
        const [, kind, rest] = directive;
        if (kind === 'if') {
          stack.push({ condition: rest, line: lineNo });
        } else if (kind === 'endif') {
          if (stack.length === 0) problems.push(file + ':' + lineNo + ': #endif without matching #if');
          else stack.pop();
        } else if (stack.length === 0) {
          problems.push(file + ':' + lineNo + ': #' + kind + ' without matching #if');
        } else {
          stack[stack.length - 1].condition = kind === 'elseif' ? rest : null;
        }
        return;
      }
      visit(
        text,
        lineNo,
        stack.some((frame) => isSdkCondition(frame.condition)),
      );
    });
  for (const frame of stack) problems.push(file + ':' + frame.line + ': #if without matching #endif');
  return problems;
}

const TYPE_KEYWORDS = new Set(['func', 'class', 'struct', 'enum', 'protocol', 'typealias', 'actor']);
const MEMBER_KEYWORDS = new Set(['var', 'let', 'subscript', 'init', 'deinit', 'case', 'extension', 'import']);
const MODIFIERS = new Set([
  'override',
  'private',
  'fileprivate',
  'internal',
  'public',
  'open',
  'package',
  'static',
  'final',
  'mutating',
  'nonmutating',
  'required',
  'convenience',
  'dynamic',
  'lazy',
  'weak',
  'unowned',
  'nonisolated',
  'isolated',
  'indirect',
  'optional',
  'consuming',
  'borrowing',
  'distributed',
]);
const TOKEN = /@?[A-Za-z_]\w*|\S/g;

const SCOPE_KEYWORDS = new Set(['class', 'struct', 'enum', 'protocol', 'actor']);

/** Skips a balanced open/close token group starting at tokens[i]; returns the index after it. */
function skipGroup(tokens, i, open, close) {
  let depth = 0;
  for (let j = i; j < tokens.length; j += 1) {
    if (tokens[j].value === open) depth += 1;
    else if (tokens[j].value === close && --depth === 0) return j + 1;
  }
  return tokens.length;
}

/**
 * The parameter clause (and generic clause) of a func whose name ends just before tokens[i],
 * written as compact text, so overloads with different parameters get different keys while a
 * same-signature #else implementation keeps the same key.
 */
function signatureAt(tokens, i) {
  let start = i;
  if (tokens[start]?.value === '<') start = skipGroup(tokens, start, '<', '>');
  if (tokens[start]?.value !== '(') return '';
  const end = skipGroup(tokens, start, '(', ')');
  return tokens
    .slice(i, end)
    .map((t) => t.value)
    .join(' ');
}

/**
 * Names of funcs and types declared only inside SDK guards across the given sources.
 * Declarations are read from a token stream, so modifiers on earlier lines still apply.
 * Overrides are skipped (their names belong to the superclass), class used as a member
 * modifier (class func, class var, class subscript) is not a type declaration, and a name
 * is left out only when it also has an unguarded declaration in the same enclosing type with
 * the same parameter clause (a fallback). A different overload is not a fallback. Extensions share the scope of the type they extend, and an
 * unguarded declaration on an unrelated type does not count as a fallback.
 */
export function collectGuardedDeclarations(files) {
  const guardedKeys = new Map();
  const openKeys = new Set();
  for (const { source, file } of files) {
    const tokens = [];
    walkLines(source, file, (text, _lineNo, guarded) => {
      for (const match of text.matchAll(TOKEN)) tokens.push({ value: match[0], guarded });
    });
    let isOverride = false;
    let parenDepth = 0;
    let pendingScope = null;
    const braces = [];
    const scopeKey = (name) => [...braces.filter(Boolean), name].join('.');
    for (let i = 0; i < tokens.length; i += 1) {
      const { value, guarded } = tokens[i];
      const next = tokens[i + 1]?.value;
      if (value === '{') {
        braces.push(pendingScope);
        pendingScope = null;
        continue;
      }
      if (value === '}') {
        braces.pop();
        continue;
      }
      if (parenDepth > 0) {
        if (value === '(') parenDepth += 1;
        else if (value === ')') parenDepth -= 1;
        continue;
      }
      if (value.startsWith('@')) {
        if (next === '(') {
          parenDepth = 1;
          i += 1;
        }
        continue;
      }
      if (value === 'override') {
        isOverride = true;
        continue;
      }
      if (MODIFIERS.has(value)) continue;
      if (value === 'class' && next && (MODIFIERS.has(next) || MEMBER_KEYWORDS.has(next) || next === 'func')) {
        continue;
      }
      if (value === 'extension' && next && /^[A-Za-z_]\w*$/.test(next)) {
        let name = next;
        i += 1;
        while (tokens[i + 1]?.value === '.' && /^[A-Za-z_]\w*$/.test(tokens[i + 2]?.value ?? '')) {
          name += '.' + tokens[i + 2].value;
          i += 2;
        }
        pendingScope = name;
        isOverride = false;
        continue;
      }
      if (TYPE_KEYWORDS.has(value) && next && /^[A-Za-z_]\w*$/.test(next)) {
        if (!isOverride) {
          const key = scopeKey(next) + (value === 'func' ? signatureAt(tokens, i + 2) : '');
          if (guarded) guardedKeys.set(key, next);
          else openKeys.add(key);
        }
        if (SCOPE_KEYWORDS.has(value)) pendingScope = next;
        i += 1;
      }
      isOverride = false;
    }
  }
  const names = new Set();
  for (const [key, name] of guardedKeys) if (!openKeys.has(key)) names.add(name);
  return [...names].sort();
}

/**
 * Returns a list of problems for one Swift source. Each tracked reference must sit in a branch
 * whose own condition (or an enclosing branch condition) implies the UIKit SDK guard.
 * #else branches, negated guards and || conditions do not count.
 */
export function analyzeSource(source, file = '<source>', extraSymbols = []) {
  const matchers = [
    ...IOS_271_SYMBOLS.map((name) => [name, symbolMatcher(name)]),
    // A declaration of a tracked helper name is not a reference to it (e.g. an unrelated type's
    // own unguarded method with the same name), so only uses are matched.
    ...extraSymbols.map((name) => [
      name,
      new RegExp('(?<!\\b(?:func|class|struct|enum|protocol|typealias|actor)\\s+)\\b' + name + '\\b'),
    ]),
    ...IOS_271_MEMBERS.map((name) => ['.' + name, new RegExp('\\.\\s*' + name + '\\b')]),
  ];
  // Swift allows a line break after the dot of a member access (traitCollection.\n verticalBarEdge),
  // so a line starting with a tracked member also counts when the previous code line ends with a dot.
  const splitMembers = IOS_271_MEMBERS.map((name) => ['.' + name, new RegExp('^\\s*' + name + '\\b')]);
  const problems = [];
  let previousEndsWithDot = false;
  const directiveProblems = walkLines(source, file, (text, lineNo, guarded) => {
    const endsWithDot = previousEndsWithDot;
    if (text.trim() !== '') previousEndsWithDot = /\.\s*$/.test(text);
    if (guarded) return;
    const report = (name) =>
      problems.push(file + ':' + lineNo + ': iOS 27.1-only symbol ' + name + ' is not inside #if ' + SDK_GUARD);
    for (const [name, re] of matchers) {
      if (re.test(text)) report(name);
    }
    if (endsWithDot) {
      for (const [name, re] of splitMembers) {
        if (re.test(text)) report(name);
      }
    }
  });
  return [...problems, ...directiveProblems];
}

/** Analyzes several sources together, tracking helpers declared inside SDK guards in any of them. */
export function analyzeSources(files) {
  const extra = collectGuardedDeclarations(files);
  return files.flatMap(({ source, file }) => analyzeSource(source, file, extra));
}

function listSwiftFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listSwiftFiles(full);
    return entry.name.endsWith('.swift') ? [full] : [];
  });
}

function main() {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const sourcesDir = path.join(root, 'ios/Sources');
  const pluginSwift = path.join(sourcesDir, 'NativeNavigationPlugin/NativeNavigationPlugin.swift');
  const fail = (message) => {
    console.error('check-ios-sdk-guards: ' + message);
    process.exit(1);
  };

  if (!fs.existsSync(pluginSwift)) fail('missing ' + pluginSwift);
  if (!fs.readFileSync(pluginSwift, 'utf8').includes(SDK_GUARD)) {
    fail('expected ' + SDK_GUARD + ' in NativeNavigationPlugin.swift');
  }

  const files = listSwiftFiles(sourcesDir).map((file) => ({
    file: path.relative(root, file),
    source: fs.readFileSync(file, 'utf8'),
  }));
  const problems = analyzeSources(files);
  if (problems.length > 0) fail('\n' + problems.join('\n'));
  if (process.argv.includes('--list')) console.log(collectGuardedDeclarations(files).join('\n'));
  console.log('check-ios-sdk-guards: ok');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
