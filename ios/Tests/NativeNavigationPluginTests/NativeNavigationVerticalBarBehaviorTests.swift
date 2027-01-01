import Capacitor
import UIKit
import WebKit
import XCTest
@testable import NativeNavigationPlugin

private final class EventRecordingPlugin: NativeNavigationPlugin {
    var events: [[String: Any]] = []

    override func notifyListeners(_ eventName: String, data: [String: Any]?) {
        if eventName == "verticalBarChanged", let data {
            events.append(data)
        }
    }
}

final class NativeNavigationVerticalBarBehaviorTests: XCTestCase {
    /// UIKit can keep the rail after `disabled`, for example in an iOS 27.0 SDK build on iOS 27.1.
    @MainActor
    func testVerticalBarChangedReportsTheMeasuredRailWhenDisabled() {
        let originalPreference = NativeNavigationVerticalBarPreference.disabled
        defer { NativeNavigationVerticalBarPreference.disabled = originalPreference }
        let rail = NativeNavigationVerticalRail(isVertical: true, onLeft: true, width: 84)
        let noRail = NativeNavigationVerticalRail(isVertical: false, onLeft: false, width: 0)

        for disabled in [false, true] {
            NativeNavigationVerticalBarPreference.disabled = disabled
            let plugin = EventRecordingPlugin()
            plugin.notifyVerticalBarChange(edge: "leading", rail: rail)
            plugin.notifyVerticalBarChange(edge: "leading", rail: rail)
            plugin.notifyVerticalBarChange(edge: nil, rail: noRail)

            XCTAssertEqual(plugin.events.map { $0["active"] as? Bool }, [true, false])
            XCTAssertEqual(plugin.events.map { $0["edge"] as? String }, ["leading", nil])
        }
    }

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
