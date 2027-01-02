package live.frapp.chatvideo

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.media.MediaMetadataRetriever
import android.net.Uri
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

object VideoPoster {
  private const val JPEG_QUALITY = 80

  /**
   * Writes an upright JPEG of the frame at 0.1 s, or the middle of a shorter
   * video, and answers its size. Null when no frame could be read.
   */
  fun draw(context: Context, uri: Uri, target: File, maxEdge: Double): Map<String, Any?>? {
    val retriever = MediaMetadataRetriever()
    try {
      try {
        retriever.setDataSource(context, uri)
      } catch (error: Exception) {
        throw VideoFailure.unreadable("The video couldn't be opened", error)
      }
      val milliseconds =
        retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      val turn =
        retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val at = min(100_000L, milliseconds * 1000 / 2)
      val frame = frameAt(retriever, at) ?: return null

      val poster = fitted(upright(frame, retriever, turn), maxEdge)
      try {
        target.outputStream().use { poster.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, it) }
      } catch (error: Exception) {
        target.delete()
        throw VideoFailure.from(error)
      }
      return mapOf("width" to poster.width, "height" to poster.height)
    } finally {
      try {
        retriever.release()
      } catch (error: Exception) {
        // Nothing to do for a retriever that won't let go.
      }
    }
  }

  private fun frameAt(retriever: MediaMetadataRetriever, at: Long): Bitmap? = try {
    retriever.getFrameAtTime(at, MediaMetadataRetriever.OPTION_CLOSEST)
      ?: retriever.getFrameAtTime(at, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
  } catch (error: Exception) {
    null
  }

  /**
   * The frame the right way up. Android is expected to hand frames out
   * already turned, which nothing here proves for every phone, so a frame is
   * turned only when its shape still disagrees with how the video is shown.
   */
  private fun upright(frame: Bitmap, retriever: MediaMetadataRetriever, turn: Int): Bitmap {
    if (turn % 180 == 0) return frame
    val codedWidth =
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()
    val codedHeight =
      retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()
    if (codedWidth == null || codedHeight == null || codedWidth == codedHeight) return frame
    // Shown, the video is as wide as it is coded tall.
    val shownWide = codedHeight > codedWidth
    if ((frame.width > frame.height) == shownWide) return frame
    val turned = Matrix().apply { postRotate(turn.toFloat()) }
    return Bitmap.createBitmap(frame, 0, 0, frame.width, frame.height, turned, true)
  }

  private fun fitted(frame: Bitmap, maxEdge: Double): Bitmap {
    val edge = max(16.0, if (maxEdge.isFinite()) maxEdge else 16.0)
    val longest = max(frame.width, frame.height)
    if (longest <= edge) return frame
    val scale = edge / longest
    return Bitmap.createScaledBitmap(
      frame,
      max(1, (frame.width * scale).roundToInt()),
      max(1, (frame.height * scale).roundToInt()),
      true,
    )
  }
}
