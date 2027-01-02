package live.frapp.chatvideo

import android.content.Context
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors

/**
 * Chat's videos (#9544): reads a picked video, re-encodes it smaller with none
 * of its metadata, draws its first frame and searches its bytes.
 *
 * Read by `apps/mobile/modules/chat-video/index.ts`, which names what each
 * function answers and the five codes a failure carries. Every function hands
 * its work to `worker`, so none of it runs on the main or the JavaScript
 * thread.
 */
class FrappChatVideoModule : Module() {
  private val worker = Executors.newCachedThreadPool()
  @Volatile
  private var made: VideoShrinker? = null

  private fun reactContext(): Context =
    appContext.reactContext ?: throw VideoFailure.failed("The app is closing")

  @Synchronized
  private fun shrinker(): VideoShrinker =
    made ?: VideoShrinker(reactContext().applicationContext, worker).also { made = it }

  /** Settles the promise with what the work answers, or with its failure's code. */
  private fun settle(promise: Promise, work: () -> Any?) {
    worker.execute {
      try {
        promise.resolve(work())
      } catch (error: Throwable) {
        reject(promise, VideoFailure.from(error))
      }
    }
  }

  private fun reject(promise: Promise, failure: VideoFailure) {
    promise.reject(failure.code, failure.message, failure.cause)
  }

  override fun definition() = ModuleDefinition {
    Name("FrappChatVideo")

    Events("onShrinkProgress")

    AsyncFunction("readVideo") { uri: String, promise: Promise ->
      settle(promise) { VideoFile.read(reactContext(), videoUri(uri)).body() }
    }

    AsyncFunction("shrinkVideo") { id: String, from: String, to: String, videoBits: Int, soundBits: Int, promise: Promise ->
      worker.execute {
        try {
          shrinker().shrink(
            id = id,
            from = videoUri(from),
            to = videoFile(to),
            videoBits = videoBits,
            soundBits = soundBits,
            onProgress = { done -> sendEvent("onShrinkProgress", mapOf("id" to id, "done" to done)) },
            onDone = { facts -> promise.resolve(facts.body()) },
            onFail = { failure -> reject(promise, failure) },
          )
        } catch (error: Throwable) {
          reject(promise, VideoFailure.from(error))
        }
      }
    }

    Function("stopShrinking") { id: String ->
      made?.stop(id)
      Unit
    }

    AsyncFunction("drawPoster") { uri: String, to: String, maxEdge: Double, promise: Promise ->
      settle(promise) { VideoPoster.draw(reactContext(), videoUri(uri), videoFile(to), maxEdge) }
    }

    AsyncFunction("findText") { uri: String, words: List<String>, promise: Promise ->
      settle(promise) { VideoText.find(reactContext(), videoUri(uri), words) }
    }

    OnActivityEntersForeground {
      made?.setOnScreen(true)
    }

    OnActivityEntersBackground {
      made?.setOnScreen(false)
    }

    OnDestroy {
      made?.stopAll()
    }
  }
}
