import AVFoundation
import CoreMedia
import UIKit

/// The bits a second a video is encoded at, which
/// `apps/mobile/lib/chat/chat-video.ts` works out.
struct ShrinkBits {
  let video: Int
  let sound: Int
}

/// The shape a shrunk video is encoded to.
enum ShrinkTarget {
  static let shortSide = 720.0
  static let frameRate: Float = 30

  /// The nearest even number at or under `length`: H.264 needs even sides, and
  /// rounding up would stretch the picture.
  static func even(_ length: Double) -> Int {
    let whole = Int(length.rounded())
    return max(2, whole - whole % 2)
  }
}

/// Keeps the app running a little while after it leaves the screen.
@MainActor
final class BackgroundHold {
  private var task = UIBackgroundTaskIdentifier.invalid

  private init() {}

  static func begin(onExpire: @escaping @Sendable () -> Void) -> BackgroundHold {
    let hold = BackgroundHold()
    hold.task = UIApplication.shared.beginBackgroundTask(withName: "frapp-chat-video") {
      // The system wants the time back now: the job is told, then let go.
      onExpire()
      hold.end()
    }
    return hold
  }

  func end() {
    guard task != .invalid else { return }
    UIApplication.shared.endBackgroundTask(task)
    task = .invalid
  }
}

/// One re-encode. Pictures go through a video composition, which turns them
/// upright, scales them and brings HDR down to Rec. 709; sound is decoded and
/// encoded again as stereo AAC. The writer is given only those two tracks and
/// no metadata, so nothing else of the source reaches the new file.
final class ShrinkJob: @unchecked Sendable {
  private enum Ending {
    case stopped
    case interrupted
  }

  private let lock = NSLock()
  private var ending: Ending?
  private let queue = DispatchQueue(label: "live.frapp.chatvideo.shrink")

  /// `stopShrinking`: the member took the video back.
  func stop() {
    end(.stopped)
  }

  /// The system cut the work off. Never overrides a stop already asked for.
  func interrupt() {
    end(.interrupted)
  }

  private func end(_ how: Ending) {
    lock.lock()
    if ending == nil { ending = how }
    lock.unlock()
  }

  private var ended: Ending? {
    lock.lock()
    defer { lock.unlock() }
    return ending
  }

  private func throwIfEnded() throws {
    switch ended {
    case .stopped?: throw VideoFailure.stopped
    case .interrupted?: throw VideoFailure.interrupted("The system stopped the video")
    case nil: return
    }
  }

  func run(
    from: URL, to: URL, bits: ShrinkBits,
    progress: @escaping @Sendable (Double) -> Void
  ) async throws -> VideoFacts {
    let hold = await BackgroundHold.begin { [weak self] in self?.interrupt() }
    // Written beside nothing else, then moved into place whole: a second job
    // can't write into this one's file, and a job that fails leaves nothing.
    let part = FileManager.default.temporaryDirectory
      .appendingPathComponent("frapp-chat-video-\(UUID().uuidString).mp4")
    try? FileManager.default.removeItem(at: to)
    do {
      try await encode(from: from, into: part, bits: bits, progress: progress)
      let facts = try await VideoFile.read(part)
      try throwIfEnded()
      do {
        try FileManager.default.moveItem(at: part, to: to)
      } catch {
        throw VideoFailure.from(error, reading: false)
      }
      await hold.end()
      progress(1)
      return facts
    } catch {
      try? FileManager.default.removeItem(at: part)
      await hold.end()
      throw error
    }
  }

