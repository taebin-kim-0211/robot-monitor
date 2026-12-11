#!/usr/bin/env python3
"""Add an authorized channel using the bot's existing private server credentials."""
import argparse
import datetime
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys

spec = importlib.util.spec_from_file_location('telegram_setup', Path(__file__).with_name('setup-robot-telegram.py'))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)

def add_channel(config, chat_id, api, now):
    if not re.fullmatch(r'-100[1-9]\d*', str(chat_id)):
        raise setup.SetupError('A numeric channel chat ID is required.')
    if config.get('botUsername') != setup.BOT or not re.fullmatch(r'[1-9]\d*', str(config.get('chatId', ''))):
        raise setup.SetupError('Existing private recipient configuration is required and was not changed.')
    identity = api('getMe')
    if identity.get('username', '').lower() != setup.BOT or not identity.get('is_bot'):
        raise setup.SetupError('The configured bot identity did not match.')
    chat = api('getChat', {'chat_id': chat_id})
    if str(chat.get('id')) != str(chat_id) or chat.get('type') != 'channel':
        raise setup.SetupError('Destination is not the requested channel.')
    if chat.get('username'):
        raise setup.SetupError('Destination is public; the requested private-channel settings were not changed.')
    member = api('getChatMember', {'chat_id': chat_id, 'user_id': identity['id']})
    if member.get('status') != 'administrator' or member.get('can_post_messages') is not True:
        raise setup.SetupError('Add @' + setup.BOT + ' as a channel administrator with Post Messages enabled, then run again.')
    channels = config.get('channels', [])
    if not isinstance(channels, list) or any(not isinstance(c, dict) for c in channels):
        raise setup.SetupError('Existing channel settings need review. Private delivery was not changed.')
    if any(str(c.get('chatId')) == str(chat_id) for c in channels):
        return config, False, chat.get('title', 'Private channel')
    if len(channels) >= 10:
        raise setup.SetupError('Channel limit reached. Existing settings were not changed.')
    result = api('sendMessage', {'chat_id': str(chat_id),
        'text': '🤖 로봇 뉴스 채널 연결 확인\n기존 개인 알림을 유지하면서 이 채널에도 새 로봇 뉴스를 함께 발송합니다. 연결 이전 기사는 소급 발송하지 않습니다.',
        'link_preview_options': {'is_disabled': True}})
    if not isinstance(result.get('message_id'), int) or str(result.get('chat', {}).get('id')) != str(chat_id):
        raise setup.SetupError('Channel delivery was not confirmed. Settings were not changed.')
    added = {'type': 'channel', 'chatId': str(chat_id), 'enabledSince': now, 'verifiedAt': now}
    return {**config, 'channels': [*channels, added]}, True, chat.get('title', 'Private channel')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--channel-id', required=True)
    args = parser.parse_args()
    directory = Path.home() / '.config' / 'cybersecurity-monitor' / 'credentials'
    path = directory / 'telegram.json'
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 16000:
        raise setup.SetupError('Existing private bot settings are unavailable.')
    if os.name == 'posix' and stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise setup.SetupError('Private bot settings require owner-only access.')
    config = json.loads(path.read_text(encoding='utf-8'))
    token = setup.validate_token(config.get('token', ''))
    api = lambda method, data=None: setup.call_api(token, method, data)
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    updated, changed, title = add_channel(config, args.channel_id, api, now)
    if changed:
        setup.save_config(directory, updated)
    print(('CONNECTED: ' if changed else 'ALREADY CONNECTED: ') + title)
    print('Private delivery retained. Channel posting permission verified. No token printed.')

if __name__ == '__main__':
    try:
        main()
    except setup.SetupError as error:
        print(str(error))
        sys.exit(1)
    except Exception:
        print('Channel setup failed. No private values were printed; inspect the existing settings on the server.')
        sys.exit(1)
