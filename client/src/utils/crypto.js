import nacl from 'tweetnacl';
import { encodeBase64, decodeBase64, encodeUTF8, decodeUTF8 } from 'tweetnacl-util';

// ── Key Generation ─────────────────────────────────────────────────────────────

export function generateKeyPair() {
  return nacl.box.keyPair();
}

export function generateSymmetricKey() {
  return nacl.randomBytes(nacl.secretbox.keyLength); // 32 bytes
}

export function generateSalt() {
  return encodeBase64(nacl.randomBytes(32));
}

// ── PBKDF2 Key Derivation (Web Crypto) ────────────────────────────────────────

export async function deriveKey(password, saltB64) {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(saltB64),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

// ── Symmetric Encryption (secretbox) ─────────────────────────────────────────

export function encrypt(data, key) {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const dataBytes = typeof data === 'string' ? encodeUTF8(data) : data;
  const encrypted = nacl.secretbox(dataBytes, nonce, key);
  if (!encrypted) throw new Error('Encryption failed');
  return {
    encrypted: encodeBase64(encrypted),
    nonce: encodeBase64(nonce),
  };
}

export function decrypt(encryptedB64, nonceB64, key) {
  try {
    const nonce = decodeBase64(nonceB64);
    const encrypted = decodeBase64(encryptedB64);
    const decrypted = nacl.secretbox.open(encrypted, nonce, key);
    if (!decrypted) return null;
    return decodeUTF8(decrypted);
  } catch {
    return null;
  }
}

export function decryptBytes(encryptedB64, nonceB64, key) {
  try {
    const nonce = decodeBase64(nonceB64);
    const encrypted = decodeBase64(encryptedB64);
    return nacl.secretbox.open(encrypted, nonce, key);
  } catch {
    return null;
  }
}

// ── Asymmetric (box) for key exchange ─────────────────────────────────────────

export function encryptForRecipient(data, recipientPublicKeyB64, senderPrivateKey) {
  const recipientPublicKey = decodeBase64(recipientPublicKeyB64);
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const dataBytes = typeof data === 'string' ? encodeUTF8(data) : data;
  const encrypted = nacl.box(dataBytes, nonce, recipientPublicKey, senderPrivateKey);
  if (!encrypted) throw new Error('Box encryption failed');
  return {
    encrypted: encodeBase64(encrypted),
    nonce: encodeBase64(nonce),
  };
}

export function decryptFromSender(encryptedB64, nonceB64, senderPublicKeyB64, myPrivateKey) {
  try {
    const encrypted = decodeBase64(encryptedB64);
    const nonce = decodeBase64(nonceB64);
    const senderPublicKey = decodeBase64(senderPublicKeyB64);
    const decrypted = nacl.box.open(encrypted, nonce, senderPublicKey, myPrivateKey);
    return decrypted; // Uint8Array or null
  } catch {
    return null;
  }
}

// ── Private key storage helpers ───────────────────────────────────────────────

export async function encryptPrivateKey(privateKey, password, saltB64) {
  const key = await deriveKey(password, saltB64);
  return encrypt(privateKey, key);
}

export async function decryptPrivateKey(encryptedB64, nonceB64, password, saltB64) {
  const key = await deriveKey(password, saltB64);
  return decryptBytes(encryptedB64, nonceB64, key);
}

export async function encryptVaultKey(vaultKey, password, saltB64) {
  const key = await deriveKey(password, saltB64);
  return encrypt(vaultKey, key);
}

export async function decryptVaultKey(encryptedB64, nonceB64, password, saltB64) {
  const key = await deriveKey(password, saltB64);
  return decryptBytes(encryptedB64, nonceB64, key);
}

// ── Room key helpers ──────────────────────────────────────────────────────────

export function encryptRoomKeyForMember(roomKey, memberPublicKeyB64, myPrivateKey) {
  return encryptForRecipient(roomKey, memberPublicKeyB64, myPrivateKey);
}

export function decryptRoomKey(encryptedB64, nonceB64, ownerPublicKeyB64, myPrivateKey) {
  return decryptFromSender(encryptedB64, nonceB64, ownerPublicKeyB64, myPrivateKey);
}

// ── Base64 helpers ────────────────────────────────────────────────────────────

export { encodeBase64, decodeBase64, encodeUTF8, decodeUTF8 };
