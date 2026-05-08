const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const authMiddleware = require('../middleware/auth');

const router = express.Router();
router.use(authMiddleware);

const INVITE_TTL_HOURS = Number(process.env.INVITE_TTL_HOURS) || 24;

// ── GET /api/rooms ─────────────────────────────────────────────────────────────
router.get('/', (req, res) => {
  const rooms = db.prepare(`
    SELECT r.id, r.name, r.owner_id, r.is_private, r.created_at,
           rm.role, rm.encrypted_room_key, rm.room_key_nonce,
           u.username AS owner_username
    FROM rooms r
    JOIN room_members rm ON r.id = rm.room_id
    JOIN users u ON r.owner_id = u.id
    WHERE rm.user_id = ?
    ORDER BY r.created_at DESC
  `).all(req.user.id);

  return res.json(rooms);
});

// ── POST /api/rooms ────────────────────────────────────────────────────────────
router.post('/', (req, res) => {
  const { name, isPrivate, encryptedRoomKey, roomKeyNonce } = req.body;
  if (!name || !encryptedRoomKey || !roomKeyNonce) {
    return res.status(400).json({ error: 'name, encryptedRoomKey, and roomKeyNonce are required' });
  }
  if (name.length < 1 || name.length > 64) {
    return res.status(400).json({ error: 'Room name must be 1–64 characters' });
  }

  const roomId = uuidv4();
  db.prepare(`
    INSERT INTO rooms (id, name, owner_id, is_private) VALUES (?, ?, ?, ?)
  `).run(roomId, name, req.user.id, isPrivate ? 1 : 0);

  db.prepare(`
    INSERT INTO room_members (room_id, user_id, role, encrypted_room_key, room_key_nonce)
    VALUES (?, ?, 'owner', ?, ?)
  `).run(roomId, req.user.id, encryptedRoomKey, roomKeyNonce);

  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  return res.status(201).json(room);
});

// ── GET /api/rooms/:id ─────────────────────────────────────────────────────────
router.get('/:id', (req, res) => {
  const member = db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!member) return res.status(403).json({ error: 'Not a member of this room' });

  const room = db.prepare(`
    SELECT r.*, u.username AS owner_username
    FROM rooms r JOIN users u ON r.owner_id = u.id
    WHERE r.id = ?
  `).get(req.params.id);

  if (!room) return res.status(404).json({ error: 'Room not found' });
  return res.json({ ...room, role: member.role, encrypted_room_key: member.encrypted_room_key, room_key_nonce: member.room_key_nonce });
});

// ── DELETE /api/rooms/:id ──────────────────────────────────────────────────────
router.delete('/:id', (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  if (room.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can delete this room' });

  db.prepare('DELETE FROM rooms WHERE id = ?').run(req.params.id);
  return res.json({ ok: true });
});

// ── GET /api/rooms/:id/messages ────────────────────────────────────────────────
router.get('/:id/messages', (req, res) => {
  const member = db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!member) return res.status(403).json({ error: 'Not a member of this room' });

  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const before = req.query.before ? Number(req.query.before) : Math.floor(Date.now() / 1000) + 1;

  const messages = db.prepare(`
    SELECT id, room_id, user_id, username, encrypted_content, nonce, self_destruct_at, read_by, created_at
    FROM messages
    WHERE room_id = ?
      AND created_at < ?
      AND (self_destruct_at IS NULL OR self_destruct_at > unixepoch())
    ORDER BY created_at DESC
    LIMIT ?
  `).all(req.params.id, before, limit);

  return res.json(messages.reverse());
});

// ── GET /api/rooms/:id/members ─────────────────────────────────────────────────
router.get('/:id/members', (req, res) => {
  const member = db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!member) return res.status(403).json({ error: 'Not a member of this room' });

  const members = db.prepare(`
    SELECT rm.user_id, rm.role, rm.joined_at, u.username, u.public_key
    FROM room_members rm JOIN users u ON rm.user_id = u.id
    WHERE rm.room_id = ?
    ORDER BY rm.joined_at ASC
  `).all(req.params.id);

  return res.json(members);
});

