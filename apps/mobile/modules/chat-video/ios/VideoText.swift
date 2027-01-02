import Foundation

enum VideoText {
  private static let chunkBytes = 1 << 20

  /// The first of `words` found in the file's raw bytes, each word as Latin-1.
  /// Read a chunk at a time, keeping the tail of each so a word across two
  /// chunks is still found.
  static func find(in url: URL, words: [String]) throws -> String? {
    let needles = words.compactMap { word -> (String, Data)? in
      guard let bytes = word.data(using: .isoLatin1), !bytes.isEmpty else { return nil }
      return (word, bytes)
    }
    guard let longest = needles.map({ $0.1.count }).max() else { return nil }

    let handle: FileHandle
    do {
      handle = try FileHandle(forReadingFrom: url)
    } catch {
      throw VideoFailure.from(error, reading: true)
    }
    defer { try? handle.close() }

    var kept = Data()
    while true {
      // Each chunk is let go before the next is read.
      let step = try autoreleasepool { () throws -> Step in
        let chunk: Data
        do {
          chunk = try handle.read(upToCount: chunkBytes) ?? Data()
        } catch {
          throw VideoFailure.from(error, reading: true)
        }
        if chunk.isEmpty { return .end }
        let window = kept + chunk
        for (word, bytes) in needles where window.range(of: bytes) != nil {
          return .found(word)
        }
        kept = Data(window.suffix(longest - 1))
        return .more
      }
      switch step {
      case .more: continue
      case .found(let word): return word
      case .end: return nil
      }
    }
  }

  private enum Step {
    case more
    case found(String)
    case end
  }
}