  private func encode(
    from: URL, into part: URL, bits: ShrinkBits,
    progress: @escaping @Sendable (Double) -> Void
  ) async throws {
    let source = try await VideoFile.open(from)
    let sound = try await readingVideo {
      try await source.asset.loadTracks(withMediaType: .audio).first
    }
    try throwIfEnded()

    let length = source.duration.seconds
    let shown = source.shown
    let scale = min(1, ShrinkTarget.shortSide / Double(min(abs(shown.width), abs(shown.height))))
    let width = ShrinkTarget.even(Double(abs(shown.width)) * scale)
    let height = ShrinkTarget.even(Double(abs(shown.height)) * scale)
    let frameRate = min(
      ShrinkTarget.frameRate, source.frameRate > 0 ? source.frameRate : ShrinkTarget.frameRate)

    let reader: AVAssetReader
    do {
      reader = try AVAssetReader(asset: source.asset)
    } catch {
      throw VideoFailure.from(error, reading: true)
    }
    let writer: AVAssetWriter
    do {
      writer = try AVAssetWriter(outputURL: part, fileType: .mp4)
    } catch {
      throw VideoFailure.from(error, reading: false)
    }
    // The index goes first, so the video plays while it downloads.
    writer.shouldOptimizeForNetworkUse = true
    writer.metadata = []

    let composition = AVMutableVideoComposition()
    composition.renderSize = CGSize(width: width, height: height)
    composition.frameDuration = CMTime(
      value: 1000, timescale: CMTimeScale((frameRate * 1000).rounded()))
    // Naming Rec. 709 here is what makes the reader tone-map HLG, PQ and
    // Dolby Vision frames into standard range.
    composition.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2
    composition.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2
    composition.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2
    let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: source.track)
    // The track's own turn, moved back to the corner (some files leave that
    // move out), then fitted to the new size: the pixels are written upright.
    let upright = source.transform
      .concatenating(CGAffineTransform(translationX: -shown.minX, y: -shown.minY))
      .concatenating(
        CGAffineTransform(
          scaleX: CGFloat(width) / abs(shown.width), y: CGFloat(height) / abs(shown.height)))
    layer.setTransform(upright, at: .zero)
    let instruction = AVMutableVideoCompositionInstruction()
    instruction.timeRange = CMTimeRange(start: .zero, duration: source.duration)
    instruction.layerInstructions = [layer]
    composition.instructions = [instruction]

