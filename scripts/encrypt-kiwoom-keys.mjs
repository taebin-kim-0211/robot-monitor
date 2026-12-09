// Encrypt on the user's PC. Stdout contains ciphertext only, never either key.
import { readFileSync } from 'node:fs';
import { constants, createHash, createPublicKey, publicEncrypt } from 'node:crypto';
import { parseArgs } from 'node:util';

function clean(value) {
  value = value.replace(/^\uFEFF/, '').trim();
  if (!value || value.length > 4096 || !/^[\x21-\x7e]+$/.test(value)) throw new Error();
  return value;
}

try {
  const { values } = parseArgs({ options: {
    'public-key': { type: 'string' }, fingerprint: { type: 'string' },
    'app-key-file': { type: 'string' }, 'app-secret-file': { type: 'string' },
    test: { type: 'boolean', default: false },
  } });
  const key = createPublicKey(readFileSync(values['public-key']));
  if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength !== 3072) throw new Error();
  const der = key.export({ type: 'spki', format: 'der' });
  const fingerprint = createHash('sha256').update(der).digest('hex');
  if (!values.fingerprint || values.fingerprint !== fingerprint) throw new Error();
  if (values.test && (values['app-key-file'] || values['app-secret-file'])) throw new Error();
  const payload = Buffer.from(JSON.stringify({
    purpose: 'kiwoom-quote-setup-v1', test: values.test,
    appKey: values.test ? 'connection-test-key' : clean(readFileSync(values['app-key-file'], 'utf8')),
    appSecret: values.test ? 'connection-test-secret' : clean(readFileSync(values['app-secret-file'], 'utf8')),
  }));
  try {
    const ciphertext = publicEncrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, payload);
    process.stdout.write(JSON.stringify({ version: 1, fingerprint, ciphertext: ciphertext.toString('base64') }) + '\n');
  } finally { payload.fill(0); }
} catch {
  console.error('Encryption failed. No key values were printed. Check file paths and the verified server public key.');
  process.exitCode = 1;
}
