Pod::Spec.new do |s|
  s.name           = 'FrappChatVideo'
  s.version        = '1.0.0'
  s.summary        = 'Reads, shrinks and searches the videos chat sends'
  s.description    = 'Reads a picked video, re-encodes it smaller with none of its metadata, draws its first frame and searches its bytes.'
  s.license        = 'UNLICENSED'
  s.author         = 'Frapp'
  s.homepage       = 'https://frapp.live'
  s.platforms      = {
    :ios => '16.4'
  }
  # Swift 5 on purpose. ExpoModulesCore builds as Swift 6, where the reader and
  # writer this pod hands between queues would each need proving Sendable.
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end
