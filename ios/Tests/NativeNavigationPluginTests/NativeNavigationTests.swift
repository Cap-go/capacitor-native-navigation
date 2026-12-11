import XCTest
import UIKit
@testable import NativeNavigationPlugin

class NativeNavigationTests: XCTestCase {
    func testGetPluginVersion() {
        let implementation = NativeNavigation()
        let result = implementation.getPluginVersion()

        XCTAssertEqual("native", result)
    }

    func testPullToRefreshIsOptIn() {
        let webView = UIView()
        let pullToRefresh = NativeNavigationPullToRefresh {}

        XCTAssertFalse(pullToRefresh.isEnabled)
        XCTAssertTrue(webView.gestureRecognizers?.isEmpty ?? true)

        pullToRefresh.enable(on: webView, scrollView: nil, tintColor: .red)
        XCTAssertTrue(pullToRefresh.isEnabled)
        XCTAssertEqual(webView.gestureRecognizers?.count, 1)
        XCTAssertEqual((webView.subviews.last as? UIActivityIndicatorView)?.color, .red)

        pullToRefresh.disable()
        XCTAssertFalse(pullToRefresh.isEnabled)
        XCTAssertTrue(webView.gestureRecognizers?.isEmpty ?? true)
        XCTAssertTrue(webView.subviews.isEmpty)
    }

    func testPullStateArmsAtThreshold() {
        XCTAssertEqual(nativeNavigationPullState(distance: -20), NativeNavigationPullState(offset: 0, progress: 0, armed: false))
        XCTAssertEqual(nativeNavigationPullState(distance: 45, threshold: 90), NativeNavigationPullState(offset: 22.5, progress: 0.5, armed: false))
        XCTAssertEqual(nativeNavigationPullState(distance: 90, threshold: 90), NativeNavigationPullState(offset: 45, progress: 1, armed: true))
        XCTAssertEqual(nativeNavigationPullState(distance: 190, threshold: 90).offset, 60, accuracy: 0.001)
    }

    func testTabContentControllerHostsWebView() {
        let webView = UIView()
        let originalContainer = UIView()
        let controller = NativeNavigationTabContentController()
        _ = controller.view

        originalContainer.addSubview(webView)

        XCTAssertTrue(controller.host(webView: webView))
        XCTAssertEqual(webView.superview, controller.view)
        XCTAssertEqual(webView.frame, controller.view.bounds)
    }

    func testTabContentControllerKeepsSnapshotPlaceholderWhenWebViewMoves() {
        let webView = UIView()
        let firstController = NativeNavigationTabContentController()
        let secondController = NativeNavigationTabContentController()
        _ = firstController.view
        _ = secondController.view

        firstController.view.frame = CGRect(x: 0, y: 0, width: 320, height: 480)
        secondController.view.frame = CGRect(x: 0, y: 0, width: 320, height: 480)
        webView.backgroundColor = .systemBackground

        XCTAssertTrue(firstController.host(webView: webView))
        XCTAssertEqual(firstController.view.subviews.count, 1)

        firstController.clearHostedWebView(ifMatching: webView, preservingSnapshot: true)
        XCTAssertEqual(firstController.view.subviews.count, 2)

        XCTAssertTrue(secondController.host(webView: webView))
        XCTAssertEqual(webView.superview, secondController.view)
        XCTAssertEqual(firstController.view.subviews.count, 1)
        XCTAssertFalse(firstController.view.subviews.contains(webView))

        XCTAssertTrue(firstController.host(webView: webView))
        XCTAssertEqual(webView.superview, firstController.view)
        XCTAssertEqual(firstController.view.subviews.count, 1)
        XCTAssertTrue(firstController.view.subviews.first === webView)
    }

