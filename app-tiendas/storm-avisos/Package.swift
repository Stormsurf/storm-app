// swift-tools-version: 5.9
import PackageDescription

// Se instala copiado en node_modules/storm-avisos (ver .npmrc install-links), por eso la ruta a capacitor-ios parte de ahí.
let package = Package(
    name: "StormAvisos",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "StormAvisos", targets: ["StormAvisosPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../ios/App/CapApp-SPM/symlinks/capacitor-ios"),
        .package(url: "https://github.com/OneSignal/OneSignal-XCFramework", from: "5.2.0")
    ],
    targets: [
        .target(
            name: "StormAvisosPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios"),
                .product(name: "OneSignalFramework", package: "OneSignal-XCFramework")
            ],
            path: "ios/Sources/StormAvisosPlugin")
    ]
)
