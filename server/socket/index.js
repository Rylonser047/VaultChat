const { v4: uuidv4 } = require('uuid');
const db = require('../db');

function setupSocket(io) {
  // ── Auth middleware ──────────────────────────────────────────────────────────
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('No token'));

    const session = db.prepare(`
      SELECT s.user_id, s.is_decoy, u.username, u.public_key
      FROM sessions s JOIN users u ON s.user_id = u.id
      WHERE s.token = ? AND s.expires_at > unixepoch()
    `).get(token);

    if (!session) return next(new Error('Invalid token'));

    socket.userId = session.user_id;
    socket.username = session.username;
    socket.publicKey = session.public_key;
    socket.isDecoy = session.is_decoy === 1;
    next();
  });

  io.on('connection', (socket) => {
    console.log(`[ws] connected: ${socket.username} (${socket.userId})`);

    // ── Join room ──────────────────────────────────────────────────────────────
    socket.on('join-room', (roomId) => {
      const member = db.prepare('SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, socket.userId);
      if (!member) return;
      socket.join(`room:${roomId}`);
      socket.to(`room:${roomId}`).emit('user-joined', {
        roomId,
        userId: socket.userId,
        username: socket.username,
      });
    });

    // ── Leave room ─────────────────────────────────────────────────────────────
    socket.on('leave-room', (roomId) => {
      socket.leave(`room:${roomId}`);
    });

    // ── Send message ───────────────────────────────────────────────────────────
    socket.on('send-message', ({ roomId, encryptedContent, nonce, selfDestructAt }) => {
      if (socket.isDecoy) return;

      const member = db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, socket.userId);
      if (!member || member.role === 'viewer') return;

      const msgId = uuidv4();
      const now = Math.floor(Date.now() / 1000);
      const sdAt = selfDestructAt ? Math.floor(selfDestructAt) : null;

      db.prepare(`
        INSERT INTO messages (id, room_id, user_id, username, encrypted_content, nonce, self_destruct_at, read_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(msgId, roomId, socket.userId, socket.username, encryptedContent, nonce, sdAt, JSON.stringify([socket.userId]), now);

      const message = {
        id: msgId,
        roomId,
        userId: socket.userId,
        username: socket.username,
        encryptedContent,
        nonce,
        selfDestructAt: sdAt,
        readBy: [socket.userId],
        createdAt: now,
      };

      io.to(`room:${roomId}`).emit('new-message', message);
    });

    // ── Delete message ─────────────────────────────────────────────────────────
    socket.on('delete-message', ({ roomId, messageId }) => {
      const msg = db.prepare('SELECT user_id FROM messages WHERE id = ? AND room_id = ?')
        .get(messageId, roomId);
      if (!msg) return;

      // Allow delete by sender or room admin/owner
      const member = db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, socket.userId);
      if (!member) return;

      const canDelete = msg.user_id === socket.userId || ['owner', 'admin'].includes(member.role);
      if (!canDelete) return;

      db.prepare('DELETE FROM messages WHERE id = ?').run(messageId);
      io.to(`room:${roomId}`).emit('message-deleted', { roomId, messageId });
    });

    // ── Typing indicator ───────────────────────────────────────────────────────
    socket.on('typing-start', (roomId) => {
      const member = db.prepare('SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, socket.userId);
      if (!member) return;
      socket.to(`room:${roomId}`).emit('user-typing', {
        roomId,
        userId: socket.userId,
        username: socket.username,
      });
    });

    socket.on('typing-stop', (roomId) => {
      socket.to(`room:${roomId}`).emit('user-stopped-typing', {
        roomId,
        userId: socket.userId,
      });
    });

    // ── Read receipt ───────────────────────────────────────────────────────────
    socket.on('mark-read', ({ roomId, messageIds }) => {
      if (!Array.isArray(messageIds) || messageIds.length === 0) return;

      const member = db.prepare('SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, socket.userId);
      if (!member) return;

      const userId = socket.userId;
      const update = db.transaction((ids) => {
        for (const msgId of ids) {
          const msg = db.prepare('SELECT read_by FROM messages WHERE id = ? AND room_id = ?')
            .get(msgId, roomId);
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

      socket.to(`room:${roomId}`).emit('messages-read', {
        roomId,
        messageIds,
        userId,
      });
    });

    // ── New room member added (push encrypted room key to existing members) ────
    socket.on('room-key-share', ({ roomId, targetUserId, encryptedRoomKey, roomKeyNonce }) => {
      // Validate caller is owner/admin
      const member = db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, socket.userId);
      if (!member || !['owner', 'admin'].includes(member.role)) return;

      // Update the member's key
      db.prepare('UPDATE room_members SET encrypted_room_key = ?, room_key_nonce = ? WHERE room_id = ? AND user_id = ?')
        .run(encryptedRoomKey, roomKeyNonce, roomId, targetUserId);
    });

    // ── Disconnect ─────────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      console.log(`[ws] disconnected: ${socket.username}`);
    });
  });
}

module.exports = setupSocket;