    func testLiftWebViewOverlaySubviewsMovesSplashOverlayAboveContainerContent() {
        let webView = UIView(frame: CGRect(x: 0, y: 0, width: 320, height: 480))
        let container = UIView(frame: webView.frame)
        let tabControllerView = UIView(frame: webView.frame)
        let scrollView = UIScrollView(frame: webView.bounds)
        let splashOverlay = UIView(frame: webView.bounds)
        var liftedOverlays: [NativeNavigationWeakView] = []

        container.addSubview(webView)
        container.addSubview(tabControllerView)
        webView.addSubview(scrollView)
        webView.addSubview(splashOverlay)

        nativeNavigationLiftWebViewOverlaySubviews(
            from: webView,
            to: container,
            tracking: &liftedOverlays,
            excluding: [tabControllerView]
        )

        XCTAssertEqual(scrollView.superview, webView)
        XCTAssertEqual(splashOverlay.superview, container)
        XCTAssertTrue(container.subviews.last === splashOverlay)
        XCTAssertEqual(liftedOverlays.count, 1)
        XCTAssertTrue(liftedOverlays.first?.value === splashOverlay)
    }

    func testShouldNotLiftWebViewOverlayWhenSubviewContainsScrollView() {
        let clippingContainer = UIView(frame: CGRect(x: 0, y: 0, width: 320, height: 480))
        let scrollView = UIScrollView(frame: clippingContainer.bounds)
        clippingContainer.addSubview(scrollView)

        XCTAssertFalse(nativeNavigationShouldLiftWebViewOverlay(clippingContainer))
    }

    func testLiftWebViewOverlaySubviewsSkipsClippingContainerWithScrollView() {
        let webView = UIView(frame: CGRect(x: 0, y: 0, width: 320, height: 480))
        let container = UIView(frame: webView.frame)
        let clippingContainer = UIView(frame: webView.bounds)
        let scrollView = UIScrollView(frame: webView.bounds)
        let splashOverlay = UIView(frame: webView.bounds)
        var liftedOverlays: [NativeNavigationWeakView] = []

        container.addSubview(webView)
        clippingContainer.addSubview(scrollView)
        webView.addSubview(clippingContainer)
        webView.addSubview(splashOverlay)

        nativeNavigationLiftWebViewOverlaySubviews(
            from: webView,
            to: container,
            tracking: &liftedOverlays
        )

        XCTAssertEqual(clippingContainer.superview, webView)
        XCTAssertEqual(scrollView.superview, clippingContainer)
        XCTAssertEqual(splashOverlay.superview, container)
        XCTAssertEqual(liftedOverlays.count, 1)
        XCTAssertTrue(liftedOverlays.first?.value === splashOverlay)
    }

    func testShouldLiftPlainWebViewOverlayWithoutWebKitDescendants() {
        let overlay = UIView(frame: CGRect(x: 0, y: 0, width: 320, height: 480))
        XCTAssertTrue(nativeNavigationShouldLiftWebViewOverlay(overlay))
    }

    func testTabContentControllerRejectsLayerCycle() {
        let webView = UIView()
        let controller = NativeNavigationTabContentController()
        _ = controller.view

        webView.addSubview(controller.view)

        XCTAssertFalse(controller.host(webView: webView))
        XCTAssertNil(webView.superview)
        XCTAssertEqual(controller.view.superview, webView)
    }

    func testStationaryTransitionsCrossfadeSnapshotsAway() {
        XCTAssertTrue(nativeNavigationUsesStationaryTransitionCrossfade(direction: "tab"))
        XCTAssertTrue(nativeNavigationUsesStationaryTransitionCrossfade(direction: "root"))
        XCTAssertTrue(nativeNavigationUsesStationaryTransitionCrossfade(direction: "none"))
        XCTAssertFalse(nativeNavigationUsesStationaryTransitionCrossfade(direction: "forward"))
        XCTAssertFalse(nativeNavigationUsesStationaryTransitionCrossfade(direction: "back"))
    }

    func testNavbarScrollBehaviorBothHidesAndReveals() {
        XCTAssertEqual(
            nativeNavigationNavbarScrollAction(
                behavior: .both,
                offsetY: 120,
                deltaY: 20,
                threshold: 8,
                isCollapsed: false
            ),
            .hide
        )
        XCTAssertEqual(
            nativeNavigationNavbarScrollAction(
                behavior: .both,
                offsetY: 120,
                deltaY: -20,
                threshold: 8,
                isCollapsed: true
            ),
            .reveal
        )
    }

