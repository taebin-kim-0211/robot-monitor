#!/usr/bin/env python3
"""Store API HUB credentials privately. No key enters history, logs, or the repository."""
import getpass
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import warnings


def save_config(directory, value):
    directory = Path(directory)
    if directory.is_symlink():
        raise ValueError('Private directory must not be a symlink.')
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(directory, 0o700)
    target = directory / 'naver-search.json'
    if target.is_symlink():
        raise ValueError('Private file must not be a symlink.')
    descriptor, pending = tempfile.mkstemp(prefix='.naver-', dir=directory)
    try:
        os.fchmod(descriptor, 0o600)
        with os.fdopen(descriptor, 'w', encoding='utf-8') as output:
            json.dump(value, output)
        os.replace(pending, target)
    finally:
        if os.path.exists(pending):
            os.unlink(pending)


def main():
    if not sys.stdin.isatty():
        raise ValueError('Open an interactive SSH terminal first.')
    warnings.simplefilter('error', getpass.GetPassWarning)
    print('NAVER API HUB news setup. Both inputs are hidden.')
    values = {}
    for key, label in [('clientId', '1/2 Client ID: '), ('clientSecret', '2/2 Client Secret: ')]:
        value = getpass.getpass(label).strip().lstrip('\ufeff')
        if not re.fullmatch(r'[!-~]{8,512}', value):
            raise ValueError('Invalid format. Copy only the credential value, then retry.')
        values[key] = value
    save_config(Path.home() / '.config' / 'cybersecurity-monitor' / 'credentials', values)
    print('SAVED privately. The collector checks the connection within one minute.')
    print('Return to ChatGPT for verification. Do not share either key.')


if __name__ == '__main__':
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print('\nSetup stopped. No secret values were printed.')
        sys.exit(1)
    except ValueError as error:
        print('\n' + str(error))
        sys.exit(1)
    except Exception:
        print('\nSetup could not finish. No secret values were printed.')
        sys.exit(1)
