#!/usr/bin/env python3
"""Enter existing Kiwoom keys on the server TTY without echo or shell history."""
import getpass
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import warnings


def validate_key(value):
    value = value.strip().lstrip("\ufeff").strip()
    if not value or len(value) > 4096 or any(ord(c) < 33 or ord(c) > 126 for c in value):
        raise ValueError("Invalid key format. Paste only the key value, on one line.")
    return value


def save_credentials(root, app_key, app_secret):
    """Publish both keys together; refuse to overwrite any existing credentials."""
    app_key, app_secret = validate_key(app_key), validate_key(app_secret)
    root = Path(root)
    if root.is_symlink():
        raise ValueError("The private settings directory must not be a symlink.")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.stat().st_uid != os.getuid():
        raise ValueError("The private settings directory has a different owner.")
    root.chmod(0o700)
    destination = root / "credentials"
    if destination.exists() or destination.is_symlink():
        raise FileExistsError("Credentials already exist; no changes made.")
    staging = Path(tempfile.mkdtemp(prefix=".credentials-", dir=root))
    try:
        values = {
            "appkey": app_key,
            "appsecret": app_secret,
            "kiwoom.env": (
                "KIWOOM_MODE=real\n"
                f"KIWOOM_APP_KEY_FILE={destination / 'appkey'}\n"
                f"KIWOOM_APP_SECRET_FILE={destination / 'appsecret'}\n"
            ),
        }
        for name, value in values.items():
            fd = os.open(staging / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as out:
                out.write(value)
                out.flush()
                os.fsync(out.fileno())
        staging.rename(destination)
    finally:
        if staging.exists():
            shutil.rmtree(staging)
    return destination / "kiwoom.env"


def main():
    if os.name != "posix" or not sys.stdin.isatty():
        print("Run this script directly in the Linux server SSH terminal.")
        return 1
    warnings.simplefilter("error", getpass.GetPassWarning)
    os.umask(0o077)
    root = Path.home() / ".config" / "cybersecurity-monitor"
    if (root / "credentials").exists():
        print("Credentials already exist; no changes made.")
        return 1
    print("KIWOOM PRIVATE KEY SETUP")
    print("Paste each EXISTING key, then press Enter. Characters stay invisible.")
    print("Keys are saved only in this server's private settings, outside the repository.")
    app_key = validate_key(getpass.getpass("1/2 App Key: "))
    app_secret = validate_key(getpass.getpass("2/2 App Secret: "))
    getpass.getpass("Press Enter once more to save and test the connection: ")
    env_file = save_credentials(root, app_key, app_secret)
    del app_key, app_secret
    # Clear visible terminal history before reporting the non-secret test results.
    print("\033[2J\033[3J\033[H", end="", flush=True)
    print("Credentials saved privately. Running quote-only connection checks...")
    project = Path(__file__).resolve().parent.parent
    result = subprocess.run(
        ["/usr/local/bin/node", f"--env-file={env_file}", "scripts/check-kiwoom.mjs", "--stream"],
        cwd=project, timeout=120, check=False,
    )
    print("\nCHECK FINISHED. Return to the chat and say 'done'.")
    return result.returncode


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (KeyboardInterrupt, EOFError):
        print("\nInput cancelled.")
        raise SystemExit(130)
    except Exception:
        # Never print the exception, input values, provider payload, or environment.
        print("Setup could not finish. No secret values were printed. Return to the chat.")
        raise SystemExit(1)