    func testSetViewFramePreservesCenterUnderScrollCollapseTransform() {
        let frame = CGRect(x: 0, y: 59, width: 390, height: 103)
        let collapsedY: CGFloat = -88

        let fixed = UIView(frame: .zero)
        fixed.transform = CGAffineTransform(translationX: 0, y: collapsedY)
        nativeNavigationSetViewFrame(fixed, frame: frame)
        XCTAssertEqual(fixed.bounds.size, frame.size)
        XCTAssertEqual(fixed.center.x, frame.midX, accuracy: 0.01)
        XCTAssertEqual(fixed.center.y, frame.midY, accuracy: 0.01)

        let buggy = UIView(frame: .zero)
        buggy.transform = CGAffineTransform(translationX: 0, y: collapsedY)
        buggy.frame = frame
        XCTAssertNotEqual(buggy.center.y, frame.midY, accuracy: 0.5)
    }

    func testSetViewFrameUsesFrameAssignmentWhenIdentity() {
        let view = UIView()
        let frame = CGRect(x: 12, y: 34, width: 200, height: 56)
        nativeNavigationSetViewFrame(view, frame: frame)
        XCTAssertEqual(view.frame, frame)
    }

    func testNavbarEdgeBlurHeightTransitionMatchesNavbarAnimation() {
        XCTAssertTrue(nativeNavigationEdgeBlurHeightTransitionScript(top: true).contains("0.22s"))
        XCTAssertTrue(nativeNavigationEdgeBlurHeightTransitionScript(top: false).isEmpty)
    }

    func testNavbarScrollHideOnScrollDownRevealsAtTop() {
        XCTAssertEqual(
            nativeNavigationNavbarScrollAction(
                behavior: .hideOnScrollDown,
                offsetY: 0,
                deltaY: 0,
                threshold: 8,
                isCollapsed: true
            ),
            .reveal
        )
    }

    func testTabbarInsetHeightsHostedSystemBarReportsSystemHeightOnly() {
        let insets = nativeNavigationTabbarInsetHeights(
            isEnabled: true,
            tabbarVisible: true,
            tabbarSoftHidden: false,
            isWebViewHostedInSystemTabController: true,
            usesSystemTabbar: true,
            nativeTabHeight: 83,
            customTabHeight: 74
        )
        XCTAssertEqual(insets.tabbarHeight, 0)
        XCTAssertEqual(insets.systemTabbarHeight, 83)
    }

    func testTabbarInsetHeightsSoftHiddenKeepsSystemHeight() {
        let insets = nativeNavigationTabbarInsetHeights(
            isEnabled: true,
            tabbarVisible: false,
            tabbarSoftHidden: true,
            isWebViewHostedInSystemTabController: true,
            usesSystemTabbar: true,
            nativeTabHeight: 83,
            customTabHeight: 74
        )
        XCTAssertEqual(insets.tabbarHeight, 0)
        XCTAssertEqual(insets.systemTabbarHeight, 83)
    }

    func testTabbarInsetHeightsNonHostedMatchesOverlap() {
        let insets = nativeNavigationTabbarInsetHeights(
            isEnabled: true,
            tabbarVisible: true,
            tabbarSoftHidden: false,
            isWebViewHostedInSystemTabController: false,
            usesSystemTabbar: true,
            nativeTabHeight: 83,
            customTabHeight: 74
        )
        XCTAssertEqual(insets.tabbarHeight, 83)
        XCTAssertEqual(insets.systemTabbarHeight, 83)
    }

    func testTabBarSemanticContentAttributeMapping() {
        XCTAssertEqual(nativeNavigationTabBarSemanticContentAttribute(layoutDirection: nil), .unspecified)
        XCTAssertEqual(nativeNavigationTabBarSemanticContentAttribute(layoutDirection: "ltr"), .forceLeftToRight)
        XCTAssertEqual(nativeNavigationTabBarSemanticContentAttribute(layoutDirection: "rtl"), .forceRightToLeft)
        XCTAssertEqual(nativeNavigationTabBarSemanticContentAttribute(layoutDirection: "auto"), .unspecified)
    }

