package live.frapp.chatvideo

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.ChannelMixingAudioProcessor
import androidx.media3.common.audio.ChannelMixingMatrix
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.Presentation
import androidx.media3.transformer.AudioEncoderSettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Re-encodes a video with media3's Transformer: H.264 and stereo AAC in an MP4
 * with its index first, no more than 720 on the short side and 30 frames a
 * second, HDR tone-mapped to standard range. Transformer writes one video and
 * one audio track and [LocationFreeMuxer] keeps the source's metadata out.
 *
 * Transformer is built, started, polled and cancelled on the main looper,
 * which it asks for; it decodes, draws and encodes on threads of its own.
 * Files are read and moved on `worker`.
 */
@OptIn(UnstableApi::class)
class VideoShrinker(private val context: Context, private val worker: Executor) {
  private val main = Handler(Looper.getMainLooper())
  private val jobs = ConcurrentHashMap<String, Job>()

  @Volatile
  private var onScreen = true

  private class Job(
    val id: String,
    val part: File,
    val onDone: (VideoFacts) -> Unit,
    val onFail: (VideoFailure) -> Unit,
  ) {
    /** Set once, by whoever ends the job first. */
    val settled = AtomicBoolean(false)

    @Volatile
    var stopped = false

    /** The app went to the background while this ran. */
    @Volatile
    var leftScreen = false

    /** Touched on the main looper only. */
    var transformer: Transformer? = null
  }

  /** The app came to the front, or left it. */
  fun setOnScreen(visible: Boolean) {
    onScreen = visible
    if (!visible) jobs.values.forEach { it.leftScreen = true }
  }

  /**
   * Called on `worker`. The bits are what each is encoded at a second, which
   * `apps/mobile/lib/chat/chat-video.ts` works out.
   */
  fun shrink(
    id: String,
    from: Uri,
    to: File,
    videoBits: Int,
    soundBits: Int,
    onProgress: (Double) -> Unit,
    onDone: (VideoFacts) -> Unit,
    onFail: (VideoFailure) -> Unit,
  ) {
    // Written in the cache, then moved into place whole: a second job can't
    // write into this one's file, and a job that fails leaves nothing.
    val part = File(context.cacheDir, "frapp-chat-video-${UUID.randomUUID()}.mp4")
    val job = Job(id, part, onDone, onFail)
    if (jobs.putIfAbsent(id, job) != null) {
      onFail(VideoFailure.failed("That video is already being made smaller"))
      return
    }
    job.leftScreen = !onScreen
    try {
      to.delete()
      val source = VideoFile.read(context, from)
      val composition = compositionOf(from, source)
      val encoders = encodersOf(videoBits, soundBits)
      val muxers = LocationFreeMuxer.Factory(indexBytes(source.milliseconds / 1000.0))
      main.post { start(job, composition, encoders, muxers, to, onProgress) }
    } catch (error: Throwable) {
      fail(job, VideoFailure.from(error))
    }
  }

  /** `stopShrinking`: the member took the video back. */
  fun stop(id: String) {
    val job = jobs[id] ?: return
    job.stopped = true
    main.post {
      cancel(job)
      fail(job, VideoFailure(VideoFailure.STOPPED, "The video was stopped"))
    }
  }

  /** The app is closing: nothing is left half written. */
  fun stopAll() {
    jobs.keys.toList().forEach { stop(it) }
  }

  private fun compositionOf(from: Uri, source: VideoFacts): Composition {
    val scale = min(1.0, SHORT_SIDE / min(source.width, source.height).toDouble())
    val width = even(source.width * scale)
    val height = even(source.height * scale)

    val pictures = mutableListOf<Effect>()
    // Frames are dropped only from a video known to run faster, or one that
    // doesn't say: a slower one keeps every frame it has.
    if (source.frameRate == null || source.frameRate > FRAME_RATE + 0.5f) {
      pictures += FrameDropEffect.createDefaultFrameDropEffect(FRAME_RATE)
    }
    // Sized as the video is shown, so a portrait one stays 720 wide.
    pictures += Presentation.createForWidthAndHeight(width, height, Presentation.LAYOUT_SCALE_TO_FIT)

    val sounds = mutableListOf<AudioProcessor>()
    if (source.hasSound) {
      val stereo = ChannelMixingAudioProcessor()
      stereo.putChannelMixingMatrix(ChannelMixingMatrix.createForConstantGain(1, 2))
      for (channels in 2..6) {
        stereo.putChannelMixingMatrix(ChannelMixingMatrix.createForConstantPower(channels, 2))
      }
      sounds += stereo
    }

    val item = EditedMediaItem.Builder(MediaItem.fromUri(from))
      .setEffects(Effects(sounds, pictures))
      .build()
    // A silent video names no audio track, or Transformer would write one of
    // silence.
    val sequence =
      if (source.hasSound) {
        EditedMediaItemSequence.withAudioAndVideoFrom(listOf(item))
      } else {
        EditedMediaItemSequence.withVideoFrom(listOf(item))
      }
    return Composition.Builder(sequence)
      .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
      .build()
  }

