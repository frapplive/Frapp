import Foundation

/// Why a video job ended without a result, as the five codes `index.ts` names.
enum VideoFailure: Error {
  /// `stopShrinking` was called.
  case stopped
  /// The system cut the work off. The same job can run again later.
  case interrupted(String)
  /// The file is missing, or isn't a video this phone can open.
  case unreadable(String)
  /// The phone is out of storage.
  case space(String)
  case failed(String)

  var code: String {
    switch self {
    case .stopped: return "E_STOPPED"
    case .interrupted: return "E_INTERRUPTED"
    case .unreadable: return "E_UNREADABLE"
    case .space: return "E_SPACE"
    case .failed: return "E_FAILED"
    }
  }

  var message: String {
    switch self {
    case .stopped: return "The video was stopped"
    case .interrupted(let text), .unreadable(let text), .space(let text), .failed(let text):
      return text
    }
  }

  /// Sorts a system error into a code. `reading` says the error came from
  /// opening or decoding the source, where anything unrecognised means the
  /// file can't be read.
  static func from(_ error: Error, reading: Bool) -> VideoFailure {
    if let failure = error as? VideoFailure {
      return failure
    }
    let chain = errorChain(error)
    let text = describe(error)
    if chain.contains(where: isOutOfSpace) {
      return .space(text)
    }
    if chain.contains(where: isInterruption) {
      return .interrupted(text)
    }
    return reading ? .unreadable(text) : .failed(text)
  }

  private static let avFoundationDomain = "AVFoundationErrorDomain"
  /// `AVError.Code.diskFull`.
  private static let avDiskFull = -11807
  /// `AVError.Code`: operationInterrupted, mediaServicesWereReset,
  /// decoderTemporarilyUnavailable and encoderTemporarilyUnavailable. iOS takes
  /// the hardware encoder and the GPU from an app that leaves the screen.
  private static let avInterruptions: Set<Int> = [-11847, -11819, -11839, -11840]
  /// VideoToolbox's `kVTInvalidSessionErr`: the encoder session was lost,
  /// which is how that loss reads one layer down.
  private static let lostEncoderSession = -12903

  private static func isOutOfSpace(_ error: NSError) -> Bool {
    switch error.domain {
    case avFoundationDomain: return error.code == avDiskFull
    case NSCocoaErrorDomain: return error.code == CocoaError.Code.fileWriteOutOfSpace.rawValue
    case NSPOSIXErrorDomain: return error.code == Int(ENOSPC)
    default: return false
    }
  }

  private static func isInterruption(_ error: NSError) -> Bool {
    switch error.domain {
    case avFoundationDomain: return avInterruptions.contains(error.code)
    case NSOSStatusErrorDomain: return error.code == lostEncoderSession
    default: return false
    }
  }

  /// The error and what it wraps, outermost first.
  private static func errorChain(_ error: Error) -> [NSError] {
    var chain: [NSError] = []
    var next: NSError? = error as NSError
    while let current = next, chain.count < 6 {
      chain.append(current)
      next = current.userInfo[NSUnderlyingErrorKey] as? NSError
    }
    return chain
  }

  private static func describe(_ error: Error) -> String {
    let plain = error as NSError
    return "\(plain.domain) \(plain.code): \(plain.localizedDescription)"
  }
}

/// Runs work that opens the source, so whatever it throws reads as a file that
/// can't be opened.
func readingVideo<T>(_ work: () async throws -> T) async throws -> T {
  do {
    return try await work()
  } catch {
    throw VideoFailure.from(error, reading: true)
  }
}
