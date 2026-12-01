// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "CapgoCapacitorNativeNavigation",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "CapgoCapacitorNativeNavigation",
            targets: ["NativeNavigationPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0")
    ],
    targets: [
        .target(
            name: "NativeNavigationPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor")
            ],
            path: "ios/Sources/NativeNavigationPlugin"),
        .testTarget(
            name: "NativeNavigationPluginTests",
            dependencies: ["NativeNavigationPlugin"],
            path: "ios/Tests/NativeNavigationPluginTests")
    ]
)
