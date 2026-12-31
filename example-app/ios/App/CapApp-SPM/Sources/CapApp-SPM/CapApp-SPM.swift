import Capacitor
import NativeNavigationPlugin

public let isCapacitorApp = true

public enum CapAppBridge {
    public static func makeViewController() -> CAPBridgeViewController {
        NativeNavigationBridgeViewController()
    }
}