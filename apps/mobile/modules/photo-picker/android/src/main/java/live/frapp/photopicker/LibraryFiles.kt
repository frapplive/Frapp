package live.frapp.photopicker

import android.content.ContentResolver
import android.graphics.BitmapFactory
import android.media.ExifInterface
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.system.ErrnoException
import android.system.OsConstants
import androidx.annotation.RequiresApi
import java.io.File
import java.io.FileNotFoundException
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream

/** Why a picked item has no file: "gone", "space" or "unreadable". */
internal class LibraryFailure(val reason: String, val detail: String)

/** File work for a pick. All of it off the main thread. */
@RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
internal object LibraryFiles {
  /**
   * Opens the picked item. From here its grant can be taken back and the
   * read goes on: the grant is checked at the open.
   */
  fun open(resolver: ContentResolver, uri: Uri): Pair<InputStream?, LibraryFailure?> =
    try {
      val input = resolver.openInputStream(uri)
      if (input == null) Pair(null, LibraryFailure("gone", "no stream")) else Pair(input, null)
    } catch (error: SecurityException) {
      // Its number came off before it was opened, and the grant with it.
      Pair(null, LibraryFailure("gone", error.javaClass.name))
    } catch (error: FileNotFoundException) {
      Pair(null, LibraryFailure("gone", error.javaClass.name))
    } catch (error: RuntimeException) {
      Pair(null, LibraryFailure("unreadable", error.javaClass.name))
    }

  /**
   * Copies the open item to where the bar was told it would be, and closes
   * it. Null when the file is there, or when [dropped] turned true and the
   * copy stopped.
   */
  fun copy(input: InputStream, destination: File, dropped: () -> Boolean): LibraryFailure? {
    try {
      input.use { source ->
        destination.parentFile?.mkdirs()
        FileOutputStream(destination).use { target ->
          val buffer = ByteArray(256 * 1024)
          while (true) {
            if (dropped()) return null
            val read = source.read(buffer)
            if (read < 0) break
            target.write(buffer, 0, read)
          }
        }
      }
      return null
    } catch (error: SecurityException) {
      return LibraryFailure("gone", error.javaClass.name)
    } catch (error: IOException) {
      return LibraryFailure(if (outOfSpace(error)) "space" else "unreadable", describe(error))
    } catch (error: RuntimeException) {
      return LibraryFailure("unreadable", error.javaClass.name)
    }
  }

  private fun outOfSpace(error: Throwable): Boolean {
    var current: Throwable? = error
    var depth = 0
    while (current != null && depth < 5) {
      if (current is ErrnoException && current.errno == OsConstants.ENOSPC) return true
      if (current.message?.contains("ENOSPC") == true) return true
      current = current.cause
      depth += 1
    }
    return false
  }

  /** Class names only: an I/O message can carry the file's path. */
  private fun describe(error: Throwable): String {
    val cause = error.cause
    return if (cause == null) error.javaClass.name else "${error.javaClass.name} < ${cause.javaClass.name}"
  }

  /** Width and height as shown, size, and a video's length or a photo's capture time. Null when it can't be sized. */
  fun facts(file: File, isVideo: Boolean): Map<String, Any>? =
    try {
      if (isVideo) videoFacts(file) else photoFacts(file)
    } catch (error: Exception) {
      null
    }

  private fun photoFacts(file: File): Map<String, Any>? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.absolutePath, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

    var turned = false
    // Only when it was taken. The rest of the EXIF is never read out.
    val taken = HashMap<String, String>()
    try {
      val exif = ExifInterface(file.absolutePath)
      turned = when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
        ExifInterface.ORIENTATION_ROTATE_90,
        ExifInterface.ORIENTATION_ROTATE_270,
        ExifInterface.ORIENTATION_TRANSPOSE,
        ExifInterface.ORIENTATION_TRANSVERSE -> true
        else -> false
      }
      // The names expo-image-picker's `exif` gives on Android.
      val tags = listOf(
        ExifInterface.TAG_DATETIME_ORIGINAL,
        ExifInterface.TAG_OFFSET_TIME_ORIGINAL,
        ExifInterface.TAG_SUBSEC_TIME_ORIGINAL
      )
      for (tag in tags) {
        exif.getAttribute(tag)?.let { taken[tag] = it }
      }
    } catch (error: IOException) {
      // A format with no EXIF to read: upright, and no date.
    }

    val facts = HashMap<String, Any>()
    facts["width"] = if (turned) bounds.outHeight else bounds.outWidth
    facts["height"] = if (turned) bounds.outWidth else bounds.outHeight
    facts["fileSize"] = file.length()
    if (taken.isNotEmpty()) facts["exif"] = taken
    return facts
  }

  private fun videoFacts(file: File): Map<String, Any>? {
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(file.absolutePath)
      val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
      val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
      if (width <= 0 || height <= 0) return null
      val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val turned = rotation == 90 || rotation == 270

      val facts = HashMap<String, Any>()
      facts["width"] = if (turned) height else width
      facts["height"] = if (turned) width else height
      facts["fileSize"] = file.length()
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.let {
        facts["duration"] = it
      }
      return facts
    } finally {
      retriever.release()
    }
  }
}
