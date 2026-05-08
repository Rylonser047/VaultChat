const express = require('express');
const bcrypt = require('bcrypt');
const { authenticator } = require('otplib');
const QRCode = require('qrcode');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const authMiddleware = require('../middleware/auth');

const router = express.Router();
const BCRYPT_ROUNDS = 12;
const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS) || 24;

// ── POST /api/auth/register ───────────────────────────────────────────────────
router.post('/register', async (req, res) => {
  try {
    const {
      username,
      password,
      decoyPassword,
      publicKey,
      encryptedPrivateKey,
      keyNonce,
      kdfSalt,
      encryptedVaultKey,
      vaultKeyNonce,
    } = req.body;

    if (!username || !password || !publicKey || !encryptedPrivateKey || !keyNonce || !kdfSalt || !encryptedVaultKey || !vaultKeyNonce) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    if (username.length < 3 || username.length > 32) {
      return res.status(400).json({ error: 'Username must be 3–32 characters' });
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
      return res.status(400).json({ error: 'Username may only contain letters, numbers, _ and -' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      return res.status(409).json({ error: 'Username already taken' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const decoyHash = decoyPassword ? await bcrypt.hash(decoyPassword, BCRYPT_ROUNDS) : null;

    const userId = uuidv4();
    db.prepare(`
      INSERT INTO users
        (id, username, password_hash, decoy_password_hash, public_key, encrypted_private_key,
         key_nonce, kdf_salt, encrypted_vault_key, vault_key_nonce)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, username, passwordHash, decoyHash, publicKey, encryptedPrivateKey,
           keyNonce, kdfSalt, encryptedVaultKey, vaultKeyNonce);

    const token = uuidv4();
    const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_HOURS * 3600;
    db.prepare('INSERT INTO sessions (id, user_id, token, is_decoy, expires_at) VALUES (?, ?, ?, 0, ?)')
      .run(uuidv4(), userId, token, expiresAt);

    return res.status(201).json({
      token,
      user: { id: userId, username, publicKey },
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /api/auth/login ──────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const { username, password, totpCode } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) {
      await bcrypt.hash(password, BCRYPT_ROUNDS); // timing-safe dummy
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Check real password first, then decoy
    const realMatch = await bcrypt.compare(password, user.password_hash);
    const decoyMatch = user.decoy_password_hash
      ? await bcrypt.compare(password, user.decoy_password_hash)
      : false;

    if (!realMatch && !decoyMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const isDecoy = !realMatch && decoyMatch;

    // TOTP check (only for real login)
    if (!isDecoy && user.totp_enabled && user.totp_secret) {
      if (!totpCode) {
        return res.status(200).json({ requireTotp: true });
      }
      const valid = authenticator.verify({ token: totpCode, secret: user.totp_secret });
      if (!valid) {
        return res.status(401).json({ error: 'Invalid 2FA code' });
      }
    }

    const token = uuidv4();
    const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_HOURS * 3600;
    db.prepare('INSERT INTO sessions (id, user_id, token, is_decoy, expires_at) VALUES (?, ?, ?, ?, ?)')
      .run(uuidv4(), user.id, token, isDecoy ? 1 : 0, expiresAt);

    return res.json({
      token,
      isDecoy,
      user: {
        id: user.id,
        username: user.username,
        publicKey: user.public_key,
        encryptedPrivateKey: user.encrypted_private_key,
        keyNonce: user.key_nonce,
        kdfSalt: user.kdf_salt,
        encryptedVaultKey: user.encrypted_vault_key,
        vaultKeyNonce: user.vault_key_nonce,
        totpEnabled: user.totp_enabled === 1,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /api/auth/logout ─────────────────────────────────────────────────────
router.post('/logout', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(req.user.sessionId);
  return res.json({ ok: true });
});

// ── GET /api/auth/me ──────────────────────────────────────────────────────────
router.get('/me', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  return res.json({
    id: user.id,
    username: user.username,
    publicKey: user.public_key,
    encryptedPrivateKey: user.encrypted_private_key,
    keyNonce: user.key_nonce,
    kdfSalt: user.kdf_salt,
    encryptedVaultKey: user.encrypted_vault_key,
    vaultKeyNonce: user.vault_key_nonce,
    totpEnabled: user.totp_enabled === 1,
    isDecoy: req.user.isDecoy,
  });
});

// ── POST /api/auth/setup-totp ─────────────────────────────────────────────────
router.post('/setup-totp', authMiddleware, async (req, res) => {
  if (req.user.isDecoy) return res.status(403).json({ error: 'Forbidden' });

  const secret = authenticator.generateSecret();
  const user = db.prepare('SELECT username FROM users WHERE id = ?').get(req.user.id);
  const otpauth = authenticator.keyuri(user.username, 'VaultChat', secret);
  const qrCode = await QRCode.toDataURL(otpauth);

  // Store secret temporarily (not enabled yet until verified)
  db.prepare('UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?')
    .run(secret, req.user.id);

  return res.json({ secret, qrCode });
});

// ── POST /api/auth/verify-totp ────────────────────────────────────────────────
router.post('/verify-totp', authMiddleware, (req, res) => {
  if (req.user.isDecoy) return res.status(403).json({ error: 'Forbidden' });
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Code required' });

  const user = db.prepare('SELECT totp_secret FROM users WHERE id = ?').get(req.user.id);
  if (!user?.totp_secret) return res.status(400).json({ error: 'TOTP not set up' });

  const valid = authenticator.verify({ token: code, secret: user.totp_secret });
  if (!valid) return res.status(401).json({ error: 'Invalid code' });

  db.prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?').run(req.user.id);
  return res.json({ ok: true });
});

// ── POST /api/auth/disable-totp ───────────────────────────────────────────────
router.post('/disable-totp', authMiddleware, async (req, res) => {
  if (req.user.isDecoy) return res.status(403).json({ error: 'Forbidden' });
  const { password, code } = req.body;
  if (!password || !code) return res.status(400).json({ error: 'Password and code required' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) return res.status(401).json({ error: 'Invalid password' });

  const valid = authenticator.verify({ token: code, secret: user.totp_secret });
  if (!valid) return res.status(401).json({ error: 'Invalid 2FA code' });

  db.prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?').run(req.user.id);
  return res.json({ ok: true });
});

// ── POST /api/auth/change-password ────────────────────────────────────────────
router.post('/change-password', authMiddleware, async (req, res) => {
  if (req.user.isDecoy) return res.status(403).json({ error: 'Forbidden' });
  const {
    currentPassword,
    newPasswordHash, // bcrypt — done server-side
    encryptedPrivateKey,
    keyNonce,
    kdfSalt,
    encryptedVaultKey,
    vaultKeyNonce,
  } = req.body;

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const match = await bcrypt.compare(currentPassword, user.password_hash);
  if (!match) return res.status(401).json({ error: 'Current password is incorrect' });

  const newHash = await bcrypt.hash(req.body.newPassword, BCRYPT_ROUNDS);
  db.prepare(`
    UPDATE users SET password_hash = ?, encrypted_private_key = ?, key_nonce = ?,
      kdf_salt = ?, encrypted_vault_key = ?, vault_key_nonce = ?
    WHERE id = ?
  `).run(newHash, encryptedPrivateKey, keyNonce, kdfSalt, encryptedVaultKey, vaultKeyNonce, req.user.id);

  // Invalidate all other sessions
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?')
    .run(req.user.id, req.user.sessionId);

  return res.json({ ok: true });
});

// ── POST /api/auth/panic ──────────────────────────────────────────────────────
router.post('/panic', authMiddleware, async (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ error: 'Password required' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) return res.status(401).json({ error: 'Invalid password' });

  // Cascade deletes handle rooms, messages, vault, sessions
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);

  return res.json({ ok: true, wiped: true });
});

module.exports = router;
