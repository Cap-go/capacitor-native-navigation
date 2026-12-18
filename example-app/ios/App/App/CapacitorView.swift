import SwiftUI
import Capacitor
#if canImport(NativeNavigationPlugin)
import NativeNavigationPlugin
#elseif canImport(CapgoCapacitorNativeNavigation)
import CapgoCapacitorNativeNavigation
#endif

final class BridgeViewController: CAPBridgeViewController {
    #if compiler(>=6.4)
    @available(iOS 27.1, *)
    override var childForPreferredVerticalBarBehavior: UIViewController? {
        NativeNavigationPlugin.verticalBarBehaviorChild(in: self)
    }
    #endif
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        BridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}