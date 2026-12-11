import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).resolve().parents[1] / 'scripts' / 'add-robot-telegram-channel.py'
spec = importlib.util.spec_from_file_location('telegram_channel', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
CHANNEL = '-1009876543210'
STAMP = '2026-12-11T05:00:00Z'

class ChannelTest(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.config = {'token': 'fake', 'chatId': '1234', 'enabledSince': '2026-12-09T01:00:00Z', 'botUsername': module.setup.BOT}
        self.chat_type = 'channel'
        self.posting = True
    def api(self, method, data=None):
        self.calls.append((method, data))
        return {'getMe': {'id': 123, 'username': module.setup.BOT, 'is_bot': True},
                'getChat': {'id': int(CHANNEL), 'type': self.chat_type, 'title': 'Test channel'},
                'getChatMember': {'status': 'administrator', 'can_post_messages': self.posting},
                'sendMessage': {'message_id': 1, 'chat': {'id': int(CHANNEL)}}}[method]
    def test_add_preserves_private_and_is_idempotent(self):
        result, changed, title = module.add_channel(self.config, CHANNEL, self.api, STAMP)
        self.assertTrue(changed)
        self.assertEqual(result['chatId'], '1234')
        self.assertEqual(result['enabledSince'], self.config['enabledSince'])
        self.assertEqual(result['channels'][0]['chatId'], CHANNEL)
        self.assertNotIn('channels', self.config)
        _, changed, _ = module.add_channel(result, CHANNEL, self.api, STAMP)
        self.assertFalse(changed)
        self.assertEqual(sum(m == 'sendMessage' for m, _ in self.calls), 1)
    def test_no_message_or_change_without_verified_channel_and_posting_right(self):
        for key, value in [('chat_type', 'supergroup'), ('posting', False)]:
            self.setUp()
            setattr(self, key, value)
            with self.assertRaises(module.setup.SetupError):
                module.add_channel(self.config, CHANNEL, self.api, STAMP)
            self.assertFalse(any(m == 'sendMessage' for m, _ in self.calls))
            self.assertNotIn('channels', self.config)
    def test_confirmation_must_match_requested_channel(self):
        def api(method, data=None):
            return {'message_id': 1, 'chat': {'id': 1234}} if method == 'sendMessage' else self.api(method, data)
        with self.assertRaises(module.setup.SetupError):
            module.add_channel(self.config, CHANNEL, api, STAMP)

if __name__ == '__main__':
    unittest.main()
