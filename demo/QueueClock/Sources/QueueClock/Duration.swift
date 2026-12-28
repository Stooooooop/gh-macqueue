public func queueSeconds(start: Int, end: Int?) -> Int? {
    guard let end, start >= 0, end >= start else { return nil }
    return end - start
}
