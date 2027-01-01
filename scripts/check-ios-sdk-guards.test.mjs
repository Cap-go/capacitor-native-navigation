import { describe, expect, it } from 'bun:test';

import fs from 'node:fs';
import path from 'node:path';

import { analyzeSource, analyzeSources, codeOnly, collectGuardedDeclarations } from './check-ios-sdk-guards.mjs';

const SDK_IF = '#if canImport(UIKit, _version: 9127.0.85)';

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

  it('only credits file-scoped fallbacks in the file containing the call', () => {
    const caller = { file: 'A.swift', source: 'struct A {}\nfunc use() { A().sdkHelper() }' };
    for (const fallback of [
      'extension A { fileprivate func sdkHelper() {} }',
      'extension A { private func sdkHelper() {} }',
      'fileprivate extension A { func sdkHelper() {} }',
      'private extension A { func sdkHelper() {} }',
      'fileprivate\nextension A { static func other() {}\nfunc sdkHelper() {} }',
    ]) {
      const source = [SDK_IF, 'extension A { func sdkHelper() {} }', '#else', fallback, '#endif'].join('\n');
      const problems = analyzeSources([caller, { file: 'B.swift', source }]);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('A.swift:2: iOS 27.1-only symbol sdkHelper');
    }
    for (const fallback of [
      'extension A { fileprivate func sdkHelper() {} }',
      'fileprivate extension A { func sdkHelper() {} }',
    ]) {
      const source = [caller.source, SDK_IF, 'extension A { func sdkHelper() {} }', '#else', fallback, '#endif'].join(
        '\n',
      );
      expect(analyzeSources([{ file: 'A.swift', source }])).toEqual([]);
    }
    const source = [
      SDK_IF,
      'extension A { func sdkHelper() {} }',
      '#else',
      'extension A { fileprivate func other() {}\nfunc sdkHelper() {} }',
      '#endif',
    ].join('\n');
    expect(analyzeSources([caller, { file: 'B.swift', source }])).toEqual([]);
  });

  it('limits private member fallbacks to the declaring type and its same-file extensions', () => {
    const source = [
      'struct Rail {}',
      'extension Rail {',
      SDK_IF,
      'func sample() {}',
      '#else',
      'private func sample() {}',
      '#endif',
      'func use() { sample() }',
      '}',
      'extension Rail { func again() { sample() } }',
    ].join('\n');
    const check = (caller) => analyzeSources([{ file: 'Rail.swift', source: source + '\n' + caller }]);
    expect(check('')).toEqual([]);
    expect(check('func outside() { Rail().sample() }')).toHaveLength(1);
    expect(check('struct Other { func use() { Rail().sample() } }')).toHaveLength(1);
    expect(check('extension Rail { func ok() { sample() } }; func bad() { Rail().sample() }')).toHaveLength(1);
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

  it('matches a dotted type name on identifier boundaries only', () => {
    expect(analyzeSource('let a = UIBarButtonItem.AxisBehaviorExtra.none')).toEqual([]);
    expect(analyzeSource('let b = MyUIBarButtonItem.AxisBehavior.none')).toEqual([]);
    expect(analyzeSource('let c: UIBarButtonItem.AxisBehavior = value')).toHaveLength(1);
  });

  it('rejects the Swift name of the preferred vertical bar child property', () => {
    const source = 'let child = controller.childForPreferredVerticalBarBehavior';
    const problems = analyzeSource(source);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('iOS 27.1-only symbol childForPreferredVerticalBarBehavior');
  });

  /** Declares guardedDecl under the SDK guard with fallbackDecl under #else, both in class A. */
  const withElse = (guardedDecl, fallbackDecl) => [
    {
      file: 'A.swift',
      source: ['class A {', SDK_IF, guardedDecl, '#else', fallbackDecl, '#endif', '}'].join('\n'),
    },
  ];

  it('ignores internal parameter names when matching a fallback', () => {
    for (const [guardedDecl, fallbackDecl] of [
      ['func sdkHelper(_ value: Int) {}', 'func sdkHelper(_ other: Int) {}'],
      ['func sdkHelper(at index: Int, _ a: [String: Int]) {}', 'func sdkHelper(at i: Int, _ b: [String: Int]) {}'],
      ['func sdkHelper(value: Int) {}', 'func sdkHelper(value number: Int) {}'],
      ['func sdkHelper(_ f: (Int, Int) -> Void, _ n: Int) {}', 'func sdkHelper(_ g: (Int, Int) -> Void, _ m: Int) {}'],
      ['func sdkHelper(_ value: Int = 1) {}', 'func sdkHelper(_ other: Int = 2) {}'],
    ]) {
      const files = [
        ...withElse(guardedDecl, fallbackDecl),
        { file: 'B.swift', source: 'func use(a: A) { a.sdkHelper(1) }' },
      ];
      expect(analyzeSources(files)).toEqual([]);
    }
  });

  it('keeps overloads with different labels or types separate', () => {
    for (const [guardedDecl, fallbackDecl] of [
      ['func sdkHelper(value: Int) {}', 'func sdkHelper(other: Int) {}'],
      ['func sdkHelper(value: Int) {}', 'func sdkHelper(_ value: Int) {}'],
      ['func sdkHelper(_ value: Int) {}', 'func sdkHelper(_ value: String) {}'],
      ['func sdkHelper(_ a: Int, _ b: Int) {}', 'func sdkHelper(_ a: Int) {}'],
      ['func sdkHelper<T: P>(_ value: T) {}', 'func sdkHelper<T: Q>(_ value: T) {}'],
      ['func sdkHelper(_ value: Int = 1) {}', 'func sdkHelper(_ value: Int) {}'],
    ]) {
      expect(collectGuardedDeclarations(withElse(guardedDecl, fallbackDecl))).toEqual(['sdkHelper']);
    }
  });

  it('includes trailing where constraints in the signature of a helper', () => {
    const helper = (tail) => 'func sdkHelper<T, U>(_ value: T) ' + tail;
    for (const [guardedTail, fallbackTail] of [
      ['where T: P {}', 'where T: Q {}'],
      ['where T: P {}', '{}'],
      ['where T: class, U: P {}', 'where T: class, U: Q {}'],
      [
        'async throws(Failure) -> [T: U]? where T.Item == U {}',
        'async throws(Failure) -> [T: U]? where T.Item == T {}',
      ],
      ['-> Box<(T) -> U> where T: P & Q {}', '-> Box<(T) -> U> where T: P & R {}'],
    ]) {
      const files = [
        ...withElse(helper(guardedTail), helper(fallbackTail)),
        { file: 'B.swift', source: 'func use(a: A) { a.sdkHelper(1) }' },
      ];
      const problems = analyzeSources(files);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('B.swift:1: iOS 27.1-only symbol sdkHelper');
      expect(collectGuardedDeclarations(withElse(helper(guardedTail), helper(guardedTail)))).toEqual([]);
    }
    const reordered = withElse(helper('where T: P, U: Q {}'), helper('where U: Q,\n T: P {}'));
    expect(collectGuardedDeclarations(reordered)).toEqual([]);
  });

  describe('enclosing extension constraints', () => {
    /** Declares sdkHelper in one extension under the SDK guard and in another under #else, then uses it. */
    const check = (guardedHeader, fallbackHeader) => {
      const declare = (header) => header + ' {\n  func sdkHelper() {}\n}';
      const source = [SDK_IF, declare(guardedHeader), '#else', declare(fallbackHeader), '#endif'].join('\n');
      return analyzeSources([
        { file: 'A.swift', source },
        { file: 'B.swift', source: 'func use() { A().sdkHelper() }' },
      ]);
    };

    it('rejects a fallback whose extension needs more than the guarded one', () => {
      for (const [guardedHeader, fallbackHeader] of [
        ['extension A where T: P', 'extension A where T: Q'],
        ['extension A', 'extension A where T: Q'],
        ['extension A where T: P', 'extension A where T: P, U: Q'],
        ['extension A: R where T: P', 'extension A: R where T: Q'],
        ['extension A<Int>', 'extension A<String>'],
        ['extension A.B', 'extension A.B where T: Q'],
      ]) {
        const problems = check(guardedHeader, fallbackHeader);
        expect(problems).toHaveLength(1);
        expect(problems[0]).toContain('B.swift:1: iOS 27.1-only symbol sdkHelper');
      }
    });

    /** Like check, for a guarded extension that needs Derived and a fallback that needs Base. */
    const checkInherited = (declarations) =>
      analyzeSources([
        { file: 'P.swift', source: declarations.join('\n') },
        {
          file: 'A.swift',
          source: [
            SDK_IF,
            'extension A where T: Derived { func sdkHelper() {} }',
            '#else',
            'extension A where T: Base { func sdkHelper() {} }',
            '#endif',
          ].join('\n'),
        },
        { file: 'B.swift', source: 'func use() { A().sdkHelper() }' },
      ]);

    it('accepts a fallback that needs only a base of the guarded constraint', () => {
      for (const declarations of [
        ['protocol Base {}', 'protocol Derived: Base {}'],
        ['protocol Base {}', 'protocol Middle: Other & Base {}', 'public protocol Derived: Other, Middle {}'],
        ['class Base {}', 'final class Derived<T>: Base {}'],
        ['protocol Base {}', '#if DEBUG', 'protocol Derived: Base {}', '#else', 'protocol Derived: Base {}', '#endif'],
      ]) {
        expect(checkInherited(declarations)).toEqual([]);
      }
    });

    it('rejects a fallback that needs more than the guarded constraint inherits', () => {
      for (const declarations of [
        ['protocol Base {}', 'protocol Derived {}'],
        ['protocol Derived {}', 'protocol Base: Derived {}'],
        ['protocol Base {}', 'protocol Derived: Other where Item: Base {}'],
        ['protocol Base {}', 'protocol Derived: Box<Base> {}'],
        ['protocol Loop: Derived {}', 'protocol Derived: Loop {}'],
        // The inheritance has to hold in every older SDK build.
        ['protocol Base {}', '#if DEBUG', 'protocol Derived: Base {}', '#else', 'protocol Derived {}', '#endif'],
      ]) {
        expect(checkInherited(declarations)).toHaveLength(1);
      }
    });

    it('accepts a fallback whose extension needs the same or less', () => {
      for (const [guardedHeader, fallbackHeader] of [
        ['extension A where T: P', 'extension A where T: P'],
        ['extension A where T: P, U: Q', 'extension A\n  where U: Q,\n  T: P'],
        ['extension A where T: P', 'extension A'],
        ['extension A where T: P', 'class A<T>'],
        ['extension A where T: P & Q', 'extension A where T: Q'],
        ['extension A: R where T: P', 'extension A where T: P'],
        ['extension A<Int>', 'extension A<Int>'],
        ['extension [Int]', 'extension [Int]'],
      ]) {
        expect(check(guardedHeader, fallbackHeader)).toEqual([]);
      }
    });
  });

  it('includes effects and the result type in the signature of a helper', () => {
    for (const [guardedDecl, fallbackDecl] of [
      ['func sdkHelper() -> Int { 1 }', 'func sdkHelper() async -> Int { 1 }'],
      ['func sdkHelper() {}', 'func sdkHelper() throws {}'],
      ['func sdkHelper() throws(A) {}', 'func sdkHelper() throws(B) {}'],
      ['func sdkHelper() -> Int { 1 }', 'func sdkHelper() -> String { "" }'],
      ['func sdkHelper() -> Int { 1 }', 'func sdkHelper() {}'],
    ]) {
      const files = [
        ...withElse(guardedDecl, fallbackDecl),
        { file: 'B.swift', source: 'func use(a: A) { a.sdkHelper() }' },
      ];
      const problems = analyzeSources(files);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('B.swift:1: iOS 27.1-only symbol sdkHelper');
      expect(collectGuardedDeclarations(withElse(guardedDecl, guardedDecl))).toEqual([]);
    }
    expect(collectGuardedDeclarations(withElse('func sdkHelper() -> Void {}', 'func sdkHelper() {}'))).toEqual([]);
    expect(collectGuardedDeclarations(withElse('func sdkHelper() -> () {}', 'func sdkHelper() {}'))).toEqual([]);
  });

  it('distinguishes static and instance helpers when matching a fallback', () => {
    for (const [guardedDecl, fallbackDecl] of [
      ['static func sdkHelper() {}', 'func sdkHelper() {}'],
      ['func sdkHelper() {}', 'static func sdkHelper() {}'],
      ['class func sdkHelper() {}', 'func sdkHelper() {}'],
      ['func sdkHelper() {}', 'public static\nfunc sdkHelper() {}'],
      // The modifiers of one declaration do not carry over to the next.
      ['static func sdkHelper() {}', 'static var a = 1\nfunc sdkHelper() {}'],
      ['static func sdkHelper() {}', 'static func other() {}\nfunc sdkHelper() {}'],
      ['static func sdkHelper() {}', 'let kind = Kind.static\nfunc sdkHelper() {}'],
    ]) {
      expect(collectGuardedDeclarations(withElse(guardedDecl, fallbackDecl))).toEqual(['sdkHelper']);
    }
    for (const [guardedDecl, fallbackDecl] of [
      ['static func sdkHelper() {}', 'public static func sdkHelper() {}'],
      ['class func sdkHelper() {}', 'static func sdkHelper() {}'],
      ['static func sdkHelper() {}', '@available(iOS 16, *) static func sdkHelper() {}'],
    ]) {
      expect(collectGuardedDeclarations(withElse(guardedDecl, fallbackDecl))).toEqual([]);
    }
  });

  it('does not read a keyword used as a name or label as a declaration', () => {
    for (const line of [
      'let kind = Kind.extension',
      'g(extension: 1)',
      'g(1, extension: 1)',
      'func g(extension value: Int)',
      'case `extension`',
      'let kind = Kind.override',
      'let kind = Kind.class',
    ]) {
      const files = [
        { file: 'A.swift', source: [SDK_IF, line, 'func sdkHelper() {}', '#endif', 'struct S {}'].join('\n') },
        { file: 'B.swift', source: 'func use() { sdkHelper() }' },
      ];
      expect(collectGuardedDeclarations(files)).toContain('sdkHelper');
      expect(analyzeSources(files)).toHaveLength(1);
    }
    // A postfix range ends its line with a dot, but the next declaration is not a member of it.
    const afterRange = [SDK_IF, 'let range = 0...', 'func sdkHelper() {}', '#endif'].join('\n');
    expect(collectGuardedDeclarations([{ file: 'A.swift', source: afterRange }])).toEqual(['sdkHelper']);
  });

  it('ends the signature of a bodyless requirement before the next declaration', () => {
    const requirements = (tail, following) => 'func sdkHelper<T>(_ value: T) ' + tail + '\n' + following;
    for (const tail of [
      '',
      '-> Int',
      'async throws -> T.Item?',
      'where T: P',
      'where T: class',
      '-> T where T: P & Q',
    ]) {
      const files = withElse(
        requirements(tail, 'func other<U>(_ value: U) where U: P'),
        requirements(tail, '@discardableResult\nfunc other<U>(_ value: U) -> Int where U: Q'),
      );
      expect(collectGuardedDeclarations(files)).toEqual(['other']);
    }
    const differing = withElse(
      requirements('where T: class', 'func other()'),
      requirements('where T: P', 'func other()'),
    );
    expect(collectGuardedDeclarations(differing)).toEqual(['sdkHelper']);
  });

  it('does not treat a local func as a fallback for a guarded member', () => {
    const files = [
      {
        file: 'A.swift',
        source: [
          'class A {',
          SDK_IF,
          '  func sdkHelper() {}',
          '#endif',
          '  func run() {',
          '    func sdkHelper() {}',
          '  }',
          '}',
        ].join('\n'),
      },
      { file: 'B.swift', source: ['#if compiler(>=6.4)', 'A().sdkHelper()', '#endif'].join('\n') },
    ];
    const problems = analyzeSources(files);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('B.swift:2: iOS 27.1-only symbol sdkHelper');
  });

  it('tracks a guarded local func and accepts its #else fallback in the same body', () => {
    const local = (fallback) => [
      {
        file: 'A.swift',
        source: ['func run() {', SDK_IF, 'func sdkLocal() {}', ...fallback, '#endif', 'sdkLocal()', '}'].join('\n'),
      },
    ];
    expect(analyzeSources(local([]))).toHaveLength(1);
    expect(analyzeSources(local(['#else', 'func sdkLocal() {}']))).toEqual([]);
  });

  describe('fallback branch conditions', () => {
    const declare = (...rest) => [SDK_IF, 'func sdkHelper() {}', ...rest];
    const check = (declaration, use) =>
      analyzeSources([
        { file: 'A.swift', source: declaration.join('\n') },
        { file: 'B.swift', source: use.join('\n') },
      ]);
    const use = ['sdkHelper()'];

    it('rejects an unconditional use of a helper whose fallback is DEBUG-only', () => {
      for (const declaration of [
        declare('#elseif DEBUG', 'func sdkHelper() {}', '#endif'),
        declare('#else', '#if DEBUG', 'func sdkHelper() {}', '#endif', '#endif'),
        declare('#endif', '#if DEBUG', 'func sdkHelper() {}', '#endif'),
      ]) {
        const problems = check(declaration, use);
        expect(problems).toHaveLength(1);
        expect(problems[0]).toContain('B.swift:1: iOS 27.1-only symbol sdkHelper');
      }
    });

    it('accepts fallbacks that together cover every older SDK build', () => {
      for (const declaration of [
        declare('#else', 'func sdkHelper() {}', '#endif'),
        declare('#elseif DEBUG', 'func sdkHelper() {}', '#else', 'func sdkHelper() {}', '#endif'),
        declare('#endif', '#if !canImport(UIKit, _version: 9127.0.85)', 'func sdkHelper() {}', '#endif'),
        ['#if os(iOS)', ...declare('#else', 'func sdkHelper() {}', '#endif'), '#endif'],
        declare(
          '#elseif compiler(>=6.2)',
          'func sdkHelper() {}',
          '#elseif compiler(<6.2)',
          'func sdkHelper() {}',
          '#endif',
        ),
      ]) {
        expect(check(declaration, use)).toEqual([]);
      }
    });

    it('accepts a conditional fallback only where the use has a matching condition', () => {
      const debugOnly = declare('#elseif DEBUG', 'func sdkHelper() {}', '#endif');
      expect(check(debugOnly, ['#if DEBUG', ...use, '#endif'])).toEqual([]);
      expect(check(debugOnly, ['#if DEBUG', '#else', ...use, '#endif'])).toHaveLength(1);
      const newCompiler = declare('#elseif compiler(>=6.2)', 'func sdkHelper() {}', '#endif');
      expect(check(newCompiler, ['#if compiler(>=6.4)', ...use, '#endif'])).toEqual([]);
      expect(check(newCompiler, ['#if compiler(>=6.0)', ...use, '#endif'])).toHaveLength(1);
    });
  });

  it('rejects the bridge view controller override behind compiler(>=6.4)', () => {
    const dir = path.join(import.meta.dir, '../ios/Sources/NativeNavigationPlugin');
    const read = (file) => ({ file, source: fs.readFileSync(path.join(dir, file), 'utf8') });
    const plugin = read('NativeNavigationPlugin.swift');
    const bridge = read('NativeNavigationBridgeViewController.swift');
    expect(analyzeSources([plugin, bridge])).toEqual([]);
    const regressed = { ...bridge, source: bridge.source.replace(SDK_IF, '#if compiler(>=6.4)') };
    expect(regressed.source).not.toBe(bridge.source);
    const problems = analyzeSources([plugin, regressed]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('iOS 27.1-only symbol childForPreferredVerticalBarBehavior');
  });

  it('treats a backtick-quoted identifier like the plain one', () => {
    for (const use of [
      'let value = traitCollection.`verticalBarEdge`',
      'let value = view.`reservedRegions`',
      'let value = traitCollection.\n  `verticalBarEdge`',
      'let value = view.\n  `reservedRegions`',
      'let value: UIBarButtonItem.`AxisBehavior`',
    ]) {
      expect(analyzeSource(['#if compiler(>=6.4)', use, '#endif'].join('\n'))).toHaveLength(1);
      expect(analyzeSource([SDK_IF, use, '#endif'].join('\n'))).toEqual([]);
    }
    expect(analyzeSource('let `verticalBarEdge` = 1')).toEqual([]);
    const files = [{ file: 'A.swift', source: [SDK_IF, 'func `sdkHelper`() {}', '#endif', 'sdkHelper()'].join('\n') }];
    expect(analyzeSources(files)).toHaveLength(1);
  });

  it('matches a qualified type name split across whitespace or lines', () => {
    for (const [use, line] of [
      ['typealias RailAxis = UIBarButtonItem.\n    AxisBehavior', 3],
      ['typealias RailAxis = UIBarButtonItem\n    .AxisBehavior', 3],
      ['typealias RailAxis = UIBarButtonItem\n    .\n    AxisBehavior', 4],
      ['typealias RailAxis = UIBarButtonItem. // axis\n\n    `AxisBehavior`', 4],
      ['typealias RailAxis = UIBarButtonItem . AxisBehavior', 2],
    ]) {
      const problems = analyzeSource(['#if compiler(>=6.4)', use, '#endif'].join('\n'));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(':' + line + ': iOS 27.1-only symbol UIBarButtonItem.AxisBehavior');
      expect(analyzeSource([SDK_IF, use, '#endif'].join('\n'))).toEqual([]);
    }
    for (const other of [
      'let a = UIBarButtonItem.\n  AxisBehaviorExtra.none',
      'let a = MyUIBarButtonItem.\n  AxisBehavior.none',
      'let a = UIBarButtonItem\nlet AxisBehavior = 1',
    ]) {
      expect(analyzeSource(other)).toEqual([]);
    }
  });

  it('does not read a backtick-quoted keyword as a declaration', () => {
    const source = [SDK_IF, 'let kind = Kind.`class`', 'later()', '#endif', 'later()'].join('\n');
    expect(analyzeSources([{ file: 'A.swift', source }])).toEqual([]);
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
      const problems = analyzeSources([{ file: 'plugin', source: regress('installVerticalBarTraitObserver()\n') }]);
      expect(problems.map((p) => p.split(' symbol ')[1].split(' ')[0])).toEqual([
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
