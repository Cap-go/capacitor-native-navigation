import XCTest
@testable import NativeNavigationPlugin

/// Regression for Refs #119: iOS 27.1-only UIKit must not be behind `compiler(>=6.4)`.
final class NativeNavigationIOS271CompileGuardTests: XCTestCase {
    func testTabContentControllerViewLoadsWithoutVerticalBarOverride() {
        let controller = NativeNavigationTabContentController()
        XCTAssertNotNil(controller.view)
        XCTAssertEqual(controller.view?.backgroundColor, .systemBackground)
    }

    #if canImport(UIKit, _version: 9127.0.85)
    func testVerticalBarSDKGuardCompilesWithIOS271UIKit() {
        if #available(iOS 27.1, *) {
            let controller = NativeNavigationTabContentController()
            _ = controller.view
            let originalPreference = NativeNavigationVerticalBarPreference.disabled
            defer { NativeNavigationVerticalBarPreference.disabled = originalPreference }

            NativeNavigationVerticalBarPreference.disabled = false
            XCTAssertEqual(controller.preferredVerticalBarBehavior, .automatic)
            NativeNavigationVerticalBarPreference.disabled = true
            XCTAssertEqual(controller.preferredVerticalBarBehavior, .disabled)
        }
    }
    #endif
}