    func testSystemTabBarLayoutDirectionUpdateDoesNotClobberAppController() {
        let omitted = nativeNavigationSystemTabBarLayoutDirectionUpdate(layoutDirection: nil, didOverrideController: false)
        XCTAssertEqual(omitted.tabBarAttribute, .unspecified)
        XCTAssertNil(omitted.controllerAttribute)
        XCTAssertFalse(omitted.didOverrideController)

        let rtl = nativeNavigationSystemTabBarLayoutDirectionUpdate(layoutDirection: "rtl", didOverrideController: false)
        XCTAssertEqual(rtl.controllerAttribute, .forceRightToLeft)
        XCTAssertTrue(rtl.didOverrideController)

        let cleared = nativeNavigationSystemTabBarLayoutDirectionUpdate(layoutDirection: nil, didOverrideController: true)
        XCTAssertEqual(cleared.controllerAttribute, .unspecified)
        XCTAssertFalse(cleared.didOverrideController)
    }

    func testFloatingTabOriginXLtrAndRtl() {
        XCTAssertEqual(
            nativeNavigationFloatingTabOriginX(
                rectMinX: 0,
                rectWidth: 300,
                position: 0,
                itemWidth: 100,
                pitch: 100,
                inset: 0,
                systemLook: false,
                layoutDirection: "ltr"
            ),
            0,
            accuracy: 0.001
        )
        XCTAssertEqual(
            nativeNavigationFloatingTabOriginX(
                rectMinX: 0,
                rectWidth: 300,
                position: 0,
                itemWidth: 100,
                pitch: 100,
                inset: 0,
                systemLook: false,
                layoutDirection: "rtl"
            ),
            200,
            accuracy: 0.001
        )
        let rtlSystemOrigin = nativeNavigationFloatingTabOriginX(
            rectMinX: 10,
            rectWidth: 280,
            position: 1,
            itemWidth: 92,
            pitch: 80,
            inset: 4,
            systemLook: true,
            layoutDirection: "rtl"
        )
        let rtlSystemExpected: CGFloat = 10 + 280 - 4 - 2 * 80 - (92 - 80)
        XCTAssertEqual(rtlSystemOrigin, rtlSystemExpected, accuracy: 0.001)
    }

    func testAnimatedSystemTabbarVisibilityUsesSoftHide() {
        XCTAssertTrue(
            nativeNavigationPrefersAnimatedSystemTabbarVisibility(
                animated: true,
                usesSystemLiquidGlass: true,
                shape: "floating"
            )
        )
        XCTAssertFalse(
            nativeNavigationPrefersAnimatedSystemTabbarVisibility(
                animated: false,
                usesSystemLiquidGlass: true,
                shape: "floating"
            )
        )
        XCTAssertFalse(
            nativeNavigationPrefersAnimatedSystemTabbarVisibility(
                animated: true,
                usesSystemLiquidGlass: true,
                shape: "curve"
            )
        )
    }

    func testSVGArcDrawsCurveNotLine() {
        // Top half of a circle of radius 8 centred on (12, 21), as in a "person" icon.
        let path = UIBezierPath()
        path.move(to: CGPoint(x: 20, y: 21))
        nativeNavigationAddSVGArc(
            to: path,
            from: CGPoint(x: 20, y: 21),
            to: CGPoint(x: 4, y: 21),
            radii: CGSize(width: 8, height: 8),
            rotation: 0,
            largeArc: false,
            sweep: false
        )

        XCTAssertEqual(path.currentPoint.x, 4, accuracy: 0.001)
        XCTAssertEqual(path.currentPoint.y, 21, accuracy: 0.001)
        XCTAssertEqual(path.bounds.minY, 13, accuracy: 0.05)
        XCTAssertEqual(path.bounds.width, 16, accuracy: 0.05)
    }

    func testVerticalRailDetectsTheShortSide() {
        let horizontal = nativeNavigationVerticalRail(
            tabBarFrame: CGRect(x: 0, y: 700, width: 390, height: 83),
            containerWidth: 390
        )
        XCTAssertFalse(horizontal.isVertical)
        XCTAssertEqual(horizontal.width, 0)

        let trailing = nativeNavigationVerticalRail(
            tabBarFrame: CGRect(x: 720, y: 0, width: 84, height: 390),
            containerWidth: 804
        )
        XCTAssertTrue(trailing.isVertical)
        XCTAssertFalse(trailing.onLeft)
        XCTAssertEqual(trailing.width, 84)

        let leading = nativeNavigationVerticalRail(
            tabBarFrame: CGRect(x: 0, y: 0, width: 84, height: 390),
            containerWidth: 804
        )
        XCTAssertTrue(leading.onLeft)
    }

