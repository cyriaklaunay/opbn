#!/usr/bin/env python3
"""
Patches the OPYonkoCombat APK to redirect server connections to a custom server.

Modifies the resources.arsc binary to replace morlia.com domains with the
custom server address, and injects a config override in the assets.
"""
import sys
import os
import shutil
import zipfile
import tempfile
import subprocess

def patch_binary(data, old_bytes, new_bytes):
    """Replace bytes in binary data, padding with null bytes if new is shorter."""
    count = 0
    result = bytearray(data)
    idx = 0
    while True:
        idx = result.find(old_bytes, idx)
        if idx == -1:
            break
        padded = new_bytes + b'\x00' * (len(old_bytes) - len(new_bytes))
        result[idx:idx + len(old_bytes)] = padded[:len(old_bytes)]
        idx += len(old_bytes)
        count += 1
    return bytes(result), count

def main():
    if len(sys.argv) < 3:
        print("Usage: python3 patch-apk.py <input.apk> <server_host:port>")
        print("Example: python3 patch-apk.py OPYonkoCombat.apk 192.168.1.100:8080")
        sys.exit(1)

    apk_path = sys.argv[1]
    server_addr = sys.argv[2]
    output_path = sys.argv[3] if len(sys.argv) > 3 else f"patched_{os.path.basename(apk_path)}"

    if not os.path.exists(apk_path):
        print(f"Error: {apk_path} not found")
        sys.exit(1)

    server_url = f"http://{server_addr}"

    replacements = [
        (b"graph.morlia.com", server_addr.split(':')[0].encode()),
        (b"hzcdn.morlia.com", server_addr.split(':')[0].encode()),
        (b"ad.morlia.com", server_addr.split(':')[0].encode()),
        (
            b"http://hzcdn.morlia.com/res/moya_sh_android/zs5_ou/config/version_config.json",
            f"{server_url}/version_config.json".encode()
        ),
    ]

    work_dir = tempfile.mkdtemp()
    try:
        print(f"[1/6] Extracting APK...")
        extract_dir = os.path.join(work_dir, "extracted")
        with zipfile.ZipFile(apk_path, 'r') as zf:
            zf.extractall(extract_dir)

        print(f"[2/6] Patching resources.arsc...")
        arsc_path = os.path.join(extract_dir, "resources.arsc")
        with open(arsc_path, "rb") as f:
            arsc_data = f.read()

        total_patches = 0
        for old, new in replacements:
            arsc_data, count = patch_binary(arsc_data, old, new)
            if count > 0:
                print(f"  Replaced {count}x: {old.decode(errors='replace')} -> {new.decode(errors='replace')}")
                total_patches += count

        with open(arsc_path, "wb") as f:
            f.write(arsc_data)

        print(f"[3/6] Patching DEX classes...")
        dex_path = os.path.join(extract_dir, "classes.dex")
        with open(dex_path, "rb") as f:
            dex_data = f.read()

        for old, new in replacements:
            dex_data, count = patch_binary(dex_data, old, new)
            if count > 0:
                print(f"  Replaced {count}x: {old.decode(errors='replace')} -> {new.decode(errors='replace')}")
                total_patches += count

        with open(dex_path, "wb") as f:
            f.write(dex_data)

        print(f"[4/6] Injecting server config override...")
        config_dir = os.path.join(extract_dir, "assets", "config_override")
        os.makedirs(config_dir, exist_ok=True)

        config = {
            "LC_URL_ADREE_Key": f"{server_url}/version_config.json",
            "formalapp": "1.0.0",
            "Ver": "1.0.0",
            "forceResVer": "1.0.0",
            "channelUrl": server_url
        }
        import json
        with open(os.path.join(config_dir, "server_config.json"), "w") as f:
            json.dump(config, f)

        print(f"[5/6] Rebuilding APK...")
        with zipfile.ZipFile(output_path, 'w', zipfile.ZIP_DEFLATED) as zf:
            for root, dirs, files in os.walk(extract_dir):
                for file in files:
                    file_path = os.path.join(root, file)
                    arcname = os.path.relpath(file_path, extract_dir)
                    compression = zipfile.ZIP_STORED if file.endswith(('.so', '.bytes', '.arsc')) else zipfile.ZIP_DEFLATED
                    zf.write(file_path, arcname, compress_type=compression)

        print(f"[6/6] Signing APK...")
        keystore = os.path.join(work_dir, "debug.keystore")
        subprocess.run([
            "keytool", "-genkey", "-v",
            "-keystore", keystore,
            "-storepass", "android",
            "-alias", "androiddebugkey",
            "-keypass", "android",
            "-keyalg", "RSA",
            "-keysize", "2048",
            "-validity", "10000",
            "-dname", "CN=OPBN,OU=Private,O=Server,L=FR,S=FR,C=FR"
        ], capture_output=True)

        result = subprocess.run([
            "jarsigner",
            "-keystore", keystore,
            "-storepass", "android",
            "-keypass", "android",
            output_path,
            "androiddebugkey"
        ], capture_output=True, text=True)

        if result.returncode == 0:
            print("  APK signed successfully")
        else:
            print(f"  Warning: Signing failed: {result.stderr}")
            print("  You may need to sign the APK manually")

        print(f"\nDone! Total patches applied: {total_patches}")
        print(f"Output: {output_path}")
        print(f"Server: {server_url}")
        print(f"\nNext steps:")
        print(f"  1. Start the server: cd server && npm start")
        print(f"  2. Install the patched APK on your device")
        print(f"  3. Make sure your device can reach {server_addr}")

    finally:
        shutil.rmtree(work_dir)

if __name__ == "__main__":
    main()
