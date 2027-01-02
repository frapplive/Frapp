Pod::Spec.new do |s|
  s.name           = 'FrappPhotoPicker'
  s.version        = '1.0.0'
  s.summary        = "The phone's photo library inside a Frapp screen"
  s.description    = "PHPickerViewController as a child view controller, for the chat composer's library."
  s.author         = 'Frapp'
  s.homepage       = 'https://frapp.live'
  # The app's own floor. The picker's inline behaviour is iOS 17's, and every
  # such call sits behind an availability check.
  s.platforms      = { :ios => '16.4' }
  # Swift 5 mode, as Expo's own picker module builds in.
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