  /**
   * Asking for a bitrate is also what makes Transformer encode again rather
   * than copy the source's samples across. It picks H.264's High profile
   * itself where the phone's encoder has it.
   */
  private fun encodersOf(videoBits: Int, soundBits: Int): DefaultEncoderFactory =
    DefaultEncoderFactory.Builder(context)
      .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(videoBits).build())
      .setRequestedAudioEncoderSettings(AudioEncoderSettings.Builder().setBitrate(soundBits).build())
      .build()

  /** On the main looper. */
  private fun start(
    job: Job,
    composition: Composition,
    encoders: DefaultEncoderFactory,
    muxers: LocationFreeMuxer.Factory,
    to: File,
    onProgress: (Double) -> Unit,
  ) {
    if (job.settled.get() || job.stopped) return
    try {
      val transformer = Transformer.Builder(context)
        .setLooper(Looper.getMainLooper())
        .setVideoMimeType(MimeTypes.VIDEO_H264)
        .setAudioMimeType(MimeTypes.AUDIO_AAC)
        .setEncoderFactory(encoders)
        .setMuxerFactory(muxers)
        .addListener(object : Transformer.Listener {
          override fun onCompleted(composition: Composition, exportResult: ExportResult) {
            job.transformer = null
            worker.execute { finish(job, to, onProgress) }
          }

          override fun onError(
            composition: Composition,
            exportResult: ExportResult,
            exportException: ExportException,
          ) {
            job.transformer = null
            fail(job, VideoFailure.from(exportException, job.leftScreen))
          }
        })
        .build()
      job.transformer = transformer
      transformer.start(composition, job.part.absolutePath)
      report(job, ProgressHolder(), 0.0, onProgress)
    } catch (error: Throwable) {
      cancel(job)
      fail(job, VideoFailure.from(error))
    }
  }

  /** On the main looper, ten times a second until the job's Transformer is gone. */
  private fun report(job: Job, holder: ProgressHolder, last: Double, onProgress: (Double) -> Unit) {
    val transformer = job.transformer ?: return
    var done = last
    if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) {
      // The last step to 1 is the job's, once the file is whole.
      done = max(last, min(0.99, holder.progress / 100.0))
      if (done > last) onProgress(done)
    }
    main.postDelayed({ report(job, holder, done, onProgress) }, PROGRESS_GAP_MS)
  }

  /** On `worker`: reads back what was written and moves it into place. */
  private fun finish(job: Job, to: File, onProgress: (Double) -> Unit) {
    try {
      if (job.stopped) return
      val facts = VideoFile.read(context, Uri.fromFile(job.part))
      to.delete()
      if (!job.part.renameTo(to)) {
        job.part.copyTo(to, overwrite = true)
        job.part.delete()
      }
      if (!job.settled.compareAndSet(false, true)) {
        // Stopped while the file was moving.
        to.delete()
        return
      }
      jobs.remove(job.id, job)
      onProgress(1.0)
      job.onDone(facts)
    } catch (error: Throwable) {
      to.delete()
      fail(job, VideoFailure.from(error))
    }
  }

  /** On the main looper. */
  private fun cancel(job: Job) {
    val transformer = job.transformer ?: return
    job.transformer = null
    try {
      transformer.cancel()
    } catch (error: Exception) {
      // The job is ending either way.
    }
  }

  private fun fail(job: Job, failure: VideoFailure) {
    if (!job.settled.compareAndSet(false, true)) return
    jobs.remove(job.id, job)
    job.part.delete()
    job.onFail(failure)
  }

  private companion object {
    const val SHORT_SIDE = 720.0
    const val FRAME_RATE = 30f
    const val PROGRESS_GAP_MS = 100L

    /**
     * Room for the index of a video that long: about a kilobyte a second
     * holds every frame's size and place, and the writer's own least is kept
     * for a short one.
     */
    fun indexBytes(seconds: Double): Int =
      min(4_000_000.0, max(400_000.0, 64_000 + seconds * 1_200)).toInt()

    /**
     * The nearest even number at or under `length`: H.264 needs even sides,
     * and rounding up would stretch the picture.
     */
    fun even(length: Double): Int {
      val whole = length.roundToInt()
      return max(2, whole - whole % 2)
    }
  }
}
