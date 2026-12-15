import { describe, expect, it } from 'bun:test';

import fs from 'node:fs';
import path from 'node:path';

import { analyzeSource, analyzeSources, codeOnly, collectGuardedDeclarations } from './check-ios-sdk-guards.mjs';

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
    expect(codeOnly(source).split('\n')).toHaveLength(2);
  });

  it('ignores tracked names inside string literals', () => {
    const source = [
      'let message = "UIHingeInteraction unavailable"',
      'let key = insets["verticalBarEdge"] as? String',
      'let raw = #"UIVerticalBarBehavior \(x)"#',
    ].join('\n');
    expect(analyzeSource(source)).toEqual([]);
  });

  it('still checks code inside string interpolation', () => {
    const plain = 'let s = "type: \\(UIHingeInteraction.self) done"';
    const raw = 'let s = #"type: \\#(String(describing: UIHingeInteraction.self))"#';
    expect(analyzeSource(plain)).toHaveLength(1);
    expect(analyzeSource(raw)).toHaveLength(1);
  });

  it('does not read directives from multi-line string text', () => {
    const source = [
      '#if canImport(UIKit, _version: 9127.0.85)',
      'let doc = """',
      '#endif',
      '#if compiler(>=6.4)',
      '"""',
      'let h = UIHingeInteraction.self',
      '#endif',
    ].join('\n');
    expect(analyzeSource(source)).toEqual([]);
  });

  it('matches .verticalBarEdge as a member reference only', () => {
    const guardedByCompiler = [
      '#if compiler(>=6.4)',
      'switch traitCollection.verticalBarEdge {',
      'default: break',
      '}',
      '#endif',
    ].join('\n');
    expect(analyzeSource(guardedByCompiler)).toHaveLength(1);
    expect(analyzeSource('let lastReportedVerticalBarEdge: String? = nil')).toEqual([]);
  });

  it('tracks helpers declared inside SDK guards', () => {
    const files = [
      {
        file: 'A.swift',
        source: [
          '#if canImport(UIKit, _version: 9127.0.85)',
          'private func installHingeObserver() {}',
          'override func viewDidLoad() {}',
          '#endif',
          '#if canImport(UIKit, _version: 9127.0.85)',
          'func fallbackHelper() {}',
          '#else',
          'func fallbackHelper() {}',
          '#endif',
        ].join('\n'),
      },
      {
        file: 'B.swift',
        source: [
          '#if compiler(>=6.4)',
          'installHingeObserver()',
          '#endif',
          'fallbackHelper()',
          'super.viewDidLoad()',
        ].join('\n'),
      },
    ];
    expect(collectGuardedDeclarations(files)).toEqual(['installHingeObserver']);
    const problems = analyzeSources(files);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('B.swift:2: iOS 27.1-only symbol installHingeObserver');
  });

  it('does not let an unguarded method on another type hide an SDK-only helper', () => {
    const files = [
      {
        file: 'A.swift',
        source: [
          'class A {',
          '#if canImport(UIKit, _version: 9127.0.85)',
          '  func sdkHelper() {}',
          '#endif',
          '  func sameScopeHelper() {}',
          '}',
          'extension A {',
          '#if canImport(UIKit, _version: 9127.0.85)',
          '  func sameScopeHelper() {}',
          '#endif',
          '}',
          'struct B {',
          '  func sdkHelper() {}',
          '}',
        ].join('\n'),
      },
      {
        file: 'C.swift',
        source: ['#if compiler(>=6.4)', 'A().sdkHelper()', '#endif', 'A().sameScopeHelper()'].join('\n'),
      },
    ];
    expect(collectGuardedDeclarations(files)).toEqual(['sdkHelper']);
    const problems = analyzeSources(files);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('C.swift:2: iOS 27.1-only symbol sdkHelper');
  });

  it('keeps code after an extended regex literal that contains //', () => {
    const source = [
      '#if compiler(>=6.4)',
      'let pattern = #/https://example.com/#; let h = UIHingeInteraction.self',
      'let deeper = ##/a//b/##; let b = UIVerticalBarBehavior.automatic',
      '#endif',
    ].join('\n');
    expect(codeOnly(source).split('\n')[1]).toContain('UIHingeInteraction');
    expect(codeOnly(source).split('\n')[1]).not.toContain('example');
    const problems = analyzeSource(source);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain(':2: iOS 27.1-only symbol UIHingeInteraction');
    expect(problems[1]).toContain(':3: iOS 27.1-only symbol UIVerticalBarBehavior');
  });

  it('blanks a multiline extended regex literal', () => {
    const source = ['let r = #/', '  UIHingeInteraction // not code', '/#', 'let h = UIHingeInteraction.self'].join(
      '\n',
    );
    const problems = analyzeSource(source);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(':4: iOS 27.1-only symbol UIHingeInteraction');
  });

  it('does not treat a different overload as an SDK fallback', () => {
    const files = [
      {
        file: 'A.swift',
        source: [
          'class A {',
          '#if canImport(UIKit, _version: 9127.0.85)',
          '  func sdkHelper(_ value: Int) {}',
          '  func sameSignature(_ value: Int) {}',
          '#else',
          '  func sameSignature(_ value: Int) {}',
          '#endif',
          '  func sdkHelper(_ value: String) {}',
          '}',
        ].join('\n'),
      },
      {
        file: 'B.swift',
        source: ['#if compiler(>=6.4)', 'A().sdkHelper(1)', '#endif', 'A().sameSignature(1)'].join('\n'),
      },
    ];
    expect(collectGuardedDeclarations(files)).toEqual(['sdkHelper']);
    const problems = analyzeSources(files);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('B.swift:2: iOS 27.1-only symbol sdkHelper');
  });

  it('rejects a member split after a trailing dot outside the SDK guard', () => {
    for (const member of ['verticalBarEdge', 'reservedRegions']) {
      const source = ['#if compiler(>=6.4)', 'let value = traitCollection.', '', '    ' + member, '#endif'].join('\n');
      const problems = analyzeSource(source);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(':4: iOS 27.1-only symbol .' + member);
      const guarded = source.replace('#if compiler(>=6.4)', '#if canImport(UIKit, _version: 9127.0.85)');
      expect(analyzeSource(guarded)).toEqual([]);
    }
    expect(analyzeSource(['let total = 1 +', '  verticalBarEdge'].join('\n'))).toEqual([]);
  });

  describe('NativeNavigationPlugin.swift guard regressions', () => {
    const file = path.join(import.meta.dir, '../ios/Sources/NativeNavigationPlugin/NativeNavigationPlugin.swift');
    const original = fs.readFileSync(file, 'utf8');
    const guard = '#if canImport(UIKit, _version: 9127.0.85)';
    const regress = (marker) => {
      const at = original.indexOf(marker);
      const guardAt = original.lastIndexOf(guard, at);
      expect(at).toBeGreaterThan(-1);
      expect(guardAt).toBeGreaterThan(-1);
      return original.slice(0, guardAt) + '#if compiler(>=6.4)' + original.slice(guardAt + guard.length);
    };

    it('accepts the current source', () => {
      expect(analyzeSources([{ file: 'plugin', source: original }])).toEqual([]);
    });

    it('rejects the observer installation block behind compiler(>=6.4)', () => {
      const problems = analyzeSources([{ file: 'plugin', source: regress('installVerticalBarForwarding()\n') }]);
      expect(problems.map((p) => p.split(' symbol ')[1].split(' ')[0])).toEqual([
        'installVerticalBarForwarding',
        'installVerticalBarTraitObserver',
        'installHingeObserver',
      ]);
    });

    it('rejects the trait vertical bar edge block behind compiler(>=6.4)', () => {
      const problems = analyzeSources([{ file: 'plugin', source: regress('traitCollection.verticalBarEdge') }]);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('.verticalBarEdge');
    });
  });

  it('treats class as a member modifier when it precedes func, var or subscript', () => {
    const files = [
      {
        file: 'A.swift',
        source: [
          '#if canImport(UIKit, _version: 9127.0.85)',
          'class func sdkHelper() {}',
          'class var sdkValue: Int { 1 }',
          'class subscript(index: Int) -> Int { index }',
          'final class SdkType {}',
          '#endif',
        ].join('\n'),
      },
      {
        file: 'B.swift',
        source: ['func unrelated() {}', 'var plain = 1', 'sdkHelper()'].join('\n'),
      },
    ];
    expect(collectGuardedDeclarations(files)).toEqual(['SdkType', 'sdkHelper']);
    const problems = analyzeSources(files);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('B.swift:3: iOS 27.1-only symbol sdkHelper');
  });

  it('applies override on an earlier line to the declaration', () => {
    const files = [
      {
        file: 'A.swift',
        source: [
          '#if canImport(UIKit, _version: 9127.0.85)',
          '@available(iOS 27.1, *)',
          'override',
          'func viewDidLoad() {}',
          'public override',
          '  class func layerClassName() -> String { "" }',
          '#endif',
        ].join('\n'),
      },
      { file: 'B.swift', source: ['override func viewDidLoad() {', 'super.viewDidLoad()', '}'].join('\n') },
    ];
    expect(collectGuardedDeclarations(files)).toEqual([]);
    expect(analyzeSources(files)).toEqual([]);
  });
});
