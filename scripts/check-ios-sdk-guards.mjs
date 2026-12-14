#!/usr/bin/env node
/**
 * Ensures iOS 27.1-only UIKit symbols only appear inside an active
 * canImport(UIKit, _version: 9127.0.85) branch, not behind the Swift compiler version.
 *
 * Conditional compilation blocks are tracked with a stack through their matching
 * #endif, so nested #if blocks cannot hide an unguarded symbol.
 *
 * Usage: node scripts/check-ios-sdk-guards.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const IOS_271_SYMBOLS = [
  'UIHingeInteraction',
  'UIVerticalBarBehavior',
  'duoReservedRegions',
  'axisBehavior',
  'verticalBarCompressionBehavior',
  'setNeedsUpdateOfVerticalBarConfiguration',
  'systemTraitsAffectingVerticalBarEdge',
  'childViewControllerForPreferredVerticalBarBehavior',
];

export const SDK_GUARD = 'canImport(UIKit, _version: 9127.0.85)';

const DIRECTIVE = /^\s*#(if|elseif|else|endif)\b(.*)$/;

const compact = (text) => text.replace(/\s+/g, '');
const SDK_GUARD_COMPACT = compact(SDK_GUARD);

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
 * Replaces Swift comments with spaces, keeping line breaks so line numbers stay stable.
 * String literals (including multi-line and raw strings) are skipped so comment markers
 * inside them are kept, and block comments nest as they do in Swift.
 */
export function stripComments(source) {
  const out = source.split('');
  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };
  let i = 0;
  const n = source.length;
  while (i < n) {
    if (source.startsWith('//', i)) {
      const stop = source.indexOf('\n', i);
      const lineEnd = stop === -1 ? n : stop;
      blank(i, lineEnd);
      i = lineEnd;
    } else if (source.startsWith('/*', i)) {
      let depth = 0;
      let j = i;
      while (j < n) {
        if (source.startsWith('/*', j)) {
          depth += 1;
          j += 2;
        } else if (source.startsWith('*/', j)) {
          depth -= 1;
          j += 2;
          if (depth === 0) break;
        } else {
          j += 1;
        }
      }
      blank(i, j);
      i = j;
    } else if (source[i] === '"' || (source[i] === '#' && /^#+"/.test(source.slice(i, i + 64)))) {
      let hashes = 0;
      while (source[i + hashes] === '#') hashes += 1;
      const quoteStart = i + hashes;
      const multiline = source.startsWith('"""', quoteStart);
      const opener = multiline ? '"""' : '"';
      const closer = opener + '#'.repeat(hashes);
      let j = quoteStart + opener.length;
      while (j < n) {
        if (hashes === 0 && source[j] === '\\') {
          j += 2;
        } else if (source.startsWith(closer, j)) {
          j += closer.length;
          break;
        } else if (!multiline && source[j] === '\n') {
          break;
        } else {
          j += 1;
        }
      }
      i = j;
    } else {
      i += 1;
    }
  }
  return out.join('');
}

/**
 * Returns a list of problems for one Swift source. Each symbol occurrence must sit in
 * a branch whose own condition (or an enclosing branch condition) is the UIKit SDK guard.
 * #else branches and negated guards do not count.
 */
export function analyzeSource(source, file = '<source>') {
  const problems = [];
  const stack = [];
  const lines = stripComments(source).split('\n');
  const symbolRes = IOS_271_SYMBOLS.map((symbol) => [symbol, new RegExp('\\b' + symbol + '\\b')]);

  lines.forEach((text, index) => {
    const lineNo = index + 1;
    const directive = DIRECTIVE.exec(text);
    if (directive) {
      const [, kind, rest] = directive;
      if (kind === 'if') {
        stack.push({ condition: rest, line: lineNo });
      } else if (kind === 'endif') {
        if (stack.length === 0) {
          problems.push(file + ':' + lineNo + ': #endif without matching #if');
        } else {
          stack.pop();
        }
      } else if (stack.length === 0) {
        problems.push(file + ':' + lineNo + ': #' + kind + ' without matching #if');
      } else {
        stack[stack.length - 1].condition = kind === 'elseif' ? rest : null;
      }
      return;
    }
    const guarded = stack.some((frame) => isSdkCondition(frame.condition));
    for (const [symbol, re] of symbolRes) {
      if (re.test(text) && !guarded) {
        problems.push(file + ':' + lineNo + ': iOS 27.1-only symbol ' + symbol + ' is not inside #if ' + SDK_GUARD);
      }
    }
  });

  for (const frame of stack) {
    problems.push(file + ':' + frame.line + ': #if without matching #endif');
  }
  return problems;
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

  const problems = listSwiftFiles(sourcesDir).flatMap((file) =>
    analyzeSource(fs.readFileSync(file, 'utf8'), path.relative(root, file)),
  );
  if (problems.length > 0) fail('\n' + problems.join('\n'));
  console.log('check-ios-sdk-guards: ok');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