    func testVerticalBarEdgeFollowsLayoutDirection() {
        XCTAssertEqual(nativeNavigationVerticalBarEdge(railOnLeft: false, layoutRtl: false), "trailing")
        XCTAssertEqual(nativeNavigationVerticalBarEdge(railOnLeft: true, layoutRtl: false), "leading")
        XCTAssertEqual(nativeNavigationVerticalBarEdge(railOnLeft: false, layoutRtl: true), "leading")
        XCTAssertEqual(nativeNavigationVerticalBarEdge(railOnLeft: true, layoutRtl: true), "trailing")
        let idleRail = NativeNavigationVerticalRail(isVertical: false, onLeft: false, width: 0)
        let traitEdge = nativeNavigationResolvedVerticalBarEdge(traitEdge: "leading", rail: idleRail, layoutRtl: false)
        XCTAssertEqual(traitEdge, "leading")
        let unspecified = nativeNavigationResolvedVerticalBarEdge(traitEdge: nil, rail: idleRail, layoutRtl: false)
        XCTAssertNil(unspecified)
    }

    func testDuoEdgeInsetsDoNotDoubleCountAHostedRail() {
        let rail = NativeNavigationVerticalRail(isVertical: true, onLeft: false, width: 84)
        let hosted = nativeNavigationDuoEdgeInsets(
            rootSafe: UIEdgeInsets(top: 0, left: 0, bottom: 21, right: 84),
            contentSafe: UIEdgeInsets(top: 0, left: 0, bottom: 12, right: 0),
            rootWidth: 804,
            contentWidth: 720,
            rail: rail,
            hosted: true,
            horizontalTabbarHeight: 390,
            horizontalSystemTabbarHeight: 390
        )
        XCTAssertEqual(hosted.left, 0)
        XCTAssertEqual(hosted.right, 0)
        XCTAssertEqual(hosted.bottom, 12)
        XCTAssertEqual(hosted.tabbarHeight, 0)
        XCTAssertEqual(hosted.systemTabbarHeight, 84)

        let fullBleed = nativeNavigationDuoEdgeInsets(
            rootSafe: UIEdgeInsets(top: 0, left: 0, bottom: 21, right: 0),
            contentSafe: .zero,
            rootWidth: 804,
            contentWidth: 804,
            rail: rail,
            hosted: true,
            horizontalTabbarHeight: 83,
            horizontalSystemTabbarHeight: 83
        )
        XCTAssertEqual(fullBleed.right, 84)
        XCTAssertEqual(fullBleed.tabbarHeight, 0)

        let horizontal = nativeNavigationDuoEdgeInsets(
            rootSafe: UIEdgeInsets(top: 59, left: 0, bottom: 34, right: 0),
            contentSafe: .zero,
            rootWidth: 390,
            contentWidth: 390,
            rail: NativeNavigationVerticalRail(isVertical: false, onLeft: false, width: 0),
            hosted: true,
            horizontalTabbarHeight: 0,
            horizontalSystemTabbarHeight: 83
        )
        XCTAssertEqual(horizontal.left, 0)
        XCTAssertEqual(horizontal.right, 0)
        XCTAssertEqual(horizontal.bottom, 0)
        XCTAssertEqual(horizontal.systemTabbarHeight, 83)
    }

    func testFocusedSearchKeepsKeystrokesUntilTheSuppliedTextChanges() {
        XCTAssertFalse(
            nativeNavigationShouldApplyNavbarSearchText(
                focused: true,
                fieldText: "he",
                suppliedText: "h",
                previousSuppliedText: "h"
            )
        )
        XCTAssertTrue(
            nativeNavigationShouldApplyNavbarSearchText(
                focused: true,
                fieldText: "hello",
                suppliedText: "",
                previousSuppliedText: "hello"
            )
        )
        XCTAssertFalse(
            nativeNavigationShouldApplyNavbarSearchText(
                focused: true,
                fieldText: "h",
                suppliedText: "h",
                previousSuppliedText: nil
            )
        )
        XCTAssertTrue(
            nativeNavigationShouldApplyNavbarSearchText(
                focused: false,
                fieldText: "he",
                suppliedText: "h",
                previousSuppliedText: "h"
            )
        )
    }

