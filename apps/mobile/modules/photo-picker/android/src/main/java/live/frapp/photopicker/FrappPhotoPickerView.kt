package live.frapp.photopicker

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.ext.SdkExtensions
import android.view.SurfaceView
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File

/** What the view asks of the system's picker, whatever Android it runs on. */
internal interface Library {
  fun resize(width: Int, height: Int)
  fun setExpanded(expanded: Boolean)
  fun setVisible(visible: Boolean)
  fun configurationChanged(configuration: Configuration)
  /** The surface is in a window again, after it left one. */
  fun attached()
  fun deselect(ids: List<String>)
  fun close()
}

/** What the picker tells the view. Always on the main thread. */
internal interface LibraryHost {
  fun picked(picks: List<Map<String, Any>>)
  fun unpicked(ids: List<String>)
  fun done()
  fun unavailable(reason: String)
}

/**
 * A surface the system's photo picker draws on, filling this view.
 *
 * React sizes the view and never lays out a native child, so the surface is
 * laid out here. The view has no size or motion of its own. One session for
 * the life of the view: it is kept while the view is out of its window (a
 * screen pushed over the chat) and closed when React takes the view down.
 * The files picked in it are not its own: they go on landing after it
 * ([LibraryLoads]).
 */
@SuppressLint("ViewConstructor")
class FrappPhotoPickerView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext) {

  private val onPick by EventDispatcher<Map<String, Any>>()
  private val onUnpick by EventDispatcher<Map<String, Any>>()
  private val onDone by EventDispatcher<Map<String, Any>>()
  private val onUnavailable by EventDispatcher<Map<String, Any>>()

  /** Read once, when the session opens: it can't be told of another after. */
  var limit = 1

  var expanded = false
    set(value) {
      if (field == value) return
      field = value
      library?.setExpanded(value)
    }

  var shown = true
    set(value) {
      if (field == value) return
      field = value
      tellVisible()
    }

  private val surface = SurfaceView(context).apply {
    // Nothing to see until the picker draws on it.
    visibility = View.INVISIBLE
    // Above the window, as Google's own wrapper of this picker places it
    // (androidx.photopicker's EmbeddedPhotoPickerView): a surface behind the
    // window doesn't pass touches to what is embedded in it
    // (SurfaceView.setChildSurfacePackage). So nothing of this window can
    // draw over the picker, and the surface is hidden whenever it isn't shown.
    setZOrderOnTop(true)
  }

  private var library: Library? = null
  private var opening = false
  private var failed = false
  private var destroyed = false
  private var laidOutWidth = 0
  private var laidOutHeight = 0

  private val opener = Runnable { openLibrary() }

  init {
    addView(surface)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    val width = right - left
    val height = bottom - top
    surface.measure(
      MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY)
    )
    surface.layout(0, 0, width, height)
    // Each call is a message to another process and a layout there, so only
    // a size it hasn't been told.
    if (width == laidOutWidth && height == laidOutHeight) return
    laidOutWidth = width
    laidOutHeight = height
    if (width <= 0 || height <= 0) return
    val library = library
    if (library != null) library.resize(width, height) else openSoon()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    library?.attached()
    tellVisible()
    openSoon()
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(opener)
    opening = false
    library?.setVisible(false)
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    tellVisible()
  }

  override fun onConfigurationChanged(newConfig: Configuration?) {
    super.onConfigurationChanged(newConfig)
    if (newConfig != null) library?.configurationChanged(newConfig)
  }

  private fun visibleNow(): Boolean =
    shown && isAttachedToWindow && windowVisibility == View.VISIBLE

  private fun tellVisible() {
    library?.setVisible(visibleNow())
  }

  // After this pass, when the surface is in the window too and has the token
  // the session is opened with.
  private fun openSoon() {
    if (opening || library != null || failed || destroyed) return
    opening = true
    post(opener)
  }

  private fun openLibrary() {
    opening = false
    if (library != null || failed || destroyed) return
    if (!isAttachedToWindow || laidOutWidth <= 0 || laidOutHeight <= 0) return
    if (FrappPhotoPickerModule.failedThisRun) {
      unavailable("failed-earlier")
      return
    }
    if (
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE &&
      SdkExtensions.getExtensionVersion(Build.VERSION_CODES.UPSIDE_DOWN_CAKE) >= 15
    ) {
      val embedded = EmbeddedLibrary(
        surface = surface,
        directory = File(appContext.cacheDirectory, "photo-library"),
        host = host
      )
      library = embedded
      embedded.open(laidOutWidth, laidOutHeight, limit, expanded, visibleNow())
    } else {
      unavailable("android-${Build.VERSION.SDK_INT}-without-embedded-picker")
    }
  }

  /** Takes the numbers off and stops no file. Never answered with onUnpick. */
  fun deselect(ids: List<String>) {
    library?.deselect(ids)
  }

  /** React has taken the view down. */
  fun destroy() {
    destroyed = true
    removeCallbacks(opener)
    library?.close()
    library = null
  }

  private fun unavailable(reason: String) {
    if (failed) return
    failed = true
    FrappPhotoPickerModule.failedThisRun = true
    library?.close()
    library = null
    if (!destroyed) onUnavailable(mapOf("reason" to reason))
  }

  private val host = object : LibraryHost {
    override fun picked(picks: List<Map<String, Any>>) {
      if (!destroyed) onPick(mapOf("picks" to picks))
    }

    override fun unpicked(ids: List<String>) {
      if (!destroyed) onUnpick(mapOf("ids" to ids))
    }

    override fun done() {
      if (!destroyed) onDone(emptyMap())
    }

    override fun unavailable(reason: String) {
      this@FrappPhotoPickerView.unavailable(reason)
    }
  }
}
