// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "QueueClock",
    products: [.library(name: "QueueClock", targets: ["QueueClock"])],
    targets: [
        .target(name: "QueueClock"),
        .testTarget(name: "QueueClockTests", dependencies: ["QueueClock"])
    ]
)
