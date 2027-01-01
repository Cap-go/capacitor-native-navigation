#!/usr/bin/env node
/**
 * Ensures iOS 27.1-only UIKit code only appears inside an active
 * canImport(UIKit, _version: 9127.0.85) branch, not behind the Swift compiler version.
 *
 * - Conditional compilation blocks are tracked with a stack through their matching #endif.
 * - Only code is analyzed: comments and string literal text are blanked, while string
 *   interpolation expressions are kept.
 * - Besides the fixed iOS 27.1 UIKit list, every func/type declared inside an SDK guard is
 *   tracked, so calls to SDK-only helpers are checked. A call is accepted when a fallback
 *   declaration exists in every older SDK build that compiles the call.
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
  // Swift name of the Objective-C childViewControllerForPreferredVerticalBarBehavior property.
  'childForPreferredVerticalBarBehavior',
  'childViewControllerForPreferredVerticalBarBehavior',
  'preferredVerticalBarBehavior',
];

/** iOS 27.1 UIKit members whose names are also used as plain keys, matched only after a dot. */
export const IOS_271_MEMBERS = ['verticalBarEdge', 'reservedRegions'];

const DIRECTIVE = /^\s*#(if|elseif|else|endif)\b(.*)$/;

const compact = (text) => text.replace(/\s+/g, '');
const SDK_GUARD_COMPACT = compact(SDK_GUARD);

/**
 * Whole-identifier match, also for a dotted type name such as UIBarButtonItem.AxisBehavior, which
 * Swift allows to have whitespace and line breaks around the dot.
 */
function symbolMatcher(name) {
  return new RegExp('\\b' + name.split('.').join('\\s*\\.\\s*') + '\\b', 'g');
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

const CONDITION_ATOM = /[A-Za-z_]\w*(?:\([^()]*\))?/g;
const VERSION_ATOM = /^(swift|compiler)\((>=|<)([\d.]+)\)$/;

/** Value of a condition atom that is the same in every build of this iOS-only plugin, else undefined. */
function constantAtom(atom) {
  if (atom === 'true' || atom === 'canImport(UIKit)') return true;
  if (atom === 'false') return false;
  const platform = /^os\((\w+)\)$/.exec(atom);
  return platform ? platform[1] === 'iOS' : undefined;
}

/** Rewrites compiler(<X) as the negation of compiler(>=X), so both forms share one atom. */
function versionAtom(atom) {
  const match = VERSION_ATOM.exec(atom);
  return match?.[2] === '<' ? { atom: match[1] + '(>=' + match[3] + ')', negated: true } : { atom, negated: false };
}

/** Evaluates a compact condition in a build, given as a map from condition atom to its value. */
function evaluateCondition(expr, build) {
  const e = stripOuterParens(expr);
  const disjuncts = splitTopLevel(e, '||');
  if (disjuncts.length > 1) return disjuncts.some((part) => evaluateCondition(part, build));
  const conjuncts = splitTopLevel(e, '&&');
  if (conjuncts.length > 1) return conjuncts.every((part) => evaluateCondition(part, build));
  if (e.startsWith('!')) return !evaluateCondition(e.slice(1), build);
  const { atom, negated } = versionAtom(e);
  return (constantAtom(atom) ?? build.get(atom) ?? false) !== negated;
}

function compareVersions(a, b) {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number));
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** False when a build claims compiler(>=6.4) without compiler(>=6.2), which cannot happen. */
function isPossibleBuild(build) {
  const versions = [...build].flatMap(([atom, value]) => {
    const match = VERSION_ATOM.exec(atom);
    return match ? [{ tool: match[1], version: match[3], value }] : [];
  });
  return !versions.some(
    (high) =>
      high.value &&
      versions.some((low) => !low.value && low.tool === high.tool && compareVersions(low.version, high.version) <= 0),
  );
}

/**
 * True when code under the use conditions compiles in some build without the iOS 27.1 SDK in
 * which none of the fallback declarations exist. Conditions are lists of { expr, value } that
 * must all hold (see branchConditions). Every combination of the condition atoms is tried.
 */
