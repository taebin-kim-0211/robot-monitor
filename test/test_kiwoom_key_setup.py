import importlib.util
import os
from pathlib import Path
import stat
import tempfile
import unittest

source = Path(__file__).resolve().parents[1] / "scripts" / "setup-kiwoom-keys.py"
spec = importlib.util.spec_from_file_location("key_setup", source)
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class KeySetupTest(unittest.TestCase):
    def test_validate_without_echoing_invalid_value(self):
        self.assertEqual(setup.validate_key("\ufeff fake_key+/= \n"), "fake_key+/=")
        for invalid in ["", "fake\nkey", "fake key", "x" * 4097]:
            with self.assertRaises(ValueError) as caught:
                setup.validate_key(invalid)
            if invalid:
                self.assertNotIn(invalid, str(caught.exception))

    @unittest.skipUnless(os.name == "posix", "Server permissions require Linux")
    def test_private_atomic_bundle_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder) / "settings"
            env_file = setup.save_credentials(root, "fake_key", "fake_secret")
            self.assertEqual(stat.S_IMODE(root.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(env_file.parent.stat().st_mode), 0o700)
            for name in ["appkey", "appsecret", "kiwoom.env"]:
                self.assertEqual(stat.S_IMODE((env_file.parent / name).stat().st_mode), 0o600)
            self.assertEqual((env_file.parent / "appkey").read_text(), "fake_key")
            self.assertNotIn("fake_secret", env_file.read_text())
            self.assertEqual(list(root.iterdir()), [env_file.parent])
            with self.assertRaises(FileExistsError):
                setup.save_credentials(root, "replacement", "replacement")
            self.assertEqual((env_file.parent / "appsecret").read_text(), "fake_secret")

    @unittest.skipUnless(os.name == "posix", "Server symlinks require Linux")
    def test_rejects_symlink(self):
        with tempfile.TemporaryDirectory() as folder:
            actual = Path(folder) / "actual"
            actual.mkdir()
            link = Path(folder) / "link"
            link.symlink_to(actual, target_is_directory=True)
            with self.assertRaises(ValueError):
                setup.save_credentials(link, "fake_key", "fake_secret")
            self.assertEqual(list(actual.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
