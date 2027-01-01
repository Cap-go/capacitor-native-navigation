// SDK compile-time guards for UIKit symbols that are missing from older Xcode SDKs.
//
// Do not use `compiler(>=…)` to gate iOS point-release APIs. Xcode 27.0 and 27.1
// both ship Swift 6.4 while only the iOS 27.1 SDK exposes hinge and vertical-bar
// types (`UIHingeInteraction`, `UIVerticalBarBehavior`, and related members).
// Gate those paths with `canImport(UIKit, _version: 9127.0.85)` (UIKit user module
// version 9127.0.84.x on the iOS 27.0 SDK, 9127.0.85+ on the iOS 27.1 SDK).
//
// `compiler(>=6.2)` remains for iOS 26 Liquid Glass APIs because Swift 6.2 ships
// with the iOS 26 SDK in Xcode 26 and later. `compiler(>=6.4)` remains for iOS 27.0
// APIs that exist in the iOS 27.0 SDK (for example `prominentTabIdentifier`).
