import importlib.util
from pathlib import Path
import tempfile
import os
import stat
import unittest

path = Path(__file__).resolve().parents[1] / 'scripts' / 'setup-robot-telegram.py'
spec = importlib.util.spec_from_file_location('telegram_setup', path)
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)

class SetupTest(unittest.TestCase):
    def test_hidden_invalid_value(self):
        value = 'private invalid token'
        with self.assertRaises(setup.SetupError) as caught:
            setup.validate_token(value)
        self.assertNotIn(value, str(caught.exception))

    def test_only_exact_nonce_in_private_owner_chat_matches(self):
        command = '/start robot_connect_test'
        message = {'message': {'text': command, 'chat': {'id': 123, 'type': 'private'}, 'from': {'id': 123, 'is_bot': False}}}
        self.assertEqual(setup.matching_chat([message], command), '123')
        self.assertIsNone(setup.matching_chat([message], command + 'x'))
        message['message']['chat']['type'] = 'group'
        self.assertIsNone(setup.matching_chat([message], command))
        message['message']['chat']['type'] = 'private'
        message['message']['from']['id'] = 456
        self.assertIsNone(setup.matching_chat([message], command))

    @unittest.skipUnless(os.name == 'posix', 'Server permissions require Linux')
    def test_private_file_and_no_related_credentials_changes(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / 'credentials'
            folder.mkdir()
            (folder / 'existing').write_text('keep')
            setup.save_config(folder, {'token': 'test only'})
            self.assertEqual(stat.S_IMODE((folder / 'telegram.json').stat().st_mode), 0o600)
            self.assertEqual(stat.S_IMODE(folder.stat().st_mode), 0o700)
            self.assertEqual((folder / 'existing').read_text(), 'keep')

if __name__ == '__main__':
    unittest.main()
