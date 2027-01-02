package live.frapp.chatvideo

import android.system.ErrnoException
import android.system.OsConstants
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.ExportException

/**
 * Why a video job ended without a result. `code` is one of the five
 * `apps/mobile/modules/chat-video/index.ts` names.
 */
class VideoFailure(val code: String, message: String, cause: Throwable? = null) :
  Exception(message, cause) {
  companion object {
    const val STOPPED = "E_STOPPED"
    const val INTERRUPTED = "E_INTERRUPTED"
    const val UNREADABLE = "E_UNREADABLE"
    const val SPACE = "E_SPACE"
    const val FAILED = "E_FAILED"

    fun unreadable(message: String, cause: Throwable? = null) =
      VideoFailure(UNREADABLE, message, cause)

    fun failed(message: String, cause: Throwable? = null) = VideoFailure(FAILED, message, cause)

    /** Anything thrown, under a code. */
    fun from(error: Throwable): VideoFailure = when {
      error is VideoFailure -> error
      outOfSpace(error) -> VideoFailure(SPACE, describe(error), error)
      else -> VideoFailure(FAILED, describe(error), error)
    }

    /**
     * A failed export, under a code. `leftScreen` says the app went to the
     * background while the job ran: Android takes codecs and the GL surface
     * from an app there, and freezes it until the muxer's watchdog gives up,
     * so those failures mean "try again", not a bad file.
     */
    @OptIn(UnstableApi::class)
    fun from(error: ExportException, leftScreen: Boolean): VideoFailure {
      val text = "${error.errorCodeName}: ${describe(error)}"
      if (outOfSpace(error)) return VideoFailure(SPACE, text, error)
      return when (error.errorCode) {
        ExportException.ERROR_CODE_DECODER_INIT_FAILED,
        ExportException.ERROR_CODE_DECODING_FAILED ->
          VideoFailure(if (leftScreen) INTERRUPTED else UNREADABLE, text, error)
        ExportException.ERROR_CODE_ENCODER_INIT_FAILED,
        ExportException.ERROR_CODE_ENCODING_FAILED,
        ExportException.ERROR_CODE_VIDEO_FRAME_PROCESSING_FAILED,
        ExportException.ERROR_CODE_MUXING_TIMEOUT ->
          VideoFailure(if (leftScreen) INTERRUPTED else FAILED, text, error)
        ExportException.ERROR_CODE_IO_UNSPECIFIED,
        ExportException.ERROR_CODE_IO_FILE_NOT_FOUND,
        ExportException.ERROR_CODE_IO_NO_PERMISSION,
        ExportException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE,
        ExportException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED ->
          VideoFailure(UNREADABLE, text, error)
        else -> VideoFailure(FAILED, text, error)
      }
    }

    private fun outOfSpace(error: Throwable): Boolean {
      var next: Throwable? = error
      var depth = 0
      while (next != null && depth < 8) {
        if (next is ErrnoException && next.errno == OsConstants.ENOSPC) return true
        if (next.message?.contains("ENOSPC") == true) return true
        next = next.cause
        depth += 1
      }
      return false
    }

    private fun describe(error: Throwable): String =
      "${error.javaClass.simpleName}: ${error.message ?: "no message"}"
  }
}
