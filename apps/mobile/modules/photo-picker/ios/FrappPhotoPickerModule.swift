import ExpoModulesCore

/**
 The phone's photo library drawn inside a Frapp screen (#9544), where the
 keyboard stands in a chat.

 `PHPickerViewController` runs in the system's process and hands over only
 what the member taps, so the app never asks for photo access. Telling the
 app of each tap as it happens, the numbered badges and bars that can be
 taken away are iOS 17's, so `isInlineAvailable` answers false before it and
 the chat falls back to the full-screen picker.

 The view says what was tapped. Each picked file is told of here, as a module
 event, because it may land after the view has gone (`LibraryLoads`).

 Read by `apps/mobile/modules/photo-picker/index.tsx`.
 */
public final class FrappPhotoPickerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FrappPhotoPicker")

    Function("isInlineAvailable") { () -> Bool in
      if #available(iOS 17.0, *) {
        return true
      }
      return false
    }

    Events(LibraryLoads.readyEvent, LibraryLoads.failEvent)

    OnCreate {
      LibraryLoads.shared.tell { [weak self] name, body in
        self?.sendEvent(name, body)
      }
    }

    Function("dropFile") { (uri: String) in
      LibraryLoads.shared.drop(uri)
    }

    View(FrappPhotoPickerView.self) {
      Events("onPick", "onUnpick", "onUnavailable")

      Prop("limit") { (view: FrappPhotoPickerView, limit: Int?) in
        view.limit = limit ?? 1
      }

      Prop("expanded") { (view: FrappPhotoPickerView, expanded: Bool?) in
        view.expanded = expanded ?? false
      }

      OnViewDidUpdateProps { (view: FrappPhotoPickerView) in
        view.applyProps()
      }

      AsyncFunction("deselect") { (view: FrappPhotoPickerView, ids: [String]) in
        view.deselect(ids)
      }
    }
  }
}
