# Draft cask. Not submitted to homebrew-cask.
# The app is sealed and not notarized. Homebrew's review may reject it.
cask "gitswitch" do
  version "0.2.4"
  sha256 "ee2cd7787600cea47842f3fe168bdcb4ccb0424b205ffcdbd4b36f6d51eff83a"

  url "https://github.com/Kshitijkb28/GitSwitch/releases/download/v#{version}/GitSwitch_#{version}_universal.dmg"
  name "GitSwitch"
  desc "Switch git identities automatically, per folder"
  homepage "https://github.com/Kshitijkb28/GitSwitch"

  # Project licence is MIT (LICENSE at the repository root).
  # This cask has not been submitted. Unsigned and unnotarized builds may be rejected.

  app "GitSwitch.app"

  caveats <<~EOS
    GitSwitch is sealed but not notarized. On macOS 15 and later, open it
    once, then allow it from System Settings → Privacy & Security.
    This cask has not been submitted.
  EOS

  zap trash: [
    "~/Library/Application Support/com.gitswitch.app",
  ]
end
