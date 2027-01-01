# ToolPool for iPhone

ToolPool ("Good neighbours. Great tools.") is a React Native / Expo iPhone app for cataloguing your tools with photos and keeping track of who borrows them. **Everything is stored on the phone only** (in the app's documents folder) and is kept when the app is updated. There are no accounts, servers, ads or tracking. Deleting the app, or "Erase all my data" in My Circle, erases everything.

## Try it on an iPhone

1. Install **Expo Go** from the iPhone App Store. It is a free development preview app, not the finished ToolPool app.
2. Connect your iPhone and this PC to the same Wi-Fi network. VPNs or restrictive networks may prevent the connection.
3. Open a terminal in this folder and run `npm install` if dependencies are not already installed.
4. Run `npx expo start --lan`, leave the terminal open, then scan the displayed QR code with the iPhone Camera. Open the link in Expo Go.
5. To stop the preview, press Ctrl+C in the terminal.

Expo Go and this project's Expo SDK must be compatible. On Windows, an iOS Simulator is not available; testing on a physical iPhone requires Expo Go and network access. No Mac is required for this initial preview. Native iOS builds and App Store submission may require a Mac or an approved cloud build service, Apple developer setup, and potentially fees.

## What the app does

On first launch the app asks for your first name and starts empty.

- **Explore / My Tools:** search and filter your shed by category or where it is kept; add, edit and delete tools.
- **Add Tool:** start with up to 6 photos (camera or library; JPEG/PNG/WebP/HEIC/GIF up to 5 MB each), then the details. Each tool is kept at one of your locations.
- **Several tools in one photo:** on the photo step choose "Several tools in one photo", drag a box around each tool (up to 10), name them, and each becomes its own tool with its own cropped photo. The cropping happens on the phone with `expo-image-manipulator`; nothing is sent anywhere.
- **Locations:** area names only (for example Mississauga or Blue Mountain). Street addresses and postal codes are rejected. A location cannot be removed while a tool is kept there.
- **Lending:** open a tool and use "Lend this tool" to record the borrower and pickup and return dates (`YYYY-MM-DD`). A loan that starts today is "on loan"; a later one is "booked". Overlapping dates for the same tool are refused. Mark loans picked up or returned; overdue loans are highlighted. No reminders or messages are sent.
- **My Circle:** invite someone by email or text (the app opens Mail or Messages with the invitation filled in and you press send; the app itself sends nothing and the contact stays on the phone), add people to your circle so you can pick them when lending, and erase all data.

Data saved by earlier test builds that opened with fictional neighbours is cleaned up automatically on update (only the phone owner's own tools and locations are kept).

Sharing a shed between different people's phones needs accounts and a server, which are not part of this app.

Run `npm run typecheck`, `npm test` (rules, Node.js 22.18 or newer) and `npm run test:ui` (screens, Jest) to check the code. Use a supported stable Node.js release; prerelease versions may not be supported by Expo.

## Optional review sharing

Off by default. If a person turns on "Share new tools with ToolPool for review" (welcome screen or My Circle), each new tool is sent to a small review server in [server/](server) (Azure App Service plus Blob Storage). The owner reviews them at `/review` (password protected).

- The server needs three settings, none of which belong in git: `STORAGE_CONNECTION`, `APP_KEY`, `REVIEW_PASSWORD`. The local copies live in `ToolPool-keys\SERVER-INFO.txt`.
- The iPhone build reads the same key from `EXPO_PUBLIC_TOOLPOOL_KEY` at build time (`export EXPO_PUBLIC_TOOLPOOL_KEY=...` before `expo prebuild`). Without it the app never sends anything.
- Deploy: `cd server; npm install --omit=dev`, zip the folder, then `az webapp deploy -g toolpool-rg -n toolpool-api-b416 --src-path server.zip --type zip`. Keep `SCM_DO_BUILD_DURING_DEPLOYMENT=false`.

## Android APK

The same code builds for Android (package `com.robbraine.toolpool`). On Windows, build from a short folder such as `C:\t`, because the C++ build fails on paths over 260 characters. The steps used:

1. Use Node 22 (the pre-release Node 27 breaks the icon tool), JDK 21, JDK 17 for Gradle toolchains, and the Android SDK.
2. `npx expo prebuild --platform android --clean`, then add `externalNativeBuild { cmake { buildStagingDirectory = file("C:/c") } }` inside `android { }` in `android/app/build.gradle`.
3. `gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a`.
4. `zipalign`, then `apksigner sign` with the release key kept outside the project (`C:\Users\robbraine\ToolPool-keys`). Keep that key: updates must be signed with the same one. Raise `android.versionCode` in `app.json` for every new APK.

To install the APK, a phone must allow installing apps from the source it came from (Settings, Security, Install unknown apps).

## Xcode and App Store

On a Mac, `npx expo prebuild --platform ios` generates the native project in `ios/` (open `ios/ToolPool.xcworkspace` in Xcode). Edit the app's screens in `App.tsx`, `rules.ts` and `storage.ts`; use Xcode for native settings, signing and App Store builds. The bundle identifier is `com.robbraine.toolpool`. Every TestFlight or App Store upload needs a higher `ios.buildNumber` in `app.json`. The public privacy policy and support pages live in `site/`.
