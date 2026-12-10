import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('setup_naver', Path(__file__).resolve().parents[1] / 'scripts/setup-naver-news.py')
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


@unittest.skipIf(os.name == 'nt', 'Production permissions are POSIX')
class NaverSetupTests(unittest.TestCase):
    def test_atomic_private_save(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root) / 'credentials'
            values = {'clientId': 'test-id', 'clientSecret': 'test-secret'}
            setup.save_config(directory, values)
            target = directory / 'naver-search.json'
            self.assertEqual(json.loads(target.read_text()), values)
            self.assertEqual(target.stat().st_mode & 0o777, 0o600)
            self.assertEqual(directory.stat().st_mode & 0o777, 0o700)
            self.assertEqual(len(list(directory.iterdir())), 1)

    def test_reject_symlink(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root) / 'credentials'
            directory.mkdir()
            other = Path(root) / 'other'
            other.write_text('unchanged')
            (directory / 'naver-search.json').symlink_to(other)
            with self.assertRaises(ValueError):
                setup.save_config(directory, {'clientId': 'id', 'clientSecret': 'secret'})
            self.assertEqual(other.read_text(), 'unchanged')
