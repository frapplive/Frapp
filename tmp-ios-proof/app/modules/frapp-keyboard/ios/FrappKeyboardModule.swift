import ExpoModulesCore
import UIKit

private weak var found: UIResponder?

extension UIResponder {
  @objc fileprivate func proofFind(_ sender: Any?) { found = self }
}

/// What the main thread saw: touches as the app gets them and words as they
/// change, with the run loop's turn, in ms from the last touch that ended.
private var stamps: [(at: Double, turn: Int, what: String)] = []
private var turn = 0

extension UIApplication {
  @objc fileprivate func proofSendEvent(_ event: UIEvent) {
    for touch in event.allTouches ?? [] where event.type == .touches {
      let place = String(describing: type(of: touch.window ?? UIWindow()))
      if touch.phase == .began { stamps.append((CACurrentMediaTime(), turn, "down in \(place)")) }
      if touch.phase == .ended { stamps.append((CACurrentMediaTime(), turn, "up in \(place)")) }
    }
    self.proofSendEvent(event)
    if event.type == .touches, event.allTouches?.contains(where: { $0.phase == .ended }) == true {
      stamps.append((CACurrentMediaTime(), turn, "up handled"))
    }
  }
}

public final class FrappKeyboardModule: Module {
  private func current() -> (UIView & UITextInput)? {
    found = nil
    UIApplication.shared.sendAction(#selector(UIResponder.proofFind(_:)), to: nil, from: nil, for: nil)
    return found as? (UIView & UITextInput)
  }

  private func words(_ field: UITextInput) -> String {
    guard let all = field.textRange(from: field.beginningOfDocument, to: field.endOfDocument) else { return "" }
    return field.text(in: all) ?? ""
  }

  public func definition() -> ModuleDefinition {
    Name("FrappKeyboard")

    AsyncFunction("read") { () -> String? in
      self.current().map { self.words($0) }
    }.runOnQueue(.main)

    AsyncFunction("trace") { () -> [String] in
      let last = stamps.suffix(14)
      let zero = last.last(where: { $0.what.hasPrefix("up in") })?.at ?? last.first?.at ?? 0
      return last.map { String(format: "%.1fms #%d %@", ($0.at - zero) * 1000, $0.turn, $0.what) }
    }.runOnQueue(.main)

    OnCreate {
      DispatchQueue.main.async {
        if let from = class_getInstanceMethod(UIApplication.self, #selector(UIApplication.sendEvent(_:))),
          let to = class_getInstanceMethod(UIApplication.self, #selector(UIApplication.proofSendEvent(_:)))
        {
          method_exchangeImplementations(from, to)
        }
        CFRunLoopAddObserver(
          CFRunLoopGetMain(),
          CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.afterWaiting.rawValue, true, 0) { _, _ in turn += 1 },
          .commonModes)
        NotificationCenter.default.addObserver(
          forName: UITextView.textDidChangeNotification, object: nil, queue: nil
        ) { note in
          stamps.append((CACurrentMediaTime(), turn, "words \"\((note.object as? UITextView)?.text ?? "")\""))
        }
      }
    }
  }
}
