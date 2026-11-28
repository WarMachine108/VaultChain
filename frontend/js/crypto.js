// Client-side encryption (AES-256-GCM, key from passphrase via PBKDF2) and SHA-256 hashing.
// Blob layout: salt(16) | iv(12) | ciphertext+GCM tag
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const SALT_LEN = 16;
const IV_LEN = 12;
const MIN_BLOB = SALT_LEN + IV_LEN + 16; // 16 = GCM tag
const ITERATIONS = 250000;

async function deriveKey(passphrase, salt, usage) {
  const base = await subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

export async function encryptBytes(bytes, passphrase) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveKey(passphrase, salt, 'encrypt');
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  const out = new Uint8Array(SALT_LEN + IV_LEN + ct.length);
  out.set(salt, 0);
  out.set(iv, SALT_LEN);
  out.set(ct, SALT_LEN + IV_LEN);
  return out;
}

export async function decryptBytes(blob, passphrase) {
  if (blob.length < MIN_BLOB) throw new Error('Encrypted data is too short or corrupted.');
  const salt = blob.slice(0, SALT_LEN);
  const iv = blob.slice(SALT_LEN, SALT_LEN + IV_LEN);
  const ct = blob.slice(SALT_LEN + IV_LEN);
  const key = await deriveKey(passphrase, salt, 'decrypt');
  try {
    return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
  } catch {
    throw new Error('Decryption failed: wrong passphrase or corrupted data.');
  }
}

export async function sha256Hex(bytes) {
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
  return '0x' + Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}
