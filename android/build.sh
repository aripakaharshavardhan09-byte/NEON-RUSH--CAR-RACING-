#!/bin/bash
set -eu
cd "$(dirname "$0")"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mkdir "$out/classes"
java -jar "$ECJ" -nowarn -1.8 -proc:none -bootclasspath "$PLATFORM:$BT/core-lambda-stubs.jar" -d "$out/classes" Arena.java
"$BT/d8" --min-api 26 --lib "$PLATFORM" --output "$out" "$out"/classes/in/neonrush/arena/*.class
"$BT/aapt" package -f -M AndroidManifest.xml -I "$PLATFORM" -F "$out/base.apk"
(cd "$out" && zip -q base.apk classes.dex)
"$BT/zipalign" 4 "$out/base.apk" "$out/aligned.apk"
keytool -genkeypair -alias demo -keystore "$out/debug.jks" -storepass android -keypass android -keyalg RSA -validity 365 -dname CN=Demo
"$BT/apksigner" sign --ks "$out/debug.jks" --ks-pass pass:android --out NeonRush.apk "$out/aligned.apk"
"$BT/apksigner" verify --verbose NeonRush.apk
