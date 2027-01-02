import AVFoundation
import UIKit

enum VideoPoster {
  /// Writes an upright JPEG of the frame at 0.1 s, or the middle of a shorter
  /// video, and answers its size. Nil when no frame could be read.
  static func draw(from url: URL, to target: URL, maxEdge: Double) async throws -> [String: Any]? {
    let source = try await VideoFile.open(url)
    let edge = max(16, maxEdge.isFinite ? maxEdge : 16)

    let frames = AVAssetImageGenerator(asset: source.asset)
    frames.appliesPreferredTrackTransform = true
    frames.maximumSize = CGSize(width: edge, height: edge)
    let near = CMTime(seconds: 0.1, preferredTimescale: 600)
    frames.requestedTimeToleranceBefore = near
    frames.requestedTimeToleranceAfter = near
    let at = CMTime(seconds: min(0.1, source.duration.seconds / 2), preferredTimescale: 600)
    guard let frame = try? await frames.image(at: at).image, frame.width > 0, frame.height > 0
    else { return nil }

    // Drawn again in standard range, so an HDR frame doesn't go out in a
    // colour space a browser shows washed out. A fresh JPEG carries no EXIF.
    let size = CGSize(width: frame.width, height: frame.height)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    format.preferredRange = .standard
    let jpeg = UIGraphicsImageRenderer(size: size, format: format)
      .jpegData(withCompressionQuality: 0.8) { _ in
        UIImage(cgImage: frame).draw(in: CGRect(origin: .zero, size: size))
      }
    do {
      try jpeg.write(to: target, options: .atomic)
    } catch {
      throw VideoFailure.from(error, reading: false)
    }
    return ["width": frame.width, "height": frame.height]
  }
}
