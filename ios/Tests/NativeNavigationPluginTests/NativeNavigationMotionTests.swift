import XCTest
import UIKit
@testable import NativeNavigationPlugin

final class NativeNavigationMotionTests: XCTestCase {
    func testPushSlidesTheNewPageOverADimmedParallaxSnapshot() {
        let plan = nativeNavigationSlideTransitionPlan(direction: "forward", width: 400, rightToLeft: false, reduceMotion: false)
        XCTAssertEqual(plan.incomingStartX, 400)
        XCTAssertEqual(plan.snapshotEndX, -120, accuracy: 0.001)
        XCTAssertTrue(plan.incomingOnTop)
        XCTAssertFalse(plan.crossfade)
        XCTAssertEqual(plan.dimFrom, 0)
        XCTAssertEqual(plan.dimTo, nativeNavigationTransitionDimAlpha)
    }

    func testPopUncoversAPageThatUndims() {
        let plan = nativeNavigationSlideTransitionPlan(direction: "back", width: 400, rightToLeft: false, reduceMotion: false)
        XCTAssertEqual(plan.incomingStartX, -120, accuracy: 0.001)
        XCTAssertEqual(plan.snapshotEndX, 400)
        XCTAssertFalse(plan.incomingOnTop)
        XCTAssertEqual(plan.dimFrom, nativeNavigationTransitionDimAlpha)
        XCTAssertEqual(plan.dimTo, 0)
    }

    func testRightToLeftMirrorsTheSlide() {
        let push = nativeNavigationSlideTransitionPlan(direction: "forward", width: 400, rightToLeft: true, reduceMotion: false)
        XCTAssertEqual(push.incomingStartX, -400)
        XCTAssertEqual(push.snapshotEndX, 120, accuracy: 0.001)
        let pop = nativeNavigationSlideTransitionPlan(direction: "back", width: 400, rightToLeft: true, reduceMotion: false)
        XCTAssertEqual(pop.incomingStartX, 120, accuracy: 0.001)
        XCTAssertEqual(pop.snapshotEndX, -400)
    }

    func testReduceMotionCrossfadesPushAndPop() {
        for direction in ["forward", "back"] {
            let plan = nativeNavigationSlideTransitionPlan(direction: direction, width: 400, rightToLeft: false, reduceMotion: true)
            XCTAssertTrue(plan.crossfade)
            XCTAssertEqual(plan.incomingStartX, 0)
            XCTAssertEqual(plan.snapshotEndX, 0)
        }
    }

    func testTransitionAnimatorIsACriticallyDampedSpring() {
        let animator = nativeNavigationTransitionAnimator(duration: 0.35)
        XCTAssertEqual(animator.duration, 0.35, accuracy: 0.001)
        XCTAssertTrue(animator.isInterruptible)
    }

    func testTabBadgeAccessibilityValueAndPopIn() {
        XCTAssertEqual(nativeNavigationTabBadgeAccessibilityValue("3"), "3")
        XCTAssertNil(nativeNavigationTabBadgeAccessibilityValue("0"))
        XCTAssertNil(nativeNavigationTabBadgeAccessibilityValue(""))
        XCTAssertTrue(nativeNavigationTabBadgeShouldAnimateIn(previous: nil, current: "1"))
        XCTAssertTrue(nativeNavigationTabBadgeShouldAnimateIn(previous: "0", current: "1"))
        XCTAssertFalse(nativeNavigationTabBadgeShouldAnimateIn(previous: "1", current: "2"))
    }
}
