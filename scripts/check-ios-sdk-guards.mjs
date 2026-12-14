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

function normalize(condition) {
  return condition.replace(/\s+/g, ' ').trim();
}

const SDK_GUARD_RE = new RegExp(
  '(^|[^!\\w])' +
    normalize(SDK_GUARD)
      .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
      .replace(/ /g, '\\s*'),
);

function isSdkCondition(condition) {
  return condition !== null && SDK_GUARD_RE.test(normalize(condition));
}

/** Replaces comments with spaces, keeping line breaks so line numbers stay stable. */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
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
