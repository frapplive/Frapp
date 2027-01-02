package live.frapp.chatvideo

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import java.io.File
import kotlin.math.min

/** A video as this module read it. `body` is what `index.ts` calls a `VideoInfo`. */
class VideoFacts(
  /** As shown, after rotation. */
  val width: Int,
  val height: Int,
  val milliseconds: Long,
  val fileSize: Long,
  val small: Boolean,
  /** Frames a second, when the file says. */
  val frameRate: Float?,
  val hasSound: Boolean,
) {
  fun body(): Map<String, Any?> = mapOf(
    "width" to width,
    "height" to height,
    "duration" to milliseconds.toDouble(),
    "fileSize" to fileSize.toDouble(),
    "small" to small,
  )
}

/** A `file://` or `content://` address. Anything else isn't read. */
fun videoUri(address: String): Uri {
  val uri = Uri.parse(address)
  if (uri.scheme != "file" && uri.scheme != "content") {
    throw VideoFailure.unreadable("Not a file address")
  }
  return uri
}

/** Where a `file://` address points. Output is only ever written to a file. */
fun videoFile(address: String): File {
  val uri = Uri.parse(address)
  val path = uri.path
  if (uri.scheme != "file" || path.isNullOrEmpty()) {
    throw VideoFailure.failed("Not a file address to write to")
  }
  return File(path)
}

object VideoFile {
  // What goes as it is. A file past any of these is re-encoded.
  private const val SMALL_SHORT_SIDE = 720
  private const val SMALL_BITS_PER_SECOND = 3_500_000.0
  private const val SMALL_FRAME_RATE = 60.5f
  private const val H264 = "video/avc"
  private const val AAC = "audio/mp4a-latm"

  // `profile_idc` of 8-bit 4:2:0 H.264: Baseline, Main, Extended and High.
  // High 10 (110), 4:2:2 (122) and 4:4:4 (244) carry more than 8 bits or more
  // colour than every browser plays.
  private val EIGHT_BIT_PROFILES = setOf(66, 77, 88, 100)

  private class Tracks(val frameRate: Float?, val small: Boolean)

  fun read(context: Context, uri: Uri): VideoFacts {
    val retriever = MediaMetadataRetriever()
    try {
      try {
        retriever.setDataSource(context, uri)
      } catch (error: Exception) {
        throw VideoFailure.unreadable("The video couldn't be opened", error)
      }
      fun whole(key: Int): Long? = retriever.extractMetadata(key)?.toLongOrNull()
      val codedWidth = whole(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
      val codedHeight = whole(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
      val milliseconds = whole(MediaMetadataRetriever.METADATA_KEY_DURATION)
      if (codedWidth == null || codedHeight == null || codedWidth <= 0 || codedHeight <= 0) {
        throw VideoFailure.unreadable("No video track")
      }
      if (milliseconds == null || milliseconds <= 0) {
        throw VideoFailure.unreadable("The video has no length")
      }
      val turned = (whole(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION) ?: 0L) % 180 != 0L
      val width = (if (turned) codedHeight else codedWidth).toInt()
      val height = (if (turned) codedWidth else codedHeight).toInt()
      val hasSound =
        retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
      val fileSize = sizeOf(context, uri)

      // A file whose tracks can't all be read still has a size and a length:
      // it is only not small.
      val tracks = try {
        readTracks(context, uri)
      } catch (error: Exception) {
        Tracks(frameRate = null, small = false)
      }
      val small = tracks.small &&
        tracks.frameRate != null && tracks.frameRate <= SMALL_FRAME_RATE &&
        fileSize > 0 && fileSize * 8.0 / (milliseconds / 1000.0) <= SMALL_BITS_PER_SECOND &&
        min(width, height) <= SMALL_SHORT_SIDE &&
        startsAsMp4(context, uri)
      return VideoFacts(width, height, milliseconds, fileSize, small, tracks.frameRate, hasSound)
    } finally {
      try {
        retriever.release()
      } catch (error: Exception) {
        // Nothing to do for a retriever that won't let go.
      }
    }
  }

  /**
   * The picture's frame rate, and whether the tracks are ones that may be sent
   * without re-encoding: one 8-bit H.264 track in standard range, and sound
   * that is all AAC or absent. Each test passes only on what was read, so
   * anything missing or unknown answers false.
   */
  private fun readTracks(context: Context, uri: Uri): Tracks {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(context, uri, null)
      var pictures = 0
      var frameRate: Float? = null
      var small = true
      for (index in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(index)
        val mime = format.getString(MediaFormat.KEY_MIME) ?: ""
        when {
          mime.startsWith("video/") -> {
            pictures += 1
            if (pictures == 1) frameRate = format.number(MediaFormat.KEY_FRAME_RATE)
            if (mime != H264 || !isEightBit(format) || !isStandardRange(format)) small = false
          }
          mime.startsWith("audio/") -> if (mime != AAC) small = false
          // Only pictures and sound: the cleaner has nothing else to take out.
          else -> small = false
        }
      }
      return Tracks(frameRate, small && pictures == 1)
    } finally {
      extractor.release()
    }
  }

  /** Read from the stream's own parameter set, which every H.264 track has. */
  private fun isEightBit(format: MediaFormat): Boolean {
    val parameters = format.getByteBuffer("csd-0")?.duplicate() ?: return false
    val bytes = ByteArray(parameters.remaining())
    parameters.get(bytes)
    // A start code (00 00 01), the sequence parameter set's header, its profile.
    for (at in 0..bytes.size - 5) {
      if (bytes[at].toInt() != 0 || bytes[at + 1].toInt() != 0 || bytes[at + 2].toInt() != 1) {
        continue
      }
      if ((bytes[at + 3].toInt() and 0x1f) != 7) return false
      return (bytes[at + 4].toInt() and 0xff) in EIGHT_BIT_PROFILES
    }
    return false
  }

  /** No transfer function named is how most 8-bit files are written. */
  private fun isStandardRange(format: MediaFormat): Boolean {
    if (!format.containsKey(MediaFormat.KEY_COLOR_TRANSFER)) return true
    return format.number(MediaFormat.KEY_COLOR_TRANSFER) ==
      MediaFormat.COLOR_TRANSFER_SDR_VIDEO.toFloat()
  }

  /** A value the platform stores as a whole number on some phones and not on others. */
  private fun MediaFormat.number(key: String): Float? {
    if (!containsKey(key)) return null
    return try {
      getInteger(key).toFloat()
    } catch (error: ClassCastException) {
      try {
        getFloat(key)
      } catch (other: ClassCastException) {
        null
      }
    }
  }

  /** MP4 and QuickTime both open with a `ftyp` box. */
  private fun startsAsMp4(context: Context, uri: Uri): Boolean = try {
    context.contentResolver.openInputStream(uri)?.use { stream ->
      val head = ByteArray(12)
      var read = 0
      while (read < head.size) {
        val more = stream.read(head, read, head.size - read)
        if (more < 0) break
        read += more
      }
      read == head.size && String(head, 4, 4, Charsets.ISO_8859_1) == "ftyp"
    } ?: false
  } catch (error: Exception) {
    false
  }

  /** In bytes, or 0 where the provider won't say. */
  private fun sizeOf(context: Context, uri: Uri): Long {
    if (uri.scheme == "file") return uri.path?.let { File(it).length() } ?: 0L
    return try {
      context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length }
        ?.takeIf { it > 0 } ?: 0L
    } catch (error: Exception) {
      0L
    }
  }
}
