#!/usr/bin/env python3
"""Set the score owner's password locally, without printing or transmitting it."""
import getpass
import hashlib
import json
import os
from pathlib import Path
import secrets
import sys
import warnings


def password_record(password):
    if len(password) < 12 or len(password.encode('utf-8')) > 256:
        raise ValueError('Use at least 12 characters and at most 256 UTF-8 bytes.')
    salt = secrets.token_bytes(16)
    hashed = hashlib.scrypt(password.encode('utf-8'), salt=salt, n=32768, r=8, p=1,
                            maxmem=64 * 1024 * 1024, dklen=32)
    return dict(version=1, algorithm='scrypt', N=32768, r=8, p=1,
                salt=salt.hex(), hash=hashed.hex())


def main():
    if not sys.stdin.isatty():
        raise RuntimeError('Run this command in an interactive terminal.')
    warnings.simplefilter('error', getpass.GetPassWarning)
    print('Robot Monitor - owner password setup')
    print('Use at least 12 characters. Typing is hidden; press Enter after each entry.')
    first = getpass.getpass('New admin password: ')
    second = getpass.getpass('Repeat admin password: ')
    if first != second:
        raise ValueError('Passwords did not match. Run the command again.')
    record = password_record(first)
    first = second = None
    directory = Path.home() / '.config/cybersecurity-monitor/credentials'
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    target = directory / 'score-owner.json'
    temporary = directory / ('score-owner-' + secrets.token_hex(8) + '.tmp')
    fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as stream:
        json.dump(record, stream)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, target)
    print('Password saved. Open the dashboard and choose Admin login.')
    print('No password or credential values were printed.')


if __name__ == '__main__':
    try:
        main()
    except (Exception, KeyboardInterrupt) as error:
        if isinstance(error, ValueError):
            print(str(error))
        else:
            print('Setup could not finish. No secret values were printed. Return to the chat.')
        sys.exit(1)
