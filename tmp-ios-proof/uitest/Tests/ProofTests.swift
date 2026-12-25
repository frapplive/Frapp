import XCTest

final class ProofTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "live.frapp.proof")
  let dir = ProcessInfo.processInfo.environment["PROOF_DIR"] ?? "/tmp/proof"
  func note(_ text: String) {
    NSLog("PROOF %@", text)
    let url = URL(fileURLWithPath: dir + "/results.txt")
    let old = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
    try? (old + text + "\n").write(to: url, atomically: true, encoding: .utf8)
  }

  func shot(_ name: String) {
    let png = XCUIScreen.main.screenshot().pngRepresentation
    try? png.write(to: URL(fileURLWithPath: dir + "/" + name + ".png"))
  }

  func type(_ words: String) {
    for ch in words {
      let name = ch == " " ? "space" : String(ch)
      let lower = app.keys[name]
      (lower.exists ? lower : app.keys[name.uppercased()]).tap()
    }
  }

  func open(_ mode: String) -> XCUIElement {
    app.terminate()
    app.launch()
    app.buttons["mode-" + mode].tap()
    let field = app.textViews["field"]
    XCTAssert(field.waitForExistence(timeout: 20))
    field.tap()
    if !app.keys["space"].waitForExistence(timeout: 10) {
      let go = app.buttons["Continue"]
      if go.exists { go.tap() }
      note("no space key: " + app.debugDescription)
      shot("no-keyboard")
    }
    return field
  }

  /// `next` is typed straight after Send, as fast as the test can.
  func run(_ mode: String, _ words: String, next: String? = nil) {
    let field = open(mode)
    type(words)
    if !mode.hasPrefix("auto-") { app.buttons["send"].tap() }
    if let next { type(next) }
    let report = app.staticTexts["report"]
    let done = NSPredicate(format: "label BEGINSWITH 'sent='")
    _ = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: done, object: report)], timeout: 20)
    shot("\(mode)-\(words.split(separator: " ").last!)\(next == nil ? "" : "-next")")
    note("=== \(mode) | typed \"\(words)\"\(next.map { " then \"\($0)\"" } ?? "") | box now \"\(field.value ?? "nil")\"\n\(report.label)\n")
  }

  func test1Fix() {
    for words in ["go to mcdonalds", "i will recieve", "see you tomorow", "thnaks", "see you there"] { run("hook", words) }
    run("hook", "go to mcdonalds", next: "ok")
  }
  func test2Why() {
    for mode in ["plain", "wait0", "wait50", "auto-wait", "auto-select", "auto-nudge", "auto-plain"] {
      run(mode, "go to mcdonalds")
    }
    run("wait0", "i will recieve")
    run("auto-nudge", "i will recieve")
  }
}
