#!/bin/bash
set -e

APK_INPUT="${1:?Usage: patch-apk.sh <input.apk> <server_url> [output.apk]}"
SERVER_URL="${2:?Usage: patch-apk.sh <input.apk> <server_url> [output.apk]}"
APK_OUTPUT="${3:-patched_$(basename "$APK_INPUT")}"

WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

echo "[1/5] Extracting APK..."
cp "$APK_INPUT" "$WORK_DIR/original.apk"
cd "$WORK_DIR"
mkdir extracted
cd extracted
unzip -q ../original.apk

echo "[2/5] Patching LocalConfig.json in assets..."
if [ -f assets/bin/Data/data.unity3d ]; then
  echo "  Note: Main config is likely embedded in data.unity3d (Unity asset bundle)"
  echo "  Patching will target the runtime config file instead"
fi

echo "[3/5] Creating config override..."
mkdir -p assets/config_override
cat > assets/config_override/server_config.json << JSONEOF
{
  "LC_URL_ADREE_Key": "${SERVER_URL}/version_config.json",
  "formalapp": "1.0.0",
  "Ver": "1.0.0",
  "forceResVer": "1.0.0",
  "channelUrl": "${SERVER_URL}"
}
JSONEOF

echo "[4/5] Rebuilding APK..."
cd "$WORK_DIR"
cd extracted
zip -q -r "../$APK_OUTPUT" .
cd ..

echo "[5/5] Signing APK..."
if command -v apksigner &> /dev/null; then
  if [ ! -f debug.keystore ]; then
    keytool -genkey -v -keystore debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Debug, OU=Debug, O=Debug, L=Debug, S=Debug, C=US" 2>/dev/null
  fi
  apksigner sign --ks debug.keystore --ks-pass pass:android --ks-key-alias androiddebugkey --key-pass pass:android "$APK_OUTPUT"
elif command -v jarsigner &> /dev/null; then
  if [ ! -f debug.keystore ]; then
    keytool -genkey -v -keystore debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Debug, OU=Debug, O=Debug, L=Debug, S=Debug, C=US" 2>/dev/null
  fi
  jarsigner -keystore debug.keystore -storepass android -keypass android "$APK_OUTPUT" androiddebugkey
  zipalign -f 4 "$APK_OUTPUT" "${APK_OUTPUT}.aligned" 2>/dev/null && mv "${APK_OUTPUT}.aligned" "$APK_OUTPUT" || true
else
  echo "  Warning: No signing tool found. APK may need manual signing."
fi

cp "$APK_OUTPUT" "$OLDPWD/"
echo ""
echo "Done! Patched APK: $APK_OUTPUT"
echo "Server URL: $SERVER_URL"