    func testNavbarSearchRowHeightCollapsesWithTheLargeTitle() {
        XCTAssertEqual(
            nativeNavigationNavbarSearchRowHeight(visible: false, hidesWhenCollapsed: true, largeCollapsed: false),
            0
        )
        XCTAssertEqual(
            nativeNavigationNavbarSearchRowHeight(visible: true, hidesWhenCollapsed: true, largeCollapsed: false),
            52
        )
        XCTAssertEqual(
            nativeNavigationNavbarSearchRowHeight(visible: true, hidesWhenCollapsed: true, largeCollapsed: true),
            0
        )
        XCTAssertEqual(
            nativeNavigationNavbarSearchRowHeight(visible: true, hidesWhenCollapsed: false, largeCollapsed: true),
            52
        )
    }

    func testRailNavbarBottomClearsAHorizontalTopBar() {
        // Duo cover screen: the system bar stays horizontal at the top.
        XCTAssertEqual(
            nativeNavigationRailNavbarBottom(barFrame: CGRect(x: 0, y: 24, width: 466, height: 58), containerHeight: 678),
            82
        )
        // The title moved into the rail: the bar is taller than wide.
        XCTAssertEqual(
            nativeNavigationRailNavbarBottom(barFrame: CGRect(x: 0, y: 0, width: 80, height: 669), containerHeight: 669),
            0
        )
        XCTAssertEqual(nativeNavigationRailNavbarBottom(barFrame: nil, containerHeight: 669), 0)
        XCTAssertEqual(nativeNavigationRailNavbarBottom(barFrame: .zero, containerHeight: 669), 0)
        // A bar in the lower half is not a top bar.
        XCTAssertEqual(
            nativeNavigationRailNavbarBottom(barFrame: CGRect(x: 0, y: 500, width: 466, height: 58), containerHeight: 678),
            0
        )
    }

    func testResolvedTabbarPlacementKeepsCurveOnTheBottom() {
        XCTAssertEqual(nativeNavigationResolvedTabbarPlacement(raw: "sidebar", shapeIsCurve: true), "bottom")
        XCTAssertEqual(nativeNavigationResolvedTabbarPlacement(raw: "SIDEBAR", shapeIsCurve: false), "sidebar")
        XCTAssertEqual(nativeNavigationResolvedTabbarPlacement(raw: "bottom", shapeIsCurve: false), "bottom")
        XCTAssertEqual(nativeNavigationResolvedTabbarPlacement(raw: "nope", shapeIsCurve: false), "auto")
        XCTAssertEqual(nativeNavigationResolvedTabbarPlacement(raw: nil, shapeIsCurve: false), "auto")
    }

    func testResolvedTabbarAlignment() {
        XCTAssertEqual(nativeNavigationResolvedTabbarAlignment(raw: "START"), "start")
        XCTAssertEqual(nativeNavigationResolvedTabbarAlignment(raw: "end"), "end")
        XCTAssertEqual(nativeNavigationResolvedTabbarAlignment(raw: "middle"), "center")
        XCTAssertEqual(nativeNavigationResolvedTabbarAlignment(raw: nil), "center")
    }

    func testFloatingBarOriginXFollowsAlignmentAndDirection() {
        XCTAssertEqual(
            nativeNavigationFloatingBarOriginX(containerWidth: 400, barWidth: 200, margin: 24, alignment: "center", layoutRtl: false),
            100,
            accuracy: 0.001
        )
        XCTAssertEqual(
            nativeNavigationFloatingBarOriginX(containerWidth: 400, barWidth: 200, margin: 24, alignment: "start", layoutRtl: false),
            24,
            accuracy: 0.001
        )
        XCTAssertEqual(
            nativeNavigationFloatingBarOriginX(containerWidth: 400, barWidth: 200, margin: 24, alignment: "end", layoutRtl: false),
            176,
            accuracy: 0.001
        )
        XCTAssertEqual(
            nativeNavigationFloatingBarOriginX(containerWidth: 400, barWidth: 200, margin: 24, alignment: "start", layoutRtl: true),
            176,
            accuracy: 0.001
        )
        XCTAssertEqual(
            nativeNavigationFloatingBarOriginX(containerWidth: 400, barWidth: 200, margin: 24, alignment: "end", layoutRtl: true),
            24,
            accuracy: 0.001
        )
    }

