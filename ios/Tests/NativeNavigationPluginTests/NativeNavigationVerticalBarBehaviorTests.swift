import Capacitor
import UIKit
import WebKit
import XCTest
@testable import NativeNavigationPlugin

final class NativeNavigationVerticalBarBehaviorTests: XCTestCase {
    #if compiler(>=6.4)
    func testVerticalBarBehaviorChildReturnsTabControllerWhenPresent() throws {
        guard #available(iOS 27.1, *) else {
            throw XCTSkip("Requires iOS 27.1 runtime")
        }
        let host = UIViewController()
        _ = host.view

        let tabController = NativeNavigationTabController()
        host.addChild(tabController)
        tabController.didMove(toParent: host)

        let child = NativeNavigationPlugin.verticalBarBehaviorChild(in: host)
        XCTAssertTrue(child === tabController)
    }

    func testVerticalBarBehaviorChildReturnsNilWhenAbsent() throws {
        guard #available(iOS 27.1, *) else {
            throw XCTSkip("Requires iOS 27.1 runtime")
        }
        let host = UIViewController()
        _ = host.view

        XCTAssertNil(NativeNavigationPlugin.verticalBarBehaviorChild(in: host))
    }

    func testVerticalBarBehaviorChildIgnoresNonTabChildren() throws {
        guard #available(iOS 27.1, *) else {
            throw XCTSkip("Requires iOS 27.1 runtime")
        }
        let host = UIViewController()
        _ = host.view

        let other = UIViewController()
        host.addChild(other)
        other.didMove(toParent: host)

        XCTAssertNil(NativeNavigationPlugin.verticalBarBehaviorChild(in: host))
    }
    #endif

    @MainActor
    func testLoadDoesNotSubclassBridgeViewController() {
        let host = UIViewController()
        _ = host.view
        let classBefore = NSStringFromClass(type(of: host))

        let webView = WKWebView()
        let testBridge = ScrollLayoutTestBridge(viewController: host, webView: webView)
        let plugin = NativeNavigationPlugin()
        plugin.bridge = testBridge
        plugin.load()
        plugin.load()

        let classAfter = NSStringFromClass(type(of: host))
        XCTAssertEqual(classBefore, classAfter)
        XCTAssertFalse(classAfter.hasSuffix("_CapNativeVerticalBar"))
    }
}