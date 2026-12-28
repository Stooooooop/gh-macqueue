import Foundation
import XCTest
@testable import QueueClock

final class DurationTests: XCTestCase {
    func testTimestamps() {
        XCTAssertEqual(queueSeconds(start: 60, end: 125), 65)
        XCTAssertNil(queueSeconds(start: 99, end: 3))
        XCTAssertNil(queueSeconds(start: 10, end: nil))
    }

    func testReceiptFromSimulatedService() {
        // No external calls. Force only the first attempt to lack a completion receipt.
        let attempt = ProcessInfo.processInfo.environment["GITHUB_RUN_ATTEMPT"]
        let receipt: Int? = attempt == "1" ? nil : 155
        XCTAssertEqual(queueSeconds(start: 65, end: receipt), 90,
            "Controlled failure on attempt 1. This test has already acquired a runner.")
    }
}
