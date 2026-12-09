#!/usr/bin/env python3
"""Decrypt a one-time encrypted bundle inside the server; never print its keys."""
import argparse
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import stat
import subprocess
import sys


def run_openssl(args, data=None):
    result = subprocess.run(["openssl", *args], input=data, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, timeout=15, check=False)
    if result.returncode:
        raise ValueError("Invalid encrypted bundle")
    return result.stdout


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    root = Path.home() / ".config" / "cybersecurity-monitor"
    key = root / "transfer" / "private.pem"
    info = key.lstat()
    if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.getuid():
        raise ValueError("Invalid private-key permissions")
    envelope = json.loads(sys.stdin.buffer.read(4097))
    public_der = run_openssl(["pkey", "-in", str(key), "-pubout", "-outform", "DER"])
    if envelope.get("version") != 1 or envelope.get("fingerprint") != hashlib.sha256(public_der).hexdigest():
        raise ValueError("Wrong destination")
    ciphertext = base64.b64decode(envelope["ciphertext"], validate=True)
    if len(ciphertext) != 384:
        raise ValueError("Wrong bundle size")
    raw = run_openssl(["pkeyutl", "-decrypt", "-inkey", str(key),
                       "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256"], ciphertext)
    payload = json.loads(raw)
    del raw
    if set(payload) != {"purpose", "test", "appKey", "appSecret"} or payload["purpose"] != "kiwoom-quote-setup-v1":
        raise ValueError("Wrong payload")
    if payload["test"] is not args.dry_run:
        raise ValueError("Test/production mismatch")
    if args.dry_run:
        if payload["appKey"] != "connection-test-key" or payload["appSecret"] != "connection-test-secret":
            raise ValueError("Unexpected test data")
        print("TRANSFER_DRY_RUN_OK: decrypt verified; no credentials written.")
        return 0
    setup_path = Path(__file__).with_name("setup-kiwoom-keys.py")
    spec = importlib.util.spec_from_file_location("key_setup", setup_path)
    setup = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(setup)
    env_file = setup.save_credentials(root, payload["appKey"], payload["appSecret"])
    del payload
    key.unlink()  # One-time transfer key; existing Kiwoom keys are not changed.
    print("CREDENTIALS_SAVED_PRIVATELY")
    result = subprocess.run(["/usr/local/bin/node", f"--env-file={env_file}",
                             "scripts/check-kiwoom.mjs", "--stream"],
                            cwd=Path(__file__).resolve().parent.parent, timeout=120, check=False)
    return result.returncode


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception:
        print("Import/check failed. No secret values were printed; no existing credentials were overwritten.")
        raise SystemExit(1)
