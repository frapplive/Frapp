package live.frapp.photopicker

import android.content.ContentResolver
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.annotation.RequiresApi
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * The picked files on their way out of the library, for the life of the app.
 *
 * A message is sent the moment its photos are picked, and the member may
 * leave the chat before a long video is copied. So the work belongs to no
 * view and no session: the picker starts it here and is free to close, and
 * the file is told of through the module, to whoever listens.
 *
 * A file is known by where it lands, which is new for every pick. Taking a
 * number off in the library stops nothing; only [drop] does.
 *
 * The app may read a picked item only while the system's grant for it
 * stands, and the picker takes the grant back when the number comes off
 * (`Context.revokeUriPermission`, in the picker's `EmbeddedService`). A grant
 * is asked for when the item is opened, not while it is read, so each item is
 * opened at once, on a thread of its own, and [Load.opened] says when taking
 * its number off can no longer cost its file.
 */
internal object LibraryLoads {
  const val READY_EVENT = "onFileReady"
  const val FAIL_EVENT = "onFileFail"
  private const val GONE_WAIT_MS = 1000L

  class Load(
    val id: String,
    val source: Uri,
    val isVideo: Boolean,
    val destination: File,
    /** What the bar was told at the tap; `uri` in it is this load's key. */
    val event: Map<String, Any>
  ) {
    val key: String = event["uri"] as String

    @Volatile
    var dropped = false

    /** The member took its number off. Whether its file then comes is the chat's to decide, and a file that can't come says nothing. */
    @Volatile
    var unpicked = false
  }

  private val main = Handler(Looper.getMainLooper())
  // Opening must never wait behind a long copy, so it has no queue.
  private val opens = Executors.newCachedThreadPool()
  private val copies = Executors.newFixedThreadPool(2)
  private val loads = ConcurrentHashMap<String, Load>()

  /** The module that sends events to JavaScript. Replaced when the app reloads. */
  @Volatile
  var sink: ((name: String, body: Map<String, Any>) -> Unit)? = null

  /** [opened] runs on the main thread once the item is open, or can't be. */
  @RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
  fun start(resolver: ContentResolver, load: Load, opened: () -> Unit) {
    loads[load.key] = load
    opens.execute {
      val (input, failure) = LibraryFiles.open(resolver, load.source)
      main.post(opened)
      if (input == null) {
        finish(load, null, failure)
      } else {
        copies.execute {
          val copyFailure = LibraryFiles.copy(input, load.destination) { load.dropped }
          val facts =
            if (copyFailure == null && !load.dropped) LibraryFiles.facts(load.destination, load.isVideo) else null
          finish(load, facts, copyFailure)
        }
      }
    }
  }

  /**
   * Stops a file on its way and leaves nothing of it. One that has landed, or
   * was never picked, is not known here and is left alone.
   */
  fun drop(uri: String) {
    val load = loads.remove(uri) ?: return
    load.dropped = true
    // The copy deletes what it wrote when it sees this; before it starts
    // there is nothing to delete.
    load.destination.delete()
  }

  private fun finish(load: Load, facts: Map<String, Any>?, failure: LibraryFailure?, waited: Boolean = false) {
    // An item that can't be opened is most often one the member has just
    // tapped off, and the picker says so a moment after it takes the grant
    // back. Wait for that before calling it a failure.
    if (facts == null && failure?.reason == "gone" && !waited && !load.unpicked && !load.dropped) {
      main.postDelayed({ finish(load, null, failure, waited = true) }, GONE_WAIT_MS)
      return
    }
    val known = loads.remove(load.key, load)
    if (!known || load.dropped) {
      load.destination.delete()
      return
    }
    if (facts != null) {
      tell(READY_EVENT, load.event + facts)
      return
    }
    load.destination.delete()
    if (load.unpicked) return
    val failed = failure ?: LibraryFailure("unreadable", "no size")
    tell(
      FAIL_EVENT,
      mapOf("id" to load.id, "uri" to load.key, "reason" to failed.reason, "detail" to failed.detail)
    )
  }

  private fun tell(name: String, body: Map<String, Any>) {
    main.post { sink?.invoke(name, body) }
  }
}
