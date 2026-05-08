const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

const SECRET_TTL_HOURS = Number(process.env.SECRET_TTL_HOURS) || 72;

// ── POST /api/secrets ──────────────────────────────────────────────────────────
// Authenticated: store an encrypted one-time secret
router.post('/', authMiddleware, (req, res) => {
  const { encryptedData, nonce, expiresIn } = req.body;
  if (!encryptedData || !nonce) {
    return res.status(400).json({ error: 'encryptedData and nonce are required' });
  }

  const id = uuidv4();
  const token = uuidv4();
  let expiresAt = null;

  if (expiresIn !== 0) {
    const hours = expiresIn || SECRET_TTL_HOURS;
    expiresAt = Math.floor(Date.now() / 1000) + hours * 3600;
  }

  db.prepare(`
    INSERT INTO one_time_secrets (id, token, encrypted_data, nonce, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, token, encryptedData, nonce, expiresAt);

  return res.status(201).json({ token });
});

// ── GET /api/secrets/:token ────────────────────────────────────────────────────
// Public: retrieve and immediately burn the secret
router.get('/:token', (req, res) => {
  const secret = db.prepare(`
    SELECT * FROM one_time_secrets
    WHERE token = ?
      AND (expires_at IS NULL OR expires_at > unixepoch())
  `).get(req.params.token);

  if (!secret) {
    return res.status(404).json({ error: 'Secret not found or already viewed' });
  }

  if (secret.viewed) {
    return res.status(410).json({ error: 'This secret has already been viewed' });
  }

  // Mark as viewed immediately
  db.prepare('UPDATE one_time_secrets SET viewed = 1 WHERE id = ?').run(secret.id);

  return res.json({
    encryptedData: secret.encrypted_data,
    nonce: secret.nonce,
    createdAt: secret.created_at,
  });
});

module.exports = router;
