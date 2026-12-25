import ExpoModulesCore
import UIKit

private weak var found: UIResponder?

extension UIResponder {
  @objc fileprivate func proofFind(_ sender: Any?) { found = self }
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

    AsyncFunction("accept") { () -> String? in
      guard let field = self.current() else { return nil }
      field.inputDelegate?.selectionWillChange(field)
      field.inputDelegate?.selectionDidChange(field)
      return self.words(field)
    }.runOnQueue(.main)

    AsyncFunction("reload") { () -> String? in
      guard let field = self.current() else { return nil }
      field.reloadInputViews()
      return self.words(field)
    }.runOnQueue(.main)
  }
}
