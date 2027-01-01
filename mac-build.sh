#!/bin/bash
# Builds, signs and uploads ToolPool to App Store Connect from the MacinCloud Mac.
# Run inside ~/ToolPool/ToolPool-iPhone:  bash mac-build.sh <build number> <review key>
# The review key is passed in, never stored in the repository.
set -e
N="$1"
export EXPO_PUBLIC_TOOLPOOL_KEY="$2"
export npm_config_allow_remote=all
L=~/ToolPool
grep -n '"buildNumber"' app.json
npm install --legacy-peer-deps > "$L/npm$N.log" 2>&1 && echo NPM-OK
npm test 2>&1 | grep -E 'tests|pass|fail' || true
npx expo prebuild --platform ios --clean > "$L/prebuild$N.log" 2>&1 && echo PREBUILD-OK
rm -rf "$L/build/ToolPool.xcarchive" "$L/export"
xcodebuild -workspace ios/ToolPool.xcworkspace -scheme ToolPool -configuration Release -destination 'generic/platform=iOS' -archivePath "$L/build/ToolPool.xcarchive" -derivedDataPath "$L/derived-ios" CODE_SIGNING_ALLOWED=NO archive > "$L/archive$N.log" 2>&1 && echo ARCHIVE$N-OK
xcodebuild -exportArchive -archivePath "$L/build/ToolPool.xcarchive" -exportOptionsPlist "$L/export.plist" -exportPath "$L/export" -allowProvisioningUpdates > "$L/export$N.log" 2>&1 && echo EXPORT$N-OK
grep -E 'Uploaded|EXPORT (SUCCEEDED|FAILED)' "$L/export$N.log" || true
echo CHAIN-FINISHED
