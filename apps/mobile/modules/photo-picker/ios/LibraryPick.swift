import AVFoundation
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// A tap on the library: what the bar is told of it at once, and where its file will be.
struct LibraryPick: Sendable {
  let id: String
  let isVideo: Bool
  let destination: URL
  let fileName: String
  let mimeType: String

  /// The library asks for `.current`, the asset as it is stored, so the first
  /// type it registers that is a picture (or a film) is the file it hands over.
  init(id: String, provider: NSItemProvider, directory: URL) {
    let isVideo = provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier)
    let wanted: UTType = isVideo ? .movie : .image
    let type = provider.registeredTypeIdentifiers
      .compactMap { UTType($0) }
      .first { $0.conforms(to: wanted) && $0.preferredFilenameExtension != nil }

    var fileExtension = type?.preferredFilenameExtension?.lowercased() ?? (isVideo ? "mov" : "jpg")
    if fileExtension == "jpeg" {
      fileExtension = "jpg"
    }
    let suggested = provider.suggestedName ?? ""
    let stem = suggested.isEmpty ? (isVideo ? "video" : "photo") : suggested
    let named = (stem as NSString).pathExtension.lowercased() == fileExtension

    self.id = id
    self.isVideo = isVideo
    self.destination = directory.appendingPathComponent("\(UUID().uuidString).\(fileExtension)")
    self.fileName = named ? stem : "\(stem).\(fileExtension)"
    self.mimeType = type?.preferredMIMEType ?? (isVideo ? "video/quicktime" : "image/jpeg")
  }

  var event: [String: Any] {
    return [
      "id": id,
      "kind": isVideo ? "video" : "photo",
      "uri": destination.absoluteString,
      "fileName": fileName,
      "mimeType": mimeType
    ]
  }
}

/// What is read from a file once it has landed.
struct LibraryFacts: Sendable {
  let width: Int
  let height: Int
  let fileSize: Int
  /// Milliseconds, a video's.
  let duration: Double?
  /// The capture-time keys of the photo's EXIF, as expo-image-picker names them.
  let exif: [String: String]?

  var event: [String: Any] {
    var event: [String: Any] = ["width": width, "height": height, "fileSize": fileSize]
    if let duration {
      event["duration"] = duration
    }
    if let exif {
      event["exif"] = exif
    }
    return event
  }
}

struct LibraryFailure: Error, Sendable {
  /// "gone", "space" or "unreadable".
  let reason: String
  let detail: String

  /// The error's domains and codes, outermost first. No path and no message:
  /// this is sent to analytics.
  init(_ error: Error?) {
    var reason = "unreadable"
    var parts: [String] = []
    var next = error as NSError?
    while let current = next, parts.count < 4 {
      parts.append("\(current.domain) \(current.code)")
      if (current.domain == NSCocoaErrorDomain && current.code == NSFileWriteOutOfSpaceError)
        || (current.domain == NSPOSIXErrorDomain && current.code == Int(ENOSPC)) {
        reason = "space"
      } else if current.domain == "NSItemProviderErrorDomain" && current.code == -1000 && reason != "space" {
        // NSItemProvider.ErrorCode.itemUnavailableError: the library could not
        // produce the asset, deleted or not downloadable from iCloud.
        reason = "gone"
      }
      next = current.userInfo[NSUnderlyingErrorKey] as? NSError
    }
    self.reason = reason
    self.detail = parts.isEmpty ? "no file" : parts.joined(separator: " < ")
  }

  init(unreadable detail: String) {
    self.reason = "unreadable"
    self.detail = detail
  }
}

/// File work for a pick. None of it is tied to the main thread.
enum LibraryFiles {
  /// Moves what the library handed over to where the bar was told it would
  /// be. Called inside the item provider's handler: the system deletes its
  /// temporary file when that handler returns.
  static func land(_ handed: URL?, _ error: Error?, at destination: URL) -> LibraryFailure? {
    guard let handed else {
      return LibraryFailure(error)
    }
    let files = FileManager.default
    do {
      try files.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
      do {
        try files.moveItem(at: handed, to: destination)
      } catch {
        // Not the app's to move. A copy on this file system is a clone.
        try files.copyItem(at: handed, to: destination)
      }
      return nil
    } catch {
      discard(destination)
      return LibraryFailure(error)
    }
  }

  static func discard(_ file: URL) {
    try? FileManager.default.removeItem(at: file)
  }

  static func facts(of pick: LibraryPick) async -> LibraryFacts? {
    let fileSize = (try? pick.destination.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
    if pick.isVideo {
      return await videoFacts(pick.destination, fileSize: fileSize)
    }
    return photoFacts(pick.destination, fileSize: fileSize)
  }

  /// Width and height as shown: EXIF orientations 5 to 8 are a quarter turn.
  private static func photoFacts(_ file: URL, fileSize: Int) -> LibraryFacts? {
    guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any],
      let width = properties[kCGImagePropertyPixelWidth as String] as? CGFloat,
      let height = properties[kCGImagePropertyPixelHeight as String] as? CGFloat
    else {
      return nil
    }
    let orientation = properties[kCGImagePropertyOrientation as String] as? Int ?? 1
    let turned = orientation >= 5 && orientation <= 8

    // Only when it was taken. The rest of the dictionary, the place it was
    // taken among it, is never read out of the file.
    var exif: [String: String] = [:]
    if let all = properties[kCGImagePropertyExifDictionary as String] as? [String: Any] {
      let keys = [
        kCGImagePropertyExifDateTimeOriginal,
        kCGImagePropertyExifOffsetTimeOriginal,
        kCGImagePropertyExifSubsecTimeOriginal
      ]
      for key in keys {
        if let value = all[key as String] as? String {
          exif[key as String] = value
        }
      }
    }

    return LibraryFacts(
      width: Int(turned ? height : width),
      height: Int(turned ? width : height),
      fileSize: fileSize,
      duration: nil,
      exif: exif.isEmpty ? nil : exif
    )
  }

  /// Width and height as shown: the track's own size turned by its transform.
  private static func videoFacts(_ file: URL, fileSize: Int) async -> LibraryFacts? {
    let asset = AVURLAsset(url: file)
    guard let track = try? await asset.loadTracks(withMediaType: .video).first,
      let (size, transform) = try? await track.load(.naturalSize, .preferredTransform)
    else {
      return nil
    }
    let shown = CGRect(origin: .zero, size: size).applying(transform)
    let seconds = (try? await asset.load(.duration))?.seconds
    return LibraryFacts(
      width: Int(abs(shown.width).rounded()),
      height: Int(abs(shown.height).rounded()),
      fileSize: fileSize,
      duration: seconds.flatMap { $0.isFinite ? $0 * 1000 : nil },
      exif: nil
    )
  }
}
