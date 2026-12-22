import Capacitor
import UIKit

@objc(NativeNavigationBridgeViewController)
public class NativeNavigationBridgeViewController: CAPBridgeViewController {
    #if canImport(UIKit, _version: 9127.0.85)
    @available(iOS 27.1, *)
    override public var childForPreferredVerticalBarBehavior: UIViewController? {
        NativeNavigationPlugin.verticalBarBehaviorChild(in: self)
    }
    #endif
}