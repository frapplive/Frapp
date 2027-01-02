import ExpoModulesCore
import Photos
import PhotosUI
import UIKit

/**
 The system's photo picker as a child view controller that fills this view.

 One picker for the life of the view. It is never rebuilt while it shows, and
 nothing here fades it: the picker draws in another process and stops taking
 touches at any opacity below 1. The view has no size or motion of its own;
 React sizes it and the picker follows.

 With continuous selection the delegate is told the whole selection on every
 tap. That is compared with the selection held here by asset identifier, so a
 repeat, or an echo of a deselect asked from JavaScript, changes nothing.

 The view says what is tapped and starts each file on its way. The file is
 `LibraryLoads`' from there, which outlives the view.
 */
final class FrappPhotoPickerView: ExpoView, PHPickerViewControllerDelegate {
  let onPick = EventDispatcher()
  let onUnpick = EventDispatcher()
  let onUnavailable = EventDispatcher()

  var limit = 1
  var expanded = false

  private var picker: PHPickerViewController?
  /// What the picker was last told, to send it only a change.
  private var toldLimit = 1
  private var toldExpanded = false
  /// The library's selection in tap order.
  private var selected: [String] = []

  // MARK: - Where the picker lives

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      embed()
    }
  }

  // A screen pushed over this one takes the view out of its window and keeps
  // it in its superview, and the picker stays as it is for the way back.
  // Leaving the superview is React taking the view down.
  override func didMoveToSuperview() {
    super.didMoveToSuperview()
    if superview == nil, let picker, picker.parent != nil {
      picker.willMove(toParent: nil)
      picker.removeFromParent()
    }
  }

  // The picker is given its new size here and not by autoresizing, which is
  // sooner: it has to be told of its bars first (`applyProps`). Made smaller
  // first, it kept the room of the bars it no longer showed while its
  // first-time note was up, an empty band over the photos.
  override func layoutSubviews() {
    super.layoutSubviews()
    picker?.view.frame = bounds
  }

  private func embed() {
    guard #available(iOS 17.0, *) else {
      onUnavailable(["reason": "ios-before-17"])
      return
    }
    guard let parent = nearestViewController() else {
      onUnavailable(["reason": "no-view-controller"])
      return
    }
    let picker = self.picker ?? makePicker()
    self.picker = picker
    if picker.parent === parent {
      return
    }
    if picker.parent != nil {
      picker.willMove(toParent: nil)
      picker.removeFromParent()
    }
    parent.addChild(picker)
    if picker.view.superview !== self {
      picker.view.frame = bounds
      picker.view.autoresizingMask = []
      addSubview(picker.view)
    }
    picker.didMove(toParent: parent)
  }

  private func nearestViewController() -> UIViewController? {
    var responder = next
    while let current = responder {
      if let controller = current as? UIViewController {
        return controller
      }
      responder = current.next
    }
    return nil
  }

  @available(iOS 17.0, *)
  private func makePicker() -> PHPickerViewController {
    // With the shared library the results carry asset identifiers, which
    // deselecting from JavaScript needs. It asks for no photo access.
    var configuration = PHPickerConfiguration(photoLibrary: .shared())
    configuration.filter = .any(of: [.images, .videos])
    configuration.selection = .continuousAndOrdered
    configuration.selectionLimit = allowed()
    // The asset as it is stored, with no transcoding on the way out.
    configuration.preferredAssetRepresentationMode = .current
    // The bar shows what is picked and sends it, so not the picker's own
    // tray and Add button. Search and collections stay for when it is pulled up.
    configuration.disabledCapabilities = [.stagingArea, .selectionActions]
    configuration.edgesWithoutContentMargins = edges()
    toldLimit = allowed()
    toldExpanded = expanded

    let picker = PHPickerViewController(configuration: configuration)
    picker.delegate = self
    picker.overrideUserInterfaceStyle = .dark
    return picker
  }

  // MARK: - Props

  /// Never 0, which the picker reads as no limit.
  private func allowed() -> Int {
    return max(1, limit)
  }

  /// Standing where the keyboard stood it shows neither of its bars. Pulled
  /// up it shows both: the Photos and Collections switch, and search.
  private func edges() -> NSDirectionalRectEdge {
    return expanded ? [] : .all
  }

  func applyProps() {
    guard #available(iOS 17.0, *), let picker else {
      return
    }
    let collapsing = toldExpanded && !expanded
    if allowed() != toldLimit || expanded != toldExpanded {
      var update = PHPickerConfiguration.Update()
      if allowed() != toldLimit {
        update.selectionLimit = allowed()
      }
      if expanded != toldExpanded {
        update.edgesWithoutContentMargins = edges()
      }
      picker.updatePicker(using: update)
      toldLimit = allowed()
      toldExpanded = expanded
    }
    if collapsing {
      picker.scrollToInitialPosition()
    }
  }

  // MARK: - From JavaScript

  /// Takes the numbers off and stops no file: what was picked may be in a
  /// message already sent. The delegate may or may not be told of it, and
  /// either way finds nothing changed.
  func deselect(_ ids: [String]) {
    let dropped = Set(ids)
    selected.removeAll { dropped.contains($0) }
    picker?.deselectAssets(withIdentifiers: ids)
  }

  // MARK: - PHPickerViewControllerDelegate

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    var now: [String] = []
    var providers: [String: NSItemProvider] = [:]
    for result in results {
      guard let id = result.assetIdentifier, providers[id] == nil else {
        continue
      }
      now.append(id)
      providers[id] = result.itemProvider
    }
    let before = Set(selected)
    let kept = Set(now)
    let undone = selected.filter { !kept.contains($0) }
    selected = now

    // Its file is not stopped here: the chat drops it when it hears this.
    if !undone.isEmpty {
      onUnpick(["ids": undone])
    }

    let directory = libraryDirectory()
    var picks: [(LibraryPick, NSItemProvider)] = []
    for id in now where !before.contains(id) {
      if let provider = providers[id] {
        picks.append((LibraryPick(id: id, provider: provider, directory: directory), provider))
      }
    }
    if picks.isEmpty {
      return
    }
    // The bar draws its tiles from this, before any file is asked for.
    onPick(["picks": picks.map { $0.0.event }])
    for (pick, provider) in picks {
      LibraryLoads.shared.start(pick, from: provider)
    }
  }

  // MARK: - Files

  /// `photo-library` in the cache directory expo-file-system names.
  private func libraryDirectory() -> URL {
    let caches = appContext?.config.cacheDirectory
      ?? FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    return caches.appendingPathComponent("photo-library", isDirectory: true)
  }
}
