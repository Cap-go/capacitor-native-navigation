import { describe, expect, it } from 'bun:test';

import { analyzeSource, stripComments } from './check-ios-sdk-guards.mjs';

describe('check-ios-sdk-guards', () => {
  it('rejects a compiler-only use after a closed nested SDK guard', () => {
    const source = [
      '#if compiler(>=6.4)',
      '#if canImport(UIKit, _version: 9127.0.85)',
      'let a = 1',
      '#endif',
      'let h = UIHingeInteraction.self',
      '#endif',
    ].join('\n');
    const problems = analyzeSource(source);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(':5: iOS 27.1-only symbol UIHingeInteraction');
  });

  it('rejects a symbol behind compiler(>=6.4) only', () => {
    const source = ['#if compiler(>=6.4)', 'let b = UIVerticalBarBehavior.automatic', '#endif'].join('\n');
    expect(analyzeSource(source)).toHaveLength(1);
  });

  it('accepts a symbol inside the SDK guard, nested or not', () => {
    const source = [
      '#if canImport(UIKit, _version: 9127.0.85)',
      'let h = UIHingeInteraction.self',
      '#if DEBUG',
      'let b = view.axisBehavior',
      '#endif',
      '#endif',
      '#if compiler(>=6.4)',
      '#if canImport(UIKit, _version: 9127.0.85)',
      'let r = duoReservedRegions',
      '#endif',
      '#endif',
    ].join('\n');
    expect(analyzeSource(source)).toEqual([]);
  });

  it('accepts iOS 27.0 prominentTabIdentifier behind compiler(>=6.4)', () => {
    const source = ['#if compiler(>=6.4)', 'tabBarController.prominentTabIdentifier = id', '#endif'].join('\n');
    expect(analyzeSource(source)).toEqual([]);
  });

  it('does not treat #else or negated guards as guarded', () => {
    const elseBranch = [
      '#if canImport(UIKit, _version: 9127.0.85)',
      'let ok = 1',
      '#else',
      'let h = UIHingeInteraction.self',
      '#endif',
    ].join('\n');
    const negated = ['#if !canImport(UIKit, _version: 9127.0.85)', 'let h = UIHingeInteraction.self', '#endif'].join(
      '\n',
    );
    expect(analyzeSource(elseBranch)).toHaveLength(1);
    expect(analyzeSource(negated)).toHaveLength(1);
  });

  it('accepts the SDK guard in an #elseif branch and ignores comments', () => {
    const source = [
      '// UIHingeInteraction is iOS 27.1 only',
      '#if os(macOS)',
      'let m = 0',
      '#elseif canImport(UIKit, _version: 9127.0.85)',
      'let h = UIHingeInteraction.self',
      '#endif',
    ].join('\n');
    expect(analyzeSource(source)).toEqual([]);
  });

  it('reports unbalanced directives', () => {
    expect(analyzeSource('#if DEBUG\nlet a = 1')).toHaveLength(1);
    expect(analyzeSource('let a = 1\n#endif')).toHaveLength(1);
  });

  it('rejects SDK guards that do not imply SDK availability', () => {
    for (const condition of [
      'canImport(UIKit, _version: 9127.0.85) || DEBUG',
      '!(canImport(UIKit, _version: 9127.0.85))',
      '!canImport(UIKit, _version: 9127.0.85)',
      '(canImport(UIKit, _version: 9127.0.85) || os(macOS)) && DEBUG',
    ]) {
      const source = ['#if ' + condition, 'let h = UIHingeInteraction.self', '#endif'].join('\n');
      expect(analyzeSource(source)).toHaveLength(1);
      const elseif = ['#if os(macOS)', '#elseif ' + condition, 'let h = UIHingeInteraction.self', '#endif'].join('\n');
      expect(analyzeSource(elseif)).toHaveLength(1);
    }
  });

  it('accepts conditions that imply the SDK guard', () => {
    for (const condition of [
      '(canImport(UIKit, _version: 9127.0.85))',
      'compiler(>=6.4) && canImport(UIKit, _version: 9127.0.85)',
      'canImport(UIKit,_version:9127.0.85) && (DEBUG || os(iOS))',
      '(canImport(UIKit, _version: 9127.0.85) && DEBUG) || (canImport(UIKit, _version: 9127.0.85) && os(iOS))',
    ]) {
      const source = ['#if ' + condition, 'let h = UIHingeInteraction.self', '#endif'].join('\n');
      expect(analyzeSource(source)).toEqual([]);
    }
  });

  it('does not treat comment markers inside strings as comments', () => {
    const source = [
      'let opening = "/*"',
      '#if compiler(>=6.4)',
      'let h = UIHingeInteraction.self',
      '#endif',
      'let closing = "*/"',
      'let raw = #"// not a comment "# + """',
      '/* still a string',
      '"""',
    ].join('\n');
    const problems = analyzeSource(source);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(':3: iOS 27.1-only symbol UIHingeInteraction');
  });

  it('handles nested block comments', () => {
    const source = '/* outer /* inner */ UIHingeInteraction */\nlet a = 1';
    expect(analyzeSource(source)).toEqual([]);
    expect(stripComments(source).split('\n')).toHaveLength(2);
  });
});
