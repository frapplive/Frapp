import ExpoModulesCore
import Foundation

/// Chat's videos (#9544): reads a picked video, re-encodes it smaller with
/// none of its metadata, draws its first frame and searches its bytes.
///
/// Read by `apps/mobile/modules/chat-video/index.ts`, which names what each
/// function answers and the five codes a failure carries. Every function
/// works on a background task, never on the main or the JavaScript thread.
public final class FrappChatVideoModule: Module {
  private let jobs = ShrinkJobs()

  public func definition() -> ModuleDefinition {
    Name("FrappChatVideo")

    Events("onShrinkProgress")

    AsyncFunction("readVideo") { (uri: String, promise: Promise) in
      settle(promise) {
        try await VideoFile.read(try videoFileURL(uri)).body
      }
    }

    AsyncFunction("shrinkVideo") {
      (id: String, from: String, to: String, videoBits: Int, soundBits: Int, promise: Promise) in
      let jobs = self.jobs
      let job = ShrinkJob()
      guard jobs.add(job, as: id) else {
        promise.reject("E_FAILED", "That video is already being made smaller")
        return
      }
      settle(promise) { [weak self] in
        defer { jobs.remove(job, as: id) }
        let facts = try await job.run(
          from: try videoFileURL(from), to: try videoFileURL(to),
          bits: ShrinkBits(video: videoBits, sound: soundBits)
        ) { [weak self] done in
          self?.sendEvent("onShrinkProgress", ["id": id, "done": done])
        }
        return facts.body
      }
    }

    Function("stopShrinking") { (id: String) in
      self.jobs.stop(id)
    }

    AsyncFunction("drawPoster") { (uri: String, to: String, maxEdge: Double, promise: Promise) in
      settle(promise) {
        try await VideoPoster.draw(
          from: try videoFileURL(uri), to: try videoFileURL(to), maxEdge: maxEdge)
      }
    }

    AsyncFunction("findText") { (uri: String, words: [String], promise: Promise) in
      settle(promise) {
        try VideoText.find(in: try videoFileURL(uri), words: words)
      }
    }

    OnDestroy {
      self.jobs.interruptAll()
    }
  }
}

/// Runs the work off the calling queue and settles the promise with what it
/// answers, or with the failure's code.
private func settle(_ promise: Promise, _ work: @escaping @Sendable () async throws -> Any?) {
  Task.detached(priority: .userInitiated) {
    do {
      let value = try await work()
      promise.resolve(value)
    } catch {
      let failure = VideoFailure.from(error, reading: false)
      promise.reject(failure.code, failure.message)
    }
  }
}

/// The jobs running now, by the id JavaScript gave each.
final class ShrinkJobs: @unchecked Sendable {
  private let lock = NSLock()
  private var running: [String: ShrinkJob] = [:]

  /// False when that id is already running.
  func add(_ job: ShrinkJob, as id: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    guard running[id] == nil else { return false }
    running[id] = job
    return true
  }

  func remove(_ job: ShrinkJob, as id: String) {
    lock.lock()
    defer { lock.unlock() }
    if running[id] === job { running[id] = nil }
  }

  func stop(_ id: String) {
    lock.lock()
    let job = running[id]
    lock.unlock()
    job?.stop()
  }

  func interruptAll() {
    lock.lock()
    let all = Array(running.values)
    lock.unlock()
    all.forEach { $0.interrupt() }
  }
}
