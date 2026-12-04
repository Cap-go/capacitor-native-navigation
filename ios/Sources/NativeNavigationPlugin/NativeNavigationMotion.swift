import UIKit

/// Black dim over the page that sits underneath a push or pop, like `UINavigationController`.
let nativeNavigationTransitionDimAlpha: CGFloat = 0.1
/// How far the page underneath travels, as a fraction of the width (UIKit's parallax).
let nativeNavigationTransitionParallax: CGFloat = 0.3

/// Geometry of a snapshot page transition.
struct NativeNavigationSlideTransitionPlan: Equatable {
    /// Horizontal start offset of the incoming WebView.
    let incomingStartX: CGFloat
    /// Horizontal end offset of the outgoing snapshot.
    let snapshotEndX: CGFloat
    /// Push: the incoming page slides over the snapshot. Pop: the snapshot slides off the incoming page.
    let incomingOnTop: Bool
    /// Stationary directions and Reduce Motion fade the snapshot away instead of sliding.
    let crossfade: Bool
    /// Dim over the page underneath at the start and end of the animation.
    let dimFrom: CGFloat
    let dimTo: CGFloat
}

func nativeNavigationSlideTransitionPlan(
    direction: String,
    width: CGFloat,
    rightToLeft: Bool,
    reduceMotion: Bool
) -> NativeNavigationSlideTransitionPlan {
    if reduceMotion || nativeNavigationUsesStationaryTransitionCrossfade(direction: direction) {
        return NativeNavigationSlideTransitionPlan(
            incomingStartX: 0,
            snapshotEndX: 0,
            incomingOnTop: false,
            crossfade: true,
            dimFrom: 0,
            dimTo: 0
        )
    }
    // Right-to-left layouts push from the leading (left) edge.
    let sign: CGFloat = rightToLeft ? -1 : 1
    if direction == "back" {
        return NativeNavigationSlideTransitionPlan(
            incomingStartX: -sign * width * nativeNavigationTransitionParallax,
            snapshotEndX: sign * width,
            incomingOnTop: false,
            crossfade: false,
            dimFrom: nativeNavigationTransitionDimAlpha,
            dimTo: 0
        )
    }
    return NativeNavigationSlideTransitionPlan(
        incomingStartX: sign * width,
        snapshotEndX: -sign * width * nativeNavigationTransitionParallax,
        incomingOnTop: true,
        crossfade: false,
        dimFrom: 0,
        dimTo: nativeNavigationTransitionDimAlpha
    )
}

/// Critically damped spring, the curve `UINavigationController` uses for push and pop.
/// A property animator can be stopped mid-flight when a new transition begins.
func nativeNavigationTransitionAnimator(duration: TimeInterval) -> UIViewPropertyAnimator {
    UIViewPropertyAnimator(duration: duration, timingParameters: UISpringTimingParameters(dampingRatio: 1))
}

/// Light selection tick for tab changes. The generator is created on first use.
final class NativeNavigationSelectionHaptics {
    var isEnabled = true
    private var generator: UISelectionFeedbackGenerator?

    func prepare() {
        guard isEnabled else {
            return
        }
        feedbackGenerator().prepare()
    }

    func selectionChanged() {
        guard isEnabled else {
            return
        }
        feedbackGenerator().selectionChanged()
    }

    private func feedbackGenerator() -> UISelectionFeedbackGenerator {
        if let generator {
            return generator
        }
        let created = UISelectionFeedbackGenerator()
        generator = created
        return created
    }
}

/// VoiceOver value for a tab badge. Hidden badges ("0" or empty) are not announced.
func nativeNavigationTabBadgeAccessibilityValue(_ badge: String?) -> String? {
    guard let badge, !badge.isEmpty, badge != "0" else {
        return nil
    }
    return badge
}

/// A badge animates in only when it was hidden before and is shown now.
func nativeNavigationTabBadgeShouldAnimateIn(previous: String?, current: String?) -> Bool {
    nativeNavigationTabBadgeAccessibilityValue(previous) == nil && nativeNavigationTabBadgeAccessibilityValue(current) != nil
}
