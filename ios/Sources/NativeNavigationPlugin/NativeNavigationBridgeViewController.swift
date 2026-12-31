import Capacitor
import UIKit

@objc(NativeNavigationBridgeViewController)
public class NativeNavigationBridgeViewController: CAPBridgeViewController {
    #if compiler(>=6.4)
    @available(iOS 27.1, *)
    override public var childForPreferredVerticalBarBehavior: UIViewController? {
        NativeNavigationPlugin.verticalBarBehaviorChild(in: self)
    }
    #endif
}