#!/usr/bin/env python3
"""Private, interactive Telegram setup. Never writes tokens to the repository or terminal."""
import datetime
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import sys
import tempfile
import time
import urllib.error
import urllib.request
import warnings

BOT = 'taebin_robot_space_bot'

class SetupError(Exception):
    pass

def validate_token(value):
    value = value.strip().lstrip('\ufeff')
    if not re.fullmatch(r'\d+:[A-Za-z0-9_-]{20,}', value):
        raise SetupError('Token format is invalid. No value was printed.')
    return value

def call_api(token, method, data=None):
    if method not in {'getMe', 'getWebhookInfo', 'getUpdates', 'getChat', 'getChatMember', 'sendMessage'}:
        raise SetupError('Unsupported setup operation.')
    request = urllib.request.Request('https://api.telegram.org/bot' + token + '/' + method,
        data=json.dumps(data or {}).encode('utf-8'), headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            result = json.load(response)
    except urllib.error.HTTPError as error:
        if error.code == 409:
            raise SetupError('Another bot update receiver is active. Existing settings were not changed.') from None
        raise SetupError('Telegram rejected the request. Check the token and bot chat access.') from None
    except Exception:
        raise SetupError('Telegram connection failed. No private values were printed.') from None
    if not result.get('ok'):
        raise SetupError('Telegram did not confirm the request.')
    return result['result']

def matching_chat(updates, command):
    matches = set()
    for update in updates:
        message = update.get('message', {})
        chat = message.get('chat', {})
        sender = message.get('from', {})
        if (message.get('text', '').strip() == command and chat.get('type') == 'private'
                and not sender.get('is_bot') and chat.get('id') == sender.get('id')):
            matches.add(str(chat['id']))
    if len(matches) > 1:
        raise SetupError('More than one recipient matched. Run setup again with a new connection code.')
    return next(iter(matches), None)

def save_config(directory, value):
    directory = Path(directory)
    if directory.is_symlink():
        raise SetupError('Private settings directory must not be a symlink.')
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(directory, 0o700)
    target = directory / 'telegram.json'
    if target.is_symlink():
        raise SetupError('Private settings file must not be a symlink.')
    descriptor, pending = tempfile.mkstemp(prefix='.telegram-', dir=directory)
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
        raise SetupError('Open an interactive terminal to enter the bot token privately.')
    print('Robot news Telegram setup: @' + BOT)
    print('Token input is hidden. Nothing appears while typing or pasting.')
    warnings.simplefilter('error', getpass.GetPassWarning)
    token = validate_token(getpass.getpass('1/2 Bot token: '))
    identity = call_api(token, 'getMe')
    if identity.get('username', '').lower() != BOT or not identity.get('is_bot'):
        raise SetupError('This token belongs to a different bot. Settings were not saved.')
    print('Bot identity verified.')
    chat_id = input('2/2 Private chat ID if known (otherwise press Enter): ').strip()
    if not chat_id:
        webhook = call_api(token, 'getWebhookInfo')
        if webhook.get('url'):
            print('This bot uses an existing webhook. It will remain unchanged.')
            chat_id = input('Enter your private chat ID from the existing bot configuration: ').strip()
        else:
            command = '/start robot_connect_' + secrets.token_hex(6)
            print('\nOpen https://t.me/' + BOT + ' in Telegram.')
            print('Send this exact command in your PRIVATE chat to activate robot news:')
            print(command)
            print('Waiting up to 3 minutes. No existing messages or webhook settings will be changed.')
            deadline = time.monotonic() + 180
            while time.monotonic() < deadline:
                try:
                    # Do not acknowledge pending updates or change allowed update types.
                    updates = call_api(token, 'getUpdates', {'timeout': 0, 'limit': 100})
                except SetupError:
                    print('Automatic pairing is unavailable. Existing bot settings remain unchanged.')
                    chat_id = input('Enter your existing private chat ID, or Ctrl+C to stop: ').strip()
                    break
                chat_id = matching_chat(updates, command)
                if chat_id:
                    break
                time.sleep(3)
    if not chat_id or not re.fullmatch(r'[1-9]\d*', chat_id):
        raise SetupError('A private recipient was not identified. Settings were not saved.')
    chat = call_api(token, 'getChat', {'chat_id': chat_id})
    if chat.get('type') != 'private' or str(chat.get('id')) != chat_id:
        raise SetupError('Recipient must be the verified private chat.')
    # The user activates this destination by entering its ID or sending the unique connection code.
    call_api(token, 'sendMessage', {'chat_id': chat_id,
        'text': '🤖 로봇 뉴스 알림 연결 확인\n새로 감지한 국내·해외 로봇 뉴스의 제목·매체·링크를 보내드립니다. 연결 이전 기사는 소급 전송하지 않습니다.',
        'link_preview_options': {'is_disabled': True}})
    enabled = datetime.datetime.now(datetime.timezone.utc).isoformat()
    save_config(Path.home() / '.config' / 'cybersecurity-monitor' / 'credentials',
        {'token': token, 'chatId': chat_id, 'botUsername': BOT, 'enabledSince': enabled})
    print('\nCONNECTED. Private settings saved. The existing collector activates within one minute.')
    print('Return to ChatGPT and say that the connection message arrived. Do not share the token.')

if __name__ == '__main__':
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print('\nSetup stopped. No secret values were printed.')
        sys.exit(1)
    except SetupError as error:
        print('\n' + str(error))
        sys.exit(1)
    except Exception:
        print('\nSetup could not finish. No secret values were printed. Return to ChatGPT.')
        sys.exit(1)
