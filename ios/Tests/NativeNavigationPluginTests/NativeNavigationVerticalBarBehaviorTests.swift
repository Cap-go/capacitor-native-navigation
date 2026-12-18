import Capacitor
import UIKit
import WebKit
import XCTest
@testable import NativeNavigationPlugin

final class NativeNavigationVerticalBarBehaviorTests: XCTestCase {
    #if compiler(>=6.4)
    func testVerticalBarBehaviorChildReturnsTabControllerWhenPresent() {
        let host = UIViewController()
        _ = host.view

        let tabController = NativeNavigationTabController()
        host.addChild(tabController)
        tabController.didMove(toParent: host)

        let child = NativeNavigationPlugin.verticalBarBehaviorChild(in: host)
        XCTAssertTrue(child === tabController)
    }

    func testVerticalBarBehaviorChildReturnsNilWhenAbsent() {
        let host = UIViewController()
        _ = host.view

        XCTAssertNil(NativeNavigationPlugin.verticalBarBehaviorChild(in: host))
    }

    func testVerticalBarBehaviorChildIgnoresNonTabChildren() {
        let host = UIViewController()
        _ = host.view

        let other = UIViewController()
        host.addChild(other)
        other.didMove(toParent: host)

        XCTAssertNil(NativeNavigationPlugin.verticalBarBehaviorChild(in: host))
    }
    #endif

    func testInstallDuoObserversDoesNotSubclassBridgeViewController() {
        let host = UIViewController()
        _ = host.view
        let classBefore = NSStringFromClass(type(of: host))

        let webView = WKWebView()
        let testBridge = ScrollLayoutTestBridge(viewController: host, webView: webView)
        let plugin = NativeNavigationPlugin()
        plugin.bridge = testBridge
        plugin.installDuoObservers()
        plugin.installDuoObservers()

        let classAfter = NSStringFromClass(type(of: host))
        XCTAssertEqual(classBefore, classAfter)
        XCTAssertFalse(classAfter.hasSuffix("_CapNativeVerticalBar"))
    }
}