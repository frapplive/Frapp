package live.frapp.photopicker

import android.os.Build
import android.os.ext.SdkExtensions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The phone's photo library drawn inside a Frapp screen (#9544), where the
 * keyboard stands in a chat.
 *
 * Android's embedded photo picker runs in the system's process and hands over
 * only what the member taps, so the app holds no storage permission for it.
 * It came with Android 16 and reaches Android 14 and 15 through SDK extension
 * 15, a Google Play system update, so whether a phone has it is asked of the
 * phone at run time. A phone without it, or whose picker failed once this
 * run, answers false and the chat falls back to the full-screen picker.
 *
 * The view says what was tapped. Each picked file is told of here, as a
 * module event, because it may land after the view has gone ([LibraryLoads]).
 *
 * Read by `apps/mobile/modules/photo-picker/index.tsx`.
 */
class FrappPhotoPickerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FrappPhotoPicker")

    Function("isInlineAvailable") {
      !failedThisRun &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE &&
        SdkExtensions.getExtensionVersion(Build.VERSION_CODES.UPSIDE_DOWN_CAKE) >= 15
    }

    Events(LibraryLoads.READY_EVENT, LibraryLoads.FAIL_EVENT)

    OnCreate {
      LibraryLoads.sink = { name, body -> this@FrappPhotoPickerModule.sendEvent(name, body) }
    }

    OnDestroy {
      LibraryLoads.sink = null
    }

    Function("dropFile") { uri: String ->
      LibraryLoads.drop(uri)
    }

    View(FrappPhotoPickerView::class) {
      Events("onPick", "onUnpick", "onDone", "onUnavailable")

      Prop("limit") { view: FrappPhotoPickerView, limit: Int? ->
        view.limit = limit ?: 1
      }

      Prop("expanded") { view: FrappPhotoPickerView, expanded: Boolean? ->
        view.expanded = expanded ?: false
      }

      Prop("shown") { view: FrappPhotoPickerView, shown: Boolean? ->
        view.shown = shown ?: true
      }

      OnViewDestroys { view: FrappPhotoPickerView ->
        view.destroy()
      }

      AsyncFunction("deselect") { view: FrappPhotoPickerView, ids: List<String> ->
        view.deselect(ids)
      }
    }
  }

  companion object {
    /** Set when the system's picker could not be shown; it stays for the run. */
    @Volatile
    var failedThisRun = false
  }
}