// ── PUT /api/rooms/:id/members/:userId ─────────────────────────────────────────
router.put('/:id/members/:userId', (req, res) => {
  const requester = db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!requester || !['owner', 'admin'].includes(requester.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  const { role } = req.body;
  if (!['admin', 'member', 'viewer'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  db.prepare('UPDATE room_members SET role = ? WHERE room_id = ? AND user_id = ?')
    .run(role, req.params.id, req.params.userId);
  return res.json({ ok: true });
});

// ── DELETE /api/rooms/:id/members/:userId ──────────────────────────────────────
router.delete('/:id/members/:userId', (req, res) => {
  const requester = db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!requester || !['owner', 'admin'].includes(requester.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?')
    .run(req.params.id, req.params.userId);
  return res.json({ ok: true });
});

// ── POST /api/rooms/:id/invite ─────────────────────────────────────────────────
router.post('/:id/invite', (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const requester = db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!requester || !['owner', 'admin'].includes(requester.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }

  const inviteCode = uuidv4();
  const expiresAt = Math.floor(Date.now() / 1000) + INVITE_TTL_HOURS * 3600;
  db.prepare('UPDATE rooms SET invite_code = ?, invite_expires_at = ? WHERE id = ?')
    .run(inviteCode, expiresAt, req.params.id);

  return res.json({ inviteCode, expiresAt });
});

// ── POST /api/rooms/join/:code ─────────────────────────────────────────────────
router.post('/join/:code', (req, res) => {
  const { encryptedRoomKey, roomKeyNonce } = req.body;
  if (!encryptedRoomKey || !roomKeyNonce) {
    return res.status(400).json({ error: 'encryptedRoomKey and roomKeyNonce are required' });
  }

  const room = db.prepare(`
    SELECT * FROM rooms WHERE invite_code = ? AND invite_expires_at > unixepoch()
  `).get(req.params.code);

  if (!room) return res.status(404).json({ error: 'Invalid or expired invite code' });

  const existing = db.prepare('SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(room.id, req.user.id);
  if (existing) return res.status(409).json({ error: 'Already a member' });

  db.prepare(`
    INSERT INTO room_members (room_id, user_id, role, encrypted_room_key, room_key_nonce)
    VALUES (?, ?, 'member', ?, ?)
  `).run(room.id, req.user.id, encryptedRoomKey, roomKeyNonce);

  const memberData = db.prepare(`
    SELECT rm.*, r.name, r.owner_id, r.is_private
    FROM room_members rm JOIN rooms r ON rm.room_id = r.id
    WHERE rm.room_id = ? AND rm.user_id = ?
  `).get(room.id, req.user.id);

  return res.json(memberData);
});

// ── GET /api/rooms/invite-info/:code ──────────────────────────────────────────
router.get('/invite-info/:code', (req, res) => {
  const room = db.prepare(`
    SELECT id, name, is_private, owner_id FROM rooms
    WHERE invite_code = ? AND invite_expires_at > unixepoch()
  `).get(req.params.code);

  if (!room) return res.status(404).json({ error: 'Invalid or expired invite code' });

  // Also return the owner's public key so the joiner can receive the room key
  const owner = db.prepare('SELECT public_key FROM users WHERE id = ?').get(room.owner_id);
  return res.json({ ...room, ownerPublicKey: owner.public_key });
});

// ── POST /api/rooms/:id/mark-read ─────────────────────────────────────────────
router.post('/:id/mark-read', (req, res) => {
  const { messageIds } = req.body;
  if (!Array.isArray(messageIds) || messageIds.length === 0) {
    return res.status(400).json({ error: 'messageIds must be a non-empty array' });
  }

  const member = db.prepare('SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!member) return res.status(403).json({ error: 'Not a member' });

  const userId = req.user.id;
  const update = db.transaction((ids) => {
    for (const msgId of ids) {
      const msg = db.prepare('SELECT read_by FROM messages WHERE id = ? AND room_id = ?')
        .get(msgId, req.params.id);
      if (!msg) continue;
      const readBy = JSON.parse(msg.read_by);
      if (!readBy.includes(userId)) {
        readBy.push(userId);
        db.prepare('UPDATE messages SET read_by = ? WHERE id = ?')
          .run(JSON.stringify(readBy), msgId);
      }
    }
  });
  update(messageIds);
  return res.json({ ok: true });
});

module.exports = router;
