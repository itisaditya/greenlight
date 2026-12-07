#!/bin/bash
# Builds the Firefox (Android + desktop) version from the same code: firefox/greenlight.xpi
set -e
cd "$(dirname "$0")"
mkdir -p build-ff
cp extension/engine.js extension/modes.js extension/content.js extension/floatbar.js extension/content.css build-ff/
cat > build-ff/manifest.json <<'JSON'
{
  "manifest_version": 2,
  "name": "Greenlight",
  "version": "0.5.0",
  "description": "Know before you scroll. Traffic signals for LinkedIn, YouTube Shorts, Reddit and X.",
  "browser_specific_settings": { "gecko": { "id": "greenlight@aditya.local", "strict_min_version": "115.0" }, "gecko_android": {} },
  "permissions": ["storage"],
  "content_scripts": [{
    "matches": ["*://*.linkedin.com/*", "*://*.youtube.com/*", "*://*.reddit.com/*", "*://*.x.com/*", "*://*.twitter.com/*"],
    "js": ["engine.js", "modes.js", "content.js", "floatbar.js"],
    "css": ["content.css"],
    "run_at": "document_idle"
  }]
}
JSON
mkdir -p firefox
TMP=$(mktemp -d)
(cd build-ff && zip -qr "$TMP/g.xpi" .) && cp "$TMP/g.xpi" firefox/greenlight.xpi
echo "built firefox/greenlight.xpi"