    let frames = AVAssetReaderVideoCompositionOutput(
      videoTracks: [source.track],
      videoSettings: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
      ])
    frames.videoComposition = composition
    frames.alwaysCopiesSampleData = false
    let pictures = AVAssetWriterInput(
      mediaType: .video,
      outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264,
        AVVideoWidthKey: width,
        AVVideoHeightKey: height,
        AVVideoColorPropertiesKey: [
          AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
          AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
          AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
        ],
        AVVideoCompressionPropertiesKey: [
          AVVideoAverageBitRateKey: bits.video,
          AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
          AVVideoH264EntropyModeKey: AVVideoH264EntropyModeCABAC,
          AVVideoExpectedSourceFrameRateKey: Int(frameRate.rounded()),
          AVVideoMaxKeyFrameIntervalKey: Int(frameRate.rounded()) * 2
        ] as [String: Any]
      ])
    pictures.expectsMediaDataInRealTime = false
    guard reader.canAdd(frames) else {
      throw VideoFailure.unreadable("The video's pictures can't be read")
    }
    guard writer.canAdd(pictures) else {
      throw VideoFailure.failed("This phone can't write H.264 at \(width)x\(height)")
    }
    reader.add(frames)
    writer.add(pictures)

    var samples: AVAssetReaderOutput?
    var voice: AVAssetWriterInput?
    if let sound {
      let mixed = AVAssetReaderAudioMixOutput(
        audioTracks: [sound],
        audioSettings: [
          AVFormatIDKey: kAudioFormatLinearPCM,
          AVSampleRateKey: 44_100,
          AVNumberOfChannelsKey: 2,
          AVLinearPCMBitDepthKey: 16,
          AVLinearPCMIsFloatKey: false,
          AVLinearPCMIsBigEndianKey: false,
          AVLinearPCMIsNonInterleaved: false
        ])
      mixed.alwaysCopiesSampleData = false
      let encoded = AVAssetWriterInput(
        mediaType: .audio,
        outputSettings: [
          AVFormatIDKey: kAudioFormatMPEG4AAC,
          AVSampleRateKey: 44_100,
          AVNumberOfChannelsKey: 2,
          AVEncoderBitRateKey: bits.sound
        ])
      encoded.expectsMediaDataInRealTime = false
      // A video whose sound can't be carried fails: it never goes out silent.
      guard reader.canAdd(mixed) else {
        throw VideoFailure.unreadable("The video's sound can't be read")
      }
      guard writer.canAdd(encoded) else {
        throw VideoFailure.failed("This phone can't write AAC sound")
      }
      reader.add(mixed)
      writer.add(encoded)
      samples = mixed
      voice = encoded
    }

    guard reader.startReading() else {
      throw reader.error.map { VideoFailure.from($0, reading: true) }
        ?? VideoFailure.unreadable("The video couldn't be read")
    }
    guard writer.startWriting() else {
      reader.cancelReading()
      throw writer.error.map { VideoFailure.from($0, reading: false) }
        ?? VideoFailure.failed("The video couldn't be written")
    }
    writer.startSession(atSourceTime: .zero)

    let pace = ProgressPace(length: length, send: progress)
    let both = DispatchGroup()
    var tracks = [Track(from: frames, to: pictures, group: both)]
    pump(tracks[0]) { pace.saw($0) }
    if let samples, let voice {
      let track = Track(from: samples, to: voice, group: both)
      tracks.append(track)
      pump(track, each: nil)
    }
    // A writer that failed, or that waits on a track it will never get, may
    // never ask for another sample, and then nothing above would notice that
    // the job is over. So it is also looked at on a timer.
    let watch = DispatchSource.makeTimerSource(queue: queue)
    watch.schedule(deadline: .now() + 0.5, repeating: 0.5)
    watch.setEventHandler { [tracks] in
      guard self.ended != nil || writer.status == .failed || reader.status == .failed else { return }
      tracks.forEach { $0.finish() }
    }
    watch.resume()
    await withCheckedContinuation { (waiting: CheckedContinuation<Void, Never>) in
      both.notify(queue: queue) { waiting.resume() }
    }
    watch.cancel()

    do {
      try throwIfEnded()
      if reader.status == .failed {
        throw reader.error.map { VideoFailure.from($0, reading: true) }
          ?? VideoFailure.unreadable("The video couldn't be read")
      }
      if writer.status == .failed {
        throw writer.error.map { VideoFailure.from($0, reading: false) }
          ?? VideoFailure.failed("The video couldn't be written")
      }
    } catch {
      reader.cancelReading()
      writer.cancelWriting()
      throw error
    }
    await writer.finishWriting()
    guard writer.status == .completed else {
      throw writer.error.map { VideoFailure.from($0, reading: false) }
        ?? VideoFailure.failed("The video couldn't be finished")
    }
  }

  /// Moves one track from the reader to the writer until it runs out, the
  /// writer refuses a sample, or the job is ended.
  private func pump(_ track: Track, each: ((CMSampleBuffer) -> Void)?) {
    track.input.requestMediaDataWhenReady(on: queue) {
      while !track.finished, track.input.isReadyForMoreMediaData {
        if self.ended == nil, let sample = track.output.copyNextSampleBuffer() {
          each?(sample)
          if track.input.append(sample) { continue }
        }
        track.finish()
      }
    }
  }
}

/// One track on its way across, over once. Used on the job's queue only.
private final class Track: @unchecked Sendable {
  let output: AVAssetReaderOutput
  let input: AVAssetWriterInput
  private let group: DispatchGroup
  private(set) var finished = false

  init(from output: AVAssetReaderOutput, to input: AVAssetWriterInput, group: DispatchGroup) {
    self.output = output
    self.input = input
    self.group = group
    group.enter()
  }

  func finish() {
    guard !finished else { return }
    finished = true
    input.markAsFinished()
    group.leave()
  }
}

/// Turns the pictures going by into progress, ten times a second at most.
/// Called on the job's queue only.
private final class ProgressPace: @unchecked Sendable {
  private static let gapNanoseconds: UInt64 = 100_000_000
  private let length: Double
  private let send: @Sendable (Double) -> Void
  private var lastSent: UInt64 = 0
  private var lastDone = 0.0

  init(length: Double, send: @escaping @Sendable (Double) -> Void) {
    self.length = length
    self.send = send
  }

  func saw(_ sample: CMSampleBuffer) {
    let now = DispatchTime.now().uptimeNanoseconds
    guard now - lastSent >= Self.gapNanoseconds else { return }
    let at = CMSampleBufferGetPresentationTimeStamp(sample).seconds
    guard at.isFinite, length > 0 else { return }
    // The last step to 1 is the job's, once the file is whole.
    let done = min(0.99, max(0, at / length))
    guard done > lastDone else { return }
    lastSent = now
    lastDone = done
    send(done)
  }
}
