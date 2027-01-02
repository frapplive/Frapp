package live.frapp.chatvideo

import android.content.Context
import android.net.Uri
import java.io.InputStream
import kotlin.math.min

object VideoText {
  private const val CHUNK_BYTES = 1 shl 20

  /**
   * The first of `words` found in the file's raw bytes, each word as Latin-1.
   * Read a chunk at a time, keeping the tail of each so a word across two
   * chunks is still found.
   */
  fun find(context: Context, uri: Uri, words: List<String>): String? {
    val needles = words
      .filter { word -> word.isNotEmpty() && word.all { it.code <= 0xff } }
      .map { it to it.toByteArray(Charsets.ISO_8859_1) }
    val longest = needles.maxOfOrNull { it.second.size } ?: return null

    val stream = open(context, uri) ?: throw VideoFailure.unreadable("The file couldn't be opened")
    return stream.use { search(it, needles, longest) }
  }

  private fun open(context: Context, uri: Uri): InputStream? = try {
    context.contentResolver.openInputStream(uri)
  } catch (error: Exception) {
    null
  }

  private fun search(stream: InputStream, needles: List<Pair<String, ByteArray>>, longest: Int): String? {
    val window = ByteArray(longest - 1 + CHUNK_BYTES)
    var kept = 0
    while (true) {
      var filled = kept
      while (filled < window.size) {
        val more = try {
          stream.read(window, filled, window.size - filled)
        } catch (error: Exception) {
          throw VideoFailure.unreadable("The file couldn't be read", error)
        }
        if (more < 0) break
        filled += more
      }
      if (filled == kept) return null
      for ((word, bytes) in needles) {
        if (indexOf(window, filled, bytes) >= 0) return word
      }
      kept = min(longest - 1, filled)
      System.arraycopy(window, filled - kept, window, 0, kept)
    }
  }

  /** Where `needle` starts in the first `length` bytes of `bytes`, or -1. */
  private fun indexOf(bytes: ByteArray, length: Int, needle: ByteArray): Int {
    val first = needle[0]
    val last = length - needle.size
    var at = 0
    while (at <= last) {
      if (bytes[at] == first) {
        var same = 1
        while (same < needle.size && bytes[at + same] == needle[same]) same += 1
        if (same == needle.size) return at
      }
      at += 1
    }
    return -1
  }
}
