---
name: create-apk
description: Build the Android APK of Dragon's Reckoning. Use only when the user explicitly asks to create or build the APK; they do that on the PC that has the Android builder. Never use it because a feature is finished.
---

# Create the APK

The user says "create the apk" only on the PC with Android Studio, so run the whole job there: get the latest game, sync, build. The synced files (`www/`, `android/app/src/main/assets/public`) are ignored by git, so a sync done on another PC never arrives here. Always sync on the PC that builds.

Commands are for Git Bash, from the repo root.

## 1. Check this is the builder PC

```bash
export JAVA_HOME="${JAVA_HOME:-C:/Program Files/Android/Android Studio/jbr}"
"$JAVA_HOME/bin/java" -version
ls "${ANDROID_HOME:-$LOCALAPPDATA/Android/Sdk}/platforms"; cat android/local.properties
```

Android Studio may be installed elsewhere, so look before giving up. If Java or the SDK is really missing, this is not the builder PC: stop, say so, and do not sync, build or install Android tools.

The project needs SDK Platform 36 and Build-Tools 35. `android/local.properties` holds this PC's SDK path (`sdk.dir=C:/Users/<name>/AppData/Local/Android/Sdk`, forward slashes). It is not in git, so create it if neither it nor `ANDROID_HOME` exists.

## 2. Get the latest game

```bash
git status -sb
git pull --ff-only
git log -1 --oneline
```

If there are uncommitted changes or the pull is refused, do not stash, reset or merge. Tell the user and ask whether to build what is here. Work not pushed from the other PC will be missing, so name the commit being built.

## 3. Test, sync, build

```bash
npm install
npm test
npm run android:sync
cd android && ./gradlew assembleDebug
```

Stop at the first failure and report it. Allow up to 10 minutes for Gradle; the first run downloads a lot. Do not change Gradle, SDK or plugin versions to get past an error without asking: the wrapper is on 9.1.0 because Android Studio's Java 25 needs it.

## 4. Check and report

```bash
ls -la android/app/build/outputs/apk/debug/app-debug.apk
unzip -l android/app/build/outputs/apk/debug/app-debug.apk | grep assets/public/js/maps
```

The APK must be newly written and contain a file for every map in `js/maps/`. Tell the user the full path, the size and the commit it was built from. To install, they copy it to the phone and allow installs from that source. It is a debug build, not for the Play Store.

If Android refuses to update an installed copy because the signature differs, that copy was built on another PC. Uninstalling it fixes this but erases the save, so warn first.
