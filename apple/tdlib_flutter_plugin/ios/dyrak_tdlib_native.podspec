Pod::Spec.new do |s|
  s.name             = 'dyrak_tdlib_native'
  s.version          = '0.0.1'
  s.summary          = 'Official pinned TDLib C JSON ABI for iOS'
  s.description      = 'Locally source-built and verified XCFramework. No binary checked into Git.'
  s.homepage         = 'https://github.com/biramentv-ux/dyrakDGram'
  s.license          = { :type => 'BSL-1.0', :file => 'TDLIB_LICENSE_1_0.txt' }
  s.author           = { 'DyrakArmy contributors' => 'contributors@invalid.example' }
  s.source           = { :path => '.' }
  s.source_files     = 'Classes/**/*.swift'
  s.vendored_frameworks = 'Frameworks/libtdjson.xcframework'
  s.dependency 'Flutter'
  s.platform = :ios, '13.0'
  s.swift_version = '5.0'
end
