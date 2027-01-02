package live.frapp.photopicker

import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.view.Display
import android.view.SurfaceControlViewHost
import android.view.SurfaceView
import android.view.View
import android.webkit.MimeTypeMap
import android.widget.photopicker.EmbeddedPhotoPickerClient
import android.widget.photopicker.EmbeddedPhotoPickerFeatureInfo
import android.widget.photopicker.EmbeddedPhotoPickerProviderFactory
import android.widget.photopicker.EmbeddedPhotoPickerSession
import androidx.annotation.RequiresApi
import androidx.annotation.RequiresExtension
import java.io.File
import java.util.UUID

/**
 * One session of Android's embedded photo picker, drawn on [surface].
 *
 * Everything here runs on the main thread. The session says what is tapped
 * and starts each file on its way; the file is [LibraryLoads]' from there,
 * which outlives the session.
 *
 * The picker takes back its grant for an item when the number comes off it,
 * whoever took it off, and a grant is needed to open the item. So when the
 * chat takes a number off (it does on Send), the picker is asked only once
 * the item is open.
 */
@RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
@RequiresExtension(extension = Build.VERSION_CODES.UPSIDE_DOWN_CAKE, version = 15)
internal class EmbeddedLibrary(
  private val surface: SurfaceView,
  private val directory: File,
  private val host: LibraryHost
) : Library {

  private class Held(val load: LibraryLoads.Load) {
    /** Its grant is no longer needed. */
    var opened = false
  }

  private val context = surface.context.applicationContext
  private val main = Handler(Looper.getMainLooper())

  private var session: EmbeddedPhotoPickerSession? = null
  /** What the session draws. The surface is only ever given a copy ([attached]). */
  private var drawn: SurfaceControlViewHost.SurfacePackage? = null
  private var closed = false
  private var expanded = false
  private var visible = false
  private var width = 0
  private var height = 0
  /** The size the session was last told. */
  private var toldWidth = 0
  private var toldHeight = 0
  /** What is numbered in the library as far as the chat knows, by its content URI as text. */
  private val held = LinkedHashMap<String, Held>()
  /** Numbers the chat took off, still showing until their items are open. */
  private val waiting = HashSet<Held>()

  // One client for one session: the platform forbids sharing it.
  private val client = object : EmbeddedPhotoPickerClient {
    override fun onSessionOpened(opened: EmbeddedPhotoPickerSession) {
      if (closed) {
        closeQuietly(opened)
        return
      }
      session = opened
      drawn = opened.surfacePackage
      attached()
      opened.notifyPhotoPickerExpanded(expanded)
      tellSize()
      showOrHide()
      opened.notifyVisibilityChanged(visible)
    }

    override fun onSessionError(cause: Throwable) {
      if (closed) return
      // The platform has torn the session down already.
      session = null
      host.unavailable(describe(cause))
    }

    override fun onUriPermissionGranted(uris: List<Uri>) {
      if (!closed) granted(uris)
    }

    override fun onUriPermissionRevoked(uris: List<Uri>) {
      if (closed) return
      val ids = uris.map { it.toString() }.filter { unpicked(it) }
      if (ids.isNotEmpty()) host.unpicked(ids)
    }

    override fun onSelectionComplete() {
      if (!closed) host.done()
    }
  }

  fun open(width: Int, height: Int, limit: Int, expanded: Boolean, visible: Boolean) {
    this.width = width
    this.height = height
    this.expanded = expanded
    this.visible = visible
    try {
      @Suppress("DEPRECATION")
      val token = surface.hostToken
      if (token == null) {
        host.unavailable("no-host-token")
        return
      }
      val features = EmbeddedPhotoPickerFeatureInfo.Builder()
        .setMaxSelectionLimit(limit.coerceIn(1, MediaStore.getPickImagesMaxLimit()))
        .setMimeTypes(listOf("image/*", "video/*"))
        .setOrderedSelection(true)
        .setThemeNightMode(Configuration.UI_MODE_NIGHT_YES)
        .build()
      toldWidth = width
      toldHeight = height
      EmbeddedPhotoPickerProviderFactory.create(context).openSession(
        token,
        surface.display?.displayId ?: Display.DEFAULT_DISPLAY,
        width,
        height,
        features,
        { task -> main.post(task) },
        client
      )
    } catch (error: Throwable) {
      host.unavailable(describe(error))
    }
  }

  override fun resize(width: Int, height: Int) {
    this.width = width
    this.height = height
    tellSize()
  }

  private fun tellSize() {
    val session = session ?: return
    if (width == toldWidth && height == toldHeight) return
    toldWidth = width
    toldHeight = height
    session.notifyResized(width, height)
  }

  override fun setExpanded(expanded: Boolean) {
    if (this.expanded == expanded) return
    this.expanded = expanded
    session?.notifyPhotoPickerExpanded(expanded)
  }

  override fun setVisible(visible: Boolean) {
    if (this.visible == visible) return
    this.visible = visible
    showOrHide()
    session?.notifyVisibilityChanged(visible)
  }

  // The surface is above the window, so it is hidden whenever the library
  // isn't on the screen, and until there is a picker to draw on it.
  private fun showOrHide() {
    surface.visibility = if (visible && session != null && !closed) View.VISIBLE else View.INVISIBLE
  }

  // A surface owns the package it is given and lets go of it on leaving its
  // window, as it does when a screen is pushed over the chat. Given the
  // session's own, the library was blank from then on.
  override fun attached() {
    val drawn = drawn ?: return
    surface.setChildSurfacePackage(SurfaceControlViewHost.SurfacePackage(drawn))
  }

  override fun configurationChanged(configuration: Configuration) {
    session?.notifyConfigurationChanged(configuration)
  }

  /**
   * Takes the numbers off and stops no file. The picker answers with
   * onUriPermissionRevoked, which finds these no longer held and says nothing.
   */
  override fun deselect(ids: List<String>) {
    val open = ArrayList<Uri>()
    for (id in ids) {
      val item = held.remove(id) ?: continue
      if (item.opened) open.add(item.load.source) else waiting.add(item)
    }
    revoke(open)
  }

  private fun revoke(uris: List<Uri>) {
    val session = session
    if (uris.isEmpty() || session == null || closed) return
    try {
      session.requestRevokeUriPermission(uris)
    } catch (error: RuntimeException) {
      // The picker's process died: its selection went with it.
    }
  }

  override fun close() {
    if (closed) return
    closed = true
    // Closing takes back no grant, so the files on their way still come.
    held.clear()
    waiting.clear()
    session?.let { closeQuietly(it) }
    session = null
    drawn?.release()
    drawn = null
    showOrHide()
    // Closing the session lets go of what it drew. Taking the package off
    // the surface as well is Android 16's.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA) {
      surface.clearChildSurfacePackage()
    }
  }

  private fun closeQuietly(session: EmbeddedPhotoPickerSession) {
    try {
      session.close()
    } catch (error: RuntimeException) {
      // The picker's process is gone, and the session with it.
    }
  }

  /**
   * The member took a number off. True when the chat should hear of it: not
   * for one the chat took off itself, whose file may be in a sent message.
   */
  private fun unpicked(id: String): Boolean {
    val item = held.remove(id)
    if (item == null) {
      waiting.removeAll { it.load.id == id }
      return false
    }
    // Its file isn't stopped here: the chat drops it when it hears this.
    item.load.unpicked = true
    return true
  }

  private fun granted(uris: List<Uri>) {
    val items = uris.filter { !held.containsKey(it.toString()) }.map { Held(load(it)) }
    if (items.isEmpty()) return
    for (item in items) held[item.load.id] = item
    // The bar draws its tiles from this, before any file is read.
    host.picked(items.map { it.load.event })
    for (item in items) {
      LibraryLoads.start(context.contentResolver, item.load) {
        item.opened = true
        if (waiting.remove(item)) revoke(listOf(item.load.source))
      }
    }
  }

  private fun load(uri: Uri): LibraryLoads.Load {
    val resolver = context.contentResolver
    var mimeType: String? = null
    var name: String? = null
    try {
      mimeType = resolver.getType(uri)
      resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst() && !cursor.isNull(0)) name = cursor.getString(0)
      }
    } catch (error: RuntimeException) {
      // Unpicked already, or the library can't say. The copy reports which.
    }
    val isVideo = mimeType?.startsWith("video/") == true
    val known = mimeType?.takeIf { it.startsWith("image/") || it.startsWith("video/") }
      ?: if (isVideo) "video/mp4" else "image/jpeg"
    var extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(known)?.lowercase()
      ?: name?.substringAfterLast('.', "")?.lowercase()?.takeIf { it.isNotEmpty() && it.length <= 5 }
      ?: if (isVideo) "mp4" else "jpg"
    if (extension == "jpeg") extension = "jpg"
    val destination = File(directory, "${UUID.randomUUID()}.$extension")
    val id = uri.toString()
    val event = mapOf<String, Any>(
      "id" to id,
      "kind" to if (isVideo) "video" else "photo",
      "uri" to Uri.fromFile(destination).toString(),
      "fileName" to (name?.takeIf { it.isNotBlank() } ?: "${if (isVideo) "video" else "photo"}.$extension"),
      "mimeType" to known
    )
    return LibraryLoads.Load(id, uri, isVideo, destination, event)
  }

  /** The error's class and message, for analytics. Neither holds a member's data. */
  private fun describe(error: Throwable): String =
    listOfNotNull(error.javaClass.name, error.message).joinToString(": ").take(300)
}