    func testSidebarOriginXSitsOnTheTrailingEdge() {
        XCTAssertEqual(
            nativeNavigationSidebarOriginX(containerWidth: 400, railWidth: 84, margin: 12, layoutRtl: false),
            304,
            accuracy: 0.001
        )
        XCTAssertEqual(
            nativeNavigationSidebarOriginX(containerWidth: 400, railWidth: 84, margin: 12, layoutRtl: true),
            12,
            accuracy: 0.001
        )
    }

    func testBackButtonJoinsTheRailOnlyAsAnIcon() {
        XCTAssertFalse(nativeNavigationBackButtonIsIcon(display: nil, title: nil, role: nil))
        XCTAssertFalse(nativeNavigationBackButtonIsIcon(display: nil, title: "Back", role: "back"))
        XCTAssertTrue(nativeNavigationBackButtonIsIcon(display: nil, title: "", role: "back"))
        XCTAssertTrue(nativeNavigationBackButtonIsIcon(display: "icon", title: "Back", role: "back"))
        XCTAssertFalse(nativeNavigationBackButtonIsIcon(display: "title", title: "", role: "close"))
        XCTAssertTrue(nativeNavigationBackButtonIsIcon(display: nil, title: "Close", role: "close"))
        XCTAssertEqual(nativeNavigationBackButtonAccessibilityLabel(title: nil, role: "close"), "Close")
        XCTAssertEqual(nativeNavigationBackButtonAccessibilityLabel(title: "", role: "back"), "Back")
        XCTAssertEqual(nativeNavigationBackButtonAccessibilityLabel(title: "Notes", role: "close"), "Notes")
    }

    func testDockPartitionKeepsSharedItemsAndCollapsesGroups() {
        let left = [
            NativeNavigationDockButton(id: "back", dock: "shared", group: nil),
            NativeNavigationDockButton(id: "reply", dock: "shared", group: "message"),
            NativeNavigationDockButton(id: "forward", dock: "shared", group: "message")
        ]
        let right = [
            NativeNavigationDockButton(id: "done", dock: "prominent", group: nil),
            NativeNavigationDockButton(id: "search", dock: "detached", group: "message"),
            NativeNavigationDockButton(id: "solo", dock: "shared", group: "alone")
        ]
        let partition = nativeNavigationPartitionDock(left: left, right: right)

        XCTAssertEqual(partition.plainLeft, ["back", "reply", "forward"])
        XCTAssertEqual(partition.plainRight, ["done", "search", "solo"])
        XCTAssertEqual(partition.pinned, ["done"])
        XCTAssertTrue(partition.usesLeadingGroups)
        XCTAssertFalse(partition.usesTrailingGroups)
        XCTAssertEqual(partition.leadingGroups.map(\.ids), [["back"], ["reply", "forward"]])
        XCTAssertEqual(partition.leadingGroups.map(\.expandable), [false, true])
        XCTAssertEqual(partition.trailingGroups.map(\.ids), [["search"], ["solo"]])
        XCTAssertEqual(nativeNavigationDockGroup("  "), nil)
        XCTAssertEqual(nativeNavigationBarButtonDock("nope"), "shared")
        XCTAssertEqual(nativeNavigationBarButtonAxis("vertical"), "vertical")
        XCTAssertEqual(nativeNavigationVerticalBarCompression(nil), "automatic")
        XCTAssertEqual(nativeNavigationVerticalBarCompression("preferItems"), "preferItems")
        XCTAssertEqual(nativeNavigationVerticalBarCompression("preferTabs"), "preferTabs")
        XCTAssertFalse(nativeNavigationSearchPlacementIsButton(nil))
        XCTAssertFalse(nativeNavigationSearchPlacementIsButton("stacked"))
        XCTAssertTrue(nativeNavigationSearchPlacementIsButton("button"))
    }

    func testVisibleTabEntriesRespectsHiddenTabs() {
        let tabs: [[String: Any]] = [
            ["id": "home", "title": "Home"],
            ["id": "hidden", "title": "Hidden", "hidden": true],
            ["id": "search", "title": "Search", "role": "search"]
        ]
        let entries = nativeNavigationVisibleTabEntries(tabs: tabs, selectedId: nil)
        XCTAssertEqual(entries.map(\.id), ["home", "search"])
        XCTAssertEqual(entries.last?.role, "search")

        let withSelectedHidden = nativeNavigationVisibleTabEntries(tabs: tabs, selectedId: "hidden")
        XCTAssertEqual(withSelectedHidden.map(\.id), ["home", "hidden", "search"])
    }

