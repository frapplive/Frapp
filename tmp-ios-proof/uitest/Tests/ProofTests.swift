import XCTest

final class ProofTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "live.frapp.proof")
  let dir = ProcessInfo.processInfo.environment["PROOF_DIR"] ?? "/tmp/proof"
  static let modes = ["plain", "guard", "select", "nudge", "blur", "handoff", "native", "reload"]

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

  func run(_ mode: String, _ words: String) {
    let field = open(mode)
    type(words)
    shot("\(mode)-\(words.split(separator: " ").last!)-1-typed")
    app.buttons["send"].tap()
    usleep(700_000)
    shot("\(mode)-\(words.split(separator: " ").last!)-2-after")
    let report = app.staticTexts["report"]
    let done = NSPredicate(format: "label BEGINSWITH 'sent='")
    _ = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: done, object: report)], timeout: 15)
    shot("\(mode)-\(words.split(separator: " ").last!)-3-settled")
    note("=== \(mode) | typed \"\(words)\" | box now \"\(field.value ?? "nil")\"\n\(report.label)\n")
  }

  /** The keyboard corrects at all: the word followed by a space. */
  func test0Space() {
    let field = open("plain")
    type("go to mcdonalds i will recieve ")
    note("=== space | box now \"\(field.value ?? "nil")\"\n")
    shot("space")
  }

  func test1Mcdonalds() { for mode in Self.modes { run(mode, "go to mcdonalds") } }
  func test2Recieve() { for mode in Self.modes { run(mode, "i will recieve") } }
}
