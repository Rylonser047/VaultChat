const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const authMiddleware = require('../middleware/auth');

const router = express.Router();
router.use(authMiddleware);

// ── GET /api/vault ─────────────────────────────────────────────────────────────
router.get('/', (req, res) => {
  if (req.user.isDecoy) return res.json([]);

  const { type, roomId } = req.query;
  let query = 'SELECT * FROM vault_items WHERE user_id = ?';
  const params = [req.user.id];

  if (type) {
    query += ' AND type = ?';
    params.push(type);
  }
  if (roomId) {
    query += ' AND room_id = ?';
    params.push(roomId);
  }
  query += ' ORDER BY created_at DESC';

  const items = db.prepare(query).all(...params);
  return res.json(items);
});

// ── POST /api/vault ────────────────────────────────────────────────────────────
router.post('/', (req, res) => {
  if (req.user.isDecoy) return res.status(403).json({ error: 'Forbidden in decoy mode' });

  const { type, label, encryptedData, nonce, roomId } = req.body;
  if (!type || !label || !encryptedData || !nonce) {
    return res.status(400).json({ error: 'type, label, encryptedData, nonce are required' });
  }
  if (!['password', 'apikey', 'note'].includes(type)) {
    return res.status(400).json({ error: 'type must be password, apikey, or note' });
  }

  if (roomId) {
    const member = db.prepare('SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?')
      .get(roomId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Not a member of that room' });
  }

  const id = uuidv4();
  db.prepare(`
    INSERT INTO vault_items (id, user_id, room_id, type, label, encrypted_data, nonce)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, roomId || null, type, label, encryptedData, nonce);

  return res.status(201).json(db.prepare('SELECT * FROM vault_items WHERE id = ?').get(id));
});

// ── PUT /api/vault/:id ─────────────────────────────────────────────────────────
router.put('/:id', (req, res) => {
  if (req.user.isDecoy) return res.status(403).json({ error: 'Forbidden in decoy mode' });

  const item = db.prepare('SELECT * FROM vault_items WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!item) return res.status(404).json({ error: 'Vault item not found' });

  const { label, encryptedData, nonce } = req.body;
  const updates = [];
  const params = [];

  if (label !== undefined) { updates.push('label = ?'); params.push(label); }
  if (encryptedData !== undefined) { updates.push('encrypted_data = ?'); params.push(encryptedData); }
  if (nonce !== undefined) { updates.push('nonce = ?'); params.push(nonce); }
  if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });

  updates.push('updated_at = unixepoch()');
  params.push(req.params.id, req.user.id);

  db.prepare(`UPDATE vault_items SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`).run(...params);
  return res.json(db.prepare('SELECT * FROM vault_items WHERE id = ?').get(req.params.id));
});

// ── DELETE /api/vault/:id ──────────────────────────────────────────────────────
router.delete('/:id', (req, res) => {
  if (req.user.isDecoy) return res.status(403).json({ error: 'Forbidden in decoy mode' });

  const item = db.prepare('SELECT id FROM vault_items WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!item) return res.status(404).json({ error: 'Vault item not found' });

  db.prepare('DELETE FROM vault_items WHERE id = ?').run(req.params.id);
  return res.json({ ok: true });
});

// ── GET /api/vault/export ──────────────────────────────────────────────────────
router.get('/export', (req, res) => {
  if (req.user.isDecoy) return res.json({ items: [], exportedAt: Date.now() });

  const items = db.prepare('SELECT * FROM vault_items WHERE user_id = ?').all(req.user.id);
  const payload = {
    version: 1,
    exportedAt: Date.now(),
    userId: req.user.id,
    username: req.user.username,
    items,
  };

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="vaultchat-backup-${Date.now()}.json"`);
  return res.json(payload);
});

// ── POST /api/vault/import ─────────────────────────────────────────────────────
router.post('/import', (req, res) => {
  if (req.user.isDecoy) return res.status(403).json({ error: 'Forbidden in decoy mode' });

  const { items } = req.body;
  if (!Array.isArray(items)) return res.status(400).json({ error: 'items must be an array' });

  const insert = db.transaction((rows) => {
    let imported = 0;
    for (const item of rows) {
      if (!item.type || !item.label || !item.encrypted_data || !item.nonce) continue;
      if (!['password', 'apikey', 'note'].includes(item.type)) continue;
      db.prepare(`
        INSERT OR IGNORE INTO vault_items (id, user_id, room_id, type, label, encrypted_data, nonce, created_at, updated_at)
        VALUES (?, ?, NULL, ?, ?, ?, ?, unixepoch(), unixepoch())
      `).run(uuidv4(), req.user.id, item.type, item.label, item.encrypted_data, item.nonce);
      imported++;
    }
    return imported;
  });

  const count = insert(items);
  return res.json({ ok: true, imported: count });
});

module.exports = router;
