Pod::Spec.new do |s|
  s.name = 'FrappKeyboard'
  s.version = '1.0.0'
  s.summary = 'Proof'
  s.description = 'Proof'
  s.license = 'UNLICENSED'
  s.author = 'Frapp'
  s.homepage = 'https://frapp.live'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