function lacksFallback(use, fallbacks) {
  const atoms = new Set();
  for (const { expr } of [use, ...fallbacks].flat()) {
    for (const [match] of expr.matchAll(CONDITION_ATOM)) {
      const { atom } = versionAtom(match);
      if (atom !== SDK_GUARD_COMPACT && constantAtom(atom) === undefined) atoms.add(atom);
    }
  }
  const names = [...atoms];
  const build = new Map([[SDK_GUARD_COMPACT, false]]);
  const holds = (conditions) => conditions.every(({ expr, value }) => evaluateCondition(expr, build) === value);
  const search = (index) => {
    if (index === names.length) return isPossibleBuild(build) && holds(use) && !fallbacks.some(holds);
    return [true, false].some((value) => {
      build.set(names[index], value);
      return search(index + 1);
    });
  };
  return search(0);
}

/** What must hold for the current branches to compile: own conditions true, earlier siblings false. */
function branchConditions(stack) {
  return stack.flatMap(({ condition, earlier }) => [
    ...earlier.map((expr) => ({ expr: compact(expr), value: false })),
    ...(condition === null ? [] : [{ expr: compact(condition), value: true }]),
  ]);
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

/** Drops the backticks of quoted identifiers, except around keywords, which need them to stay names. */
function unquoteIdentifiers(text) {
  return text.replace(/`([A-Za-z_]\w*)`/g, (quoted, name) =>
    TYPE_KEYWORDS.has(name) || MEMBER_KEYWORDS.has(name) || MODIFIERS.has(name) ? quoted : name,
  );
}

/**
 * Calls visit(text, lineNo, guarded, conditions) for each non-directive code line, with quoted
 * identifiers unquoted; returns directive problems.
 */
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
          stack.push({ condition: rest, earlier: [], line: lineNo });
        } else if (kind === 'endif') {
          if (stack.length === 0) problems.push(file + ':' + lineNo + ': #endif without matching #if');
          else stack.pop();
        } else if (stack.length === 0) {
          problems.push(file + ':' + lineNo + ': #' + kind + ' without matching #if');
        } else {
          const frame = stack[stack.length - 1];
          if (frame.condition !== null) frame.earlier.push(frame.condition);
          frame.condition = kind === 'elseif' ? rest : null;
        }
        return;
      }
      visit(
        unquoteIdentifiers(text),
        lineNo,
        stack.some((frame) => isSdkCondition(frame.condition)),
        branchConditions(stack),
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

/** True for the > of a -> arrow, which does not close a generic clause. */
function isArrowHead(tokens, i) {
  return tokens[i]?.value === '>' && tokens[i - 1]?.value === '-';
}

/** Skips a balanced open/close token group starting at tokens[i]; returns the index after it. */
function skipGroup(tokens, i, open, close) {
  let depth = 0;
  for (let j = i; j < tokens.length; j += 1) {
    if (tokens[j].value === open) depth += 1;
    else if (tokens[j].value === close && !isArrowHead(tokens, j) && --depth === 0) return j + 1;
  }
  return tokens.length;
}

/** Splits the tokens of a parameter list on its top-level commas. */
function splitParameters(tokens) {
  const parameters = [[]];
  let depth = 0;
  tokens.forEach(({ value }, i) => {
    if ('([{<'.includes(value)) depth += 1;
    else if (')]}>'.includes(value) && !isArrowHead(tokens, i)) depth -= 1;
    if (value === ',' && depth === 0) parameters.push([]);
    else parameters[parameters.length - 1].push(value);
  });
  return parameters.filter((parameter) => parameter.length > 0);
}

/**
 * A parameter as its external label and type. The internal name is dropped, since callers never
 * see it. Of a default value only its presence is kept, since that decides which calls compile.
 */
function normalizeParameter(values) {
  const colon = values.indexOf(':');
  const label = values.slice(0, colon).find((value) => value !== '`' && !value.startsWith('@'));
  const type = values.slice(colon + 1);
  const equals = type.indexOf('=');
  return [label, ':', ...(equals === -1 ? type : [...type.slice(0, equals), '= default'])].join(' ');
}

const TYPE_PREFIXES = new Set(['some', 'any', 'inout', 'borrowing', 'consuming', 'sending', 'isolated', '~']);

/** Skips async, throws, throws(Failure) and rethrows; returns the index after them. */
function skipEffects(tokens, i) {
  let j = i;
  while (['async', 'throws', 'rethrows'].includes(tokens[j]?.value)) {
    j += 1;
    if (tokens[j - 1].value === 'throws' && tokens[j]?.value === '(') j = skipGroup(tokens, j, '(', ')');
  }
  return j;
}

/**
 * Skips one type (or an integer generic argument) starting at tokens[i]; returns the index after
 * it. Following the type grammar ends a bodyless requirement before the next declaration, and
 * lets class be a constraint.
 */
function skipType(tokens, i) {
  const at = (j) => tokens[j]?.value;
  let j = i;
  while (TYPE_PREFIXES.has(at(j)) || at(j)?.startsWith('@')) j += 1;
  if (at(j) === '(') j = skipGroup(tokens, j, '(', ')');
  else if (at(j) === '[') j = skipGroup(tokens, j, '[', ']');
  else if (/^[-\d]$/.test(at(j) ?? '')) while (/^[-\d]$/.test(at(j) ?? '')) j += 1;
  else j += 1;
  for (;;) {
    if (at(j) === '<') j = skipGroup(tokens, j, '<', '>');
    else if (at(j) === '?' || at(j) === '!') j += 1;
    else if (at(j) === '.') j += 2;
    else break;
  }
  if (at(j) === '&') return skipType(tokens, j + 1);
  const arrow = skipEffects(tokens, j);
  if (at(arrow) === '-' && at(arrow + 1) === '>') return skipType(tokens, arrow + 2);
  return j;
}

/** Splits the text of a protocol composition such as P & Q, ignoring any & inside brackets. */
const splitComposition = (text) => text.split(/ & (?![^(<[]*[)>\]])/);

/**
 * The sorted requirements of the where clause starting at tokens[i], or none if there is no where.
 * T: P & Q counts as the two requirements T: P and T: Q.
 */
function whereRequirements(tokens, i) {
  if (tokens[i]?.value !== 'where') return [];
  const text = (from, to) =>
    tokens
      .slice(from, to)
      .map((t) => t.value)
      .join(' ');
  const requirements = [];
  let j = i;
  do {
    const start = j + 1;
    j = skipType(tokens, start);
    while (tokens[j]?.value === ':' || tokens[j]?.value === '=') j += 1;
    const subject = text(start, j);
    const typeStart = j;
    j = skipType(tokens, j);
    for (const part of splitComposition(text(typeStart, j))) requirements.push(subject + ' ' + part);
  } while (tokens[j]?.value === ',');
  return requirements.sort();
}

/** The index after the effects and return type that follow a parameter clause ending at tokens[i]. */
function skipResult(tokens, i) {
  const j = skipEffects(tokens, i);
  return tokens[j]?.value === '-' && tokens[j + 1]?.value === '>' ? skipType(tokens, j + 2) : j;
}

/**
 * Reads an extension header whose extended type starts at tokens[i]. Returns the name of the
 * type, the requirements its members need (generic arguments and where clause) and the index
 * of the opening brace.
 */
function extensionHeader(tokens, i) {
  const typeEnd = skipType(tokens, i);
  const requirements = [];
  let name = '';
  for (let j = i; j < typeEnd;) {
    const end = tokens[j]?.value === '<' ? skipGroup(tokens, j, '<', '>') : j + 1;
    const text = tokens
      .slice(j, end)
      .map((t) => t.value)
      .join('');
    if (text.startsWith('<')) requirements.push(name + text);
    else name += text;
    j = end;
  }
  let open = typeEnd;
  while (open < tokens.length && tokens[open].value !== '{') {
    if (tokens[open].value === 'where') requirements.push(...whereRequirements(tokens, open));
    open += 1;
  }
  return { name, requirements, open };
}

/** The types a class or protocol whose name ends just before tokens[i] inherits from or conforms to. */
function inheritedTypes(tokens, i) {
  let j = tokens[i]?.value === '<' ? skipGroup(tokens, i, '<', '>') : i;
  if (tokens[j]?.value !== ':') return [];
  const types = [];
  do {
    const start = j + 1;
    j = skipType(tokens, start);
    const text = tokens
      .slice(start, j)
      .map((t) => t.value)
      .join(' ');
    types.push(...splitComposition(text));
  } while (tokens[j]?.value === ',');
  return types;
}

/**
 * True when a declaration with the given requirements also meets the wanted one: it is listed, or
 * it is T: Base while T: Derived is listed and Derived inherits from Base.
 */
function meetsRequirement(wanted, requirements, basesOf) {
  const reached = new Set(requirements);
  for (const requirement of reached) {
    const [subject, type] = requirement.split(' : ');
    for (const base of (type && basesOf.get(type)) || []) reached.add(subject + ' : ' + base);
  }
  return reached.has(wanted);
}

/** Maps each type to the bases it has in every build without the iOS 27.1 SDK. */
function basesInOlderBuilds(inheritance) {
  const basesOf = new Map();
  for (const [type, bases] of inheritance) {
    basesOf.set(
      type,
      [...bases].filter(([, declarations]) => !lacksFallback([], declarations)).map(([base]) => base),
    );
  }
  return basesOf;
}

/** True for an identifier that can name a declared type, so not for a keyword that starts a declaration. */
function isTypeName(value) {
  const isKeyword = TYPE_KEYWORDS.has(value) || MEMBER_KEYWORDS.has(value) || MODIFIERS.has(value);
  return /^[A-Za-z_]\w*$/.test(value ?? '') && !isKeyword;
}

/**
 * True for a keyword used as a member name (Kind.extension), quoted name, label (g(extension: 1))
 * or constraint (T: class), so not as the start or modifier of a declaration.
 */
function isPlainName(tokens, i) {
  const at = (j) => tokens[j]?.value;
  const isMember = at(i - 1) === '.' && at(i - 2) !== '.';
  const isQuoted = at(i - 1) === '`' && at(i + 1) === '`';
  const isConstraint = at(i) === 'class' && at(i - 1) === ':' && !isTypeName(at(i + 1));
  return isMember || isQuoted || isConstraint || ['(', ','].includes(at(i - 1)) || at(i + 1) === ':';
}

/**
 * The generic clause, normalized parameter clause, effects, result type and where clause of a func
 * whose name ends just before tokens[i], so overloads that differ in any of them get different keys
 * while a same-signature #else implementation keeps the same key.
 */
function signatureAt(tokens, i) {
  let start = i;
  if (tokens[start]?.value === '<') start = skipGroup(tokens, start, '<', '>');
  if (tokens[start]?.value !== '(') return '';
  const end = skipGroup(tokens, start, '(', ')');
  const generics = tokens.slice(i, start).map((t) => t.value);
  const parameters = splitParameters(tokens.slice(start + 1, end - 1)).map(normalizeParameter);
  const resultEnd = skipResult(tokens, end);
  const result = tokens
    .slice(end, resultEnd)
    .map((t) => t.value)
    .join(' ')
    .replace(/ ?- > (?:Void|\( \))$/, '');
  const requirements = whereRequirements(tokens, resultEnd);
  const where = requirements.length > 0 ? ' where ' + requirements.join(' , ') : '';
  return generics.join(' ') + '(' + parameters.join(' , ') + ') ' + result + where;
}

/**
 * Funcs and types declared inside SDK guards across the given sources, as a map from name to
 * one list of fallbacks per guarded declaration. A fallback is an unguarded declaration in the
 * same enclosing type with the same signature, given as its branch conditions.
 * Declarations are read from a token stream, so modifiers on earlier lines still apply.
 * Overrides are skipped (their names belong to the superclass), and class used as a member
 * modifier (class func, class var, class subscript) is not a type declaration. A different
 * overload is not a fallback. Extensions share the scope of the type they extend, but one in a
 * constrained extension is a fallback only for a declaration whose constraints imply its own. A
 * static func and an instance func are not fallbacks for each other. An
 * unguarded declaration on an unrelated type does not count as a fallback. Every function,
 * accessor or closure body is a scope of its own, so a local func is never a fallback for a member.
 */
function collectHelpers(files, scopesByFile = new Map()) {
  const guardedDeclarations = [];
  const fallbacksByKey = new Map();
  const inheritance = new Map();
  let bodyCount = 0;
  for (const { source, file } of files) {
    const tokens = [];
    const scopes = new Map();
    scopesByFile.set(file, scopes);
    walkLines(source, file, (text, lineNo, guarded, conditions) => {
      for (const match of text.matchAll(TOKEN))
        tokens.push({ value: match[0], guarded, conditions, lineNo, column: match.index });
    });
    let isOverride = false;
    let isStatic = false;
    let access = null;
    let parenDepth = 0;
    let pendingScope = null;
    const braces = [];
    const scopeKey = (name) => [...braces.map((scope) => scope.name), name].join('.');
    for (let i = 0; i < tokens.length; i += 1) {
      const { value, guarded, conditions, lineNo, column } = tokens[i];
      if (braces.length && /^[A-Za-z_]/.test(value)) scopes.set(lineNo + ':' + column, scopeKey(''));
      const next = tokens[i + 1]?.value;
      if (value === '{') {
        braces.push(pendingScope ?? { name: '<body ' + (bodyCount += 1) + '>', requirements: [] });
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
      if (isPlainName(tokens, i)) {
        isOverride = false;
        isStatic = false;
        access = null;
        continue;
      }
      if (value === 'override') {
        isOverride = true;
        continue;
      }
      if (MODIFIERS.has(value)) {
        isStatic ||= value === 'static';
        if (['private', 'fileprivate', 'internal', 'package', 'public', 'open'].includes(value)) access = value;
        continue;
      }
      if (value === 'class' && next && (MODIFIERS.has(next) || MEMBER_KEYWORDS.has(next) || next === 'func')) {
        isStatic = true;
        continue;
      }
      if (value === 'extension' && next) {
        const { name, requirements, open } = extensionHeader(tokens, i + 1);
        // A private extension defaults its members to file scope, unless explicitly overridden.
        pendingScope = { name, requirements, defaultFileScope: access === 'private' || access === 'fileprivate' };
        isOverride = false;
        isStatic = false;
        access = null;
        i = open - 1;
        continue;
      }
      if (TYPE_KEYWORDS.has(value) && next && /^[A-Za-z_]\w*$/.test(next)) {
        if (!isOverride) {
          const kind = isStatic ? 'static ' : '';
          const key = kind + scopeKey(next) + (value === 'func' ? signatureAt(tokens, i + 2) : '');
          const requirements = braces.flatMap((scope) => scope.requirements);
          const privateScope = access === 'private' && braces.length ? scopeKey('') : braces.at(-1)?.privateScope;
          const fileScoped =
            access === 'private' ||
            access === 'fileprivate' ||
            (!access && braces.at(-1)?.defaultFileScope) ||
            braces.at(-1)?.fileScoped;
          if (SCOPE_KEYWORDS.has(value)) pendingScope = { name: next, requirements: [], fileScoped, privateScope };
          if (guarded) guardedDeclarations.push({ key, name: next, requirements });
          else {
            // Neither private nor fileprivate declarations can satisfy a use in a different file.
            const localFile = fileScoped ? file : undefined;
            fallbacksByKey.set(key, [
              ...(fallbacksByKey.get(key) ?? []),
              { conditions, requirements, localFile, privateScope },
            ]);
          }
        }
        if (braces.length === 0 && (value === 'protocol' || value === 'class')) {
          const bases = inheritance.get(next) ?? new Map();
          for (const base of inheritedTypes(tokens, i + 2)) {
            bases.set(base, [...(bases.get(base) ?? []), conditions]);
          }
          inheritance.set(next, bases);
        }
        i += 1;
      }
      isOverride = false;
      isStatic = false;
      access = null;
    }
  }
  const basesOf = basesInOlderBuilds(inheritance);
  const helpers = new Map();
  for (const { key, name, requirements } of guardedDeclarations) {
    const fallbacks = (fallbacksByKey.get(key) ?? []).filter((fallback) =>
      fallback.requirements.every((wanted) => meetsRequirement(wanted, requirements, basesOf)),
    );
    helpers.set(name, [...(helpers.get(name) ?? []), fallbacks]);
  }
  return helpers;
}

/** True when a use under the given conditions can compile without the SDK and find no fallback. */
function isUnsafeUse(declarations, conditions, file, scope = '') {
  return declarations.some((fallbacks) =>
    lacksFallback(
      conditions,
      fallbacks
        .filter(({ localFile }) => localFile === undefined || localFile === file)
        .filter(({ privateScope }) => !privateScope || scope.startsWith(privateScope))
        .map((fallback) => fallback.conditions),
    ),
  );
}

/** Sorted names of the SDK guarded funcs and types that an unconditional use cannot rely on. */
export function collectGuardedDeclarations(files) {
  return [...collectHelpers(files)]
    .filter(([, declarations]) => files.some(({ file }) => isUnsafeUse(declarations, [], file)))
    .map(([name]) => name)
    .sort();
}

/**
 * Returns a list of problems for one Swift source. Each tracked reference must sit in a branch
 * whose own condition (or an enclosing branch condition) implies the UIKit SDK guard.
 * #else branches, negated guards and || conditions do not count. A use of a helper (see
 * collectHelpers) is also accepted when a fallback covers it.
 */
export function analyzeSource(source, file = '<source>', helpers = new Map(), scopes = new Map()) {
  const matchers = [
    ...IOS_271_SYMBOLS.map((name) => [name, symbolMatcher(name)]),
    // A declaration of a tracked helper name is not a reference to it (e.g. an unrelated type's
    // own unguarded method with the same name), so only uses are matched.
    ...[...helpers.keys()]
      .sort()
      .map((name) => [
        name,
        new RegExp('(?<!\\b(?:func|class|struct|enum|protocol|typealias|actor)\\s+)\\b' + name + '\\b', 'g'),
        helpers.get(name),
      ]),
    ...IOS_271_MEMBERS.map((name) => ['.' + name, new RegExp('\\.\\s*' + name + '\\b', 'g')]),
  ];
  const problems = [];
  // Swift allows line breaks around the dot of a qualified name (traitCollection.\n verticalBarEdge),
  // so each line is matched together with the identifier and dot that end the code before it.
  // A match counts on the line where it ends.
  let carry = '';
  const directiveProblems = walkLines(source, file, (text, lineNo, guarded, conditions) => {
    const carried = carry.length;
    const joined = carry + text;
    carry = /(?:\b\w+\s*)?\.?\s*$/.exec(joined)[0].trimEnd() + ' ';
    if (guarded) return;
    for (const [name, re, declarations] of matchers) {
      const unsafe = [...joined.matchAll(re)].some((match) => {
        if (match.index + match[0].length <= carried) return false;
        const scope = scopes.get(lineNo + ':' + (match.index - carried));
        return !declarations || isUnsafeUse(declarations, conditions, file, scope);
      });
      if (!unsafe) continue;
      problems.push(file + ':' + lineNo + ': iOS 27.1-only symbol ' + name + ' is not inside #if ' + SDK_GUARD);
    }
  });
  return [...problems, ...directiveProblems];
}

/** Analyzes several sources together, tracking helpers declared inside SDK guards in any of them. */
export function analyzeSources(files) {
  const scopes = new Map();
  const helpers = collectHelpers(files, scopes);
  return files.flatMap(({ source, file }) => analyzeSource(source, file, helpers, scopes.get(file)));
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