    func testUsesUITabSearchAPIRequiresTrailingSearchRole() {
        let normal = [
            NativeNavigationVisibleTabEntry(sourceIndex: 0, id: "a", role: nil, enabled: true),
            NativeNavigationVisibleTabEntry(sourceIndex: 1, id: "b", role: nil, enabled: true)
        ]
        XCTAssertFalse(nativeNavigationUsesUITabSearchAPI(visibleTabs: normal))

        let trailingSearch = normal + [NativeNavigationVisibleTabEntry(sourceIndex: 2, id: "s", role: "search", enabled: true)]
        XCTAssertTrue(nativeNavigationUsesUITabSearchAPI(visibleTabs: trailingSearch))

        let trailingProminent = normal + [NativeNavigationVisibleTabEntry(sourceIndex: 2, id: "p", role: "prominent", enabled: true)]
        XCTAssertTrue(nativeNavigationUsesUITabSearchAPI(visibleTabs: trailingProminent))

        let searchNotLast = [
            NativeNavigationVisibleTabEntry(sourceIndex: 0, id: "s", role: "search", enabled: true),
            NativeNavigationVisibleTabEntry(sourceIndex: 1, id: "b", role: nil, enabled: true)
        ]
        XCTAssertFalse(nativeNavigationUsesUITabSearchAPI(visibleTabs: searchNotLast))
    }

    func testNormalizedVisibleTabEntriesKeepsOnlyLastTrailingRole() {
        let tabs: [[String: Any]] = [
            ["id": "home"],
            ["id": "searchA", "role": "search"],
            ["id": "library"],
            ["id": "searchB", "role": "search"]
        ]
        let normalized = nativeNavigationNormalizedVisibleTabEntries(tabs: tabs, selectedId: nil)
        XCTAssertEqual(normalized.map(\.id), ["home", "library", "searchB"])
        XCTAssertTrue(normalized.last?.role == "search")
    }

    func testVisibleTabEntriesReadsEnabledFlag() {
        let tabs: [[String: Any]] = [
            ["id": "home", "enabled": false],
            ["id": "search", "role": "search", "enabled": true]
        ]
        let entries = nativeNavigationVisibleTabEntries(tabs: tabs, selectedId: nil)
        XCTAssertEqual(entries.map(\.enabled), [false, true])
    }

    func testTabImageForSelectionSwapsIcon() {
        let base = UIImage(systemName: "house")
        let selected = UIImage(systemName: "house.fill")
        XCTAssertEqual(nativeNavigationTabImageForSelection(isSelected: false, base: base, selected: selected), base)
        XCTAssertEqual(nativeNavigationTabImageForSelection(isSelected: true, base: base, selected: selected), selected)
        XCTAssertEqual(nativeNavigationTabImageForSelection(isSelected: true, base: base, selected: nil), base)
    }

    func testIndexForTabIdentifierAndSourceIndexMapping() {
        let ids = ["home", "library", "search"]
        XCTAssertEqual(nativeNavigationIndexForTabIdentifier(ids, identifier: "library"), 1)
        XCTAssertNil(nativeNavigationIndexForTabIdentifier(ids, identifier: "missing"))
        XCTAssertEqual(
            nativeNavigationSourceIndexForVisibleTab(visibleIndex: 2, visibleSourceIndices: [0, 3, 5]),
            5
        )
        XCTAssertEqual(nativeNavigationIndexForTabIdentifier(["dup", "dup"], identifier: "dup"), 0)
    }

    func testVisibleIndexForTabUsesObjectIdentity() {
        if #available(iOS 18.0, *) {
            let first = UITab(title: "A", image: nil, identifier: "dup") { _ in UIViewController() }
            let second = UITab(title: "B", image: nil, identifier: "dup") { _ in UIViewController() }
            let tabs = [first, second]
            XCTAssertEqual(nativeNavigationVisibleIndexForTab(first, in: tabs), 0)
            XCTAssertEqual(nativeNavigationVisibleIndexForTab(second, in: tabs), 1)
        }
    }
}
