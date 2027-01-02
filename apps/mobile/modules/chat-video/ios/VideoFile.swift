import AVFoundation
import CoreMedia
import Foundation

/// What `index.ts` calls a `VideoInfo`.
struct VideoFacts {
  /// As shown, after rotation.
  let width: Int
  let height: Int
  let milliseconds: Int
  let fileSize: Int
  let small: Bool

  var body: [String: Any] {
    [
      "width": width,
      "height": height,
      "duration": milliseconds,
      "fileSize": fileSize,
      "small": small
    ]
  }
}

/// The first video track of a file and what the encoder needs to know of it.
struct VideoSource {
  let asset: AVURLAsset
  let track: AVAssetTrack
  let natural: CGSize
  let transform: CGAffineTransform
  let frameRate: Float
  let formats: [CMFormatDescription]
  let duration: CMTime
  let fileSize: Int

  /// The picture's box once the track's rotation is applied.
  var shown: CGRect {
    CGRect(origin: .zero, size: natural).applying(transform)
  }

  var width: Int { Int(abs(shown.width).rounded()) }
  var height: Int { Int(abs(shown.height).rounded()) }
}

/// A `file://` address as a URL. Anything else isn't a file this module reads.
func videoFileURL(_ uri: String) throws -> URL {
  guard let url = URL(string: uri), url.isFileURL else {
    throw VideoFailure.unreadable("Not a file address")
  }
  return url
}

enum VideoFile {
  /// What goes as it is. A file past any of these is re-encoded.
  private static let smallShortSide = 720
  private static let smallBitsPerSecond = 3_500_000.0
  private static let smallFrameRate: Float = 60.5
  /// `profile_idc` of 8-bit 4:2:0 H.264: Baseline, Main, Extended and High.
  /// High 10 (110), 4:2:2 (122) and 4:4:4 (244) carry more than 8 bits or more
  /// colour than every browser plays.
  private static let eightBitProfiles: Set<UInt8> = [66, 77, 88, 100]

  static func open(_ url: URL) async throws -> VideoSource {
    guard FileManager.default.fileExists(atPath: url.path) else {
      throw VideoFailure.unreadable("No file at that address")
    }
    return try await readingVideo { () async throws -> VideoSource in
      let asset = AVURLAsset(url: url)
      guard let track = try await asset.loadTracks(withMediaType: .video).first else {
        throw VideoFailure.unreadable("No video track")
      }
      let (natural, transform, frameRate, formats) = try await track.load(
        .naturalSize, .preferredTransform, .nominalFrameRate, .formatDescriptions)
      let duration = try await asset.load(.duration)
      let fileSize = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
      let source = VideoSource(
        asset: asset, track: track, natural: natural, transform: transform,
        frameRate: frameRate, formats: formats, duration: duration, fileSize: fileSize)
      guard source.width > 0, source.height > 0 else {
        throw VideoFailure.unreadable("The video has no picture size")
      }
      guard duration.isNumeric, duration.seconds > 0 else {
        throw VideoFailure.unreadable("The video has no length")
      }
      return source
    }
  }

  static func read(_ url: URL) async throws -> VideoFacts {
    let source = try await open(url)
    // A file whose details can't all be read still has a size and a length:
    // it is only not small.
    let small = (try? await isSmall(source, at: url)) ?? false
    return VideoFacts(
      width: source.width,
      height: source.height,
      milliseconds: Int((source.duration.seconds * 1000).rounded()),
      fileSize: source.fileSize,
      small: small)
  }

  /// Whether the file may be sent without re-encoding. Each test passes only
  /// on what was read, so anything missing or unknown answers false.
  private static func isSmall(_ source: VideoSource, at url: URL) async throws -> Bool {
    guard startsAsMp4(url) else { return false }
    let seconds = source.duration.seconds
    guard source.fileSize > 0,
      Double(source.fileSize) * 8 / seconds <= smallBitsPerSecond,
      min(source.width, source.height) <= smallShortSide,
      source.frameRate > 0, source.frameRate <= smallFrameRate
    else { return false }

    // Only pictures and sound: the cleaner has nothing else to take out.
    let tracks = try await source.asset.load(.tracks)
    let videos = tracks.filter { $0.mediaType == .video }
    let sounds = tracks.filter { $0.mediaType == .audio }
    guard videos.count == 1, videos.count + sounds.count == tracks.count else { return false }

    guard source.formats.count == 1, isPlainH264(source.formats[0]) else { return false }
    for sound in sounds {
      let formats = try await sound.load(.formatDescriptions)
      guard !formats.isEmpty, formats.allSatisfy(isAAC) else { return false }
    }
    return true
  }

  /// MP4 and QuickTime both open with a `ftyp` box.
  private static func startsAsMp4(_ url: URL) -> Bool {
    guard let handle = try? FileHandle(forReadingFrom: url) else { return false }
    defer { try? handle.close() }
    guard let head = try? handle.read(upToCount: 12), head.count == 12 else { return false }
    return head.subdata(in: 4..<8) == Data("ftyp".utf8)
  }

  /// 8-bit H.264 in standard range.
  private static func isPlainH264(_ format: CMFormatDescription) -> Bool {
    guard CMFormatDescriptionGetMediaSubType(format) == kCMVideoCodecType_H264,
      let extensions = CMFormatDescriptionGetExtensions(format) as? [String: Any]
    else { return false }

    let atoms =
      extensions[kCMFormatDescriptionExtension_SampleDescriptionExtensionAtoms as String]
      as? [String: Any]
    guard let config = atoms?["avcC"] as? Data, config.count > 1,
      eightBitProfiles.contains(config[config.startIndex + 1])
    else { return false }

    // No transfer function named is how most 8-bit files are written.
    guard let transfer = extensions[kCMFormatDescriptionExtension_TransferFunction as String]
    else { return true }
    guard let name = transfer as? String else { return false }
    let standard = [
      kCMFormatDescriptionTransferFunction_ITU_R_709_2 as String,
      kCMFormatDescriptionTransferFunction_SMPTE_240M_1995 as String,
      kCMFormatDescriptionTransferFunction_sRGB as String
    ]
    return standard.contains(name)
  }

  private static func isAAC(_ format: CMFormatDescription) -> Bool {
    guard let stream = CMAudioFormatDescriptionGetStreamBasicDescription(format) else {
      return false
    }
    return stream.pointee.mFormatID == kAudioFormatMPEG4AAC
  }
}
