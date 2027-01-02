import Foundation
import UniformTypeIdentifiers

/**
 The picked files on their way out of the library, for the life of the app.

 A message is sent the moment its photos are picked, and the member may leave
 the chat before a file kept in iCloud or a long video has come. So the work
 belongs to no view: the picker's view starts it here and is free to go, and
 the file is told of through the module, to whoever listens.

 A file is known by where it lands, which is new for every pick. Taking a
 number off in the library stops nothing; only `drop` does.
 */
final class LibraryLoads: @unchecked Sendable {
  static let shared = LibraryLoads()

  static let readyEvent = "onFileReady"
  static let failEvent = "onFileFail"

  private let lock = NSLock()
  /// The files still wanted, by their destination as text.
  private var wanted: Set<String> = []
  private var progresses: [String: Progress] = [:]
  private var sink: ((String, [String: Any]) -> Void)?

  /// The module that sends events to JavaScript. Replaced when the app reloads.
  func tell(_ sink: ((String, [String: Any]) -> Void)?) {
    lock.lock()
    self.sink = sink
    lock.unlock()
  }

  func start(_ pick: LibraryPick, from provider: NSItemProvider) {
    let key = pick.destination.absoluteString
    lock.lock()
    wanted.insert(key)
    lock.unlock()

    let type: UTType = pick.isVideo ? .movie : .image
    // The system deletes what it hands over when this handler returns, so the
    // file is moved to its place inside it.
    let progress = provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { handed, error in
      let failure = LibraryFiles.land(handed, error, at: pick.destination)
      Task {
        var facts: LibraryFacts?
        if failure == nil {
          facts = await LibraryFiles.facts(of: pick)
        }
        LibraryLoads.shared.landed(pick, facts: facts, failure: failure)
      }
    }

    lock.lock()
    if wanted.contains(key) {
      progresses[key] = progress
    }
    lock.unlock()
  }

  /// Stops a file on its way and leaves nothing of it. One that has landed, or
  /// was never picked, is not known here and is left alone.
  func drop(_ uri: String) {
    lock.lock()
    let known = wanted.remove(uri) != nil
    let progress = progresses.removeValue(forKey: uri)
    lock.unlock()
    guard known else {
      return
    }
    progress?.cancel()
    if let file = URL(string: uri), file.isFileURL {
      LibraryFiles.discard(file)
    }
  }

  private func landed(_ pick: LibraryPick, facts: LibraryFacts?, failure: LibraryFailure?) {
    let key = pick.destination.absoluteString
    lock.lock()
    let known = wanted.remove(key) != nil
    progresses[key] = nil
    let sink = self.sink
    lock.unlock()

    guard known else {
      // Dropped while it was on its way.
      LibraryFiles.discard(pick.destination)
      return
    }
    if let facts {
      sink?(LibraryLoads.readyEvent, pick.event.merging(facts.event) { _, fact in fact })
      return
    }
    LibraryFiles.discard(pick.destination)
    let failed = failure ?? LibraryFailure(unreadable: "no size")
    sink?(LibraryLoads.failEvent, [
      "id": pick.id,
      "uri": key,
      "reason": failed.reason,
      "detail": failed.detail
    ])
  }
}
