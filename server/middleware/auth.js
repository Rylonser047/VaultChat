const db = require('../db');

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = header.slice(7);
  const session = db.prepare(`
    SELECT s.id, s.user_id, s.is_decoy, s.expires_at,
           u.username, u.public_key, u.totp_enabled
    FROM sessions s
    JOIN users u ON s.user_id = u.id
    WHERE s.token = ? AND s.expires_at > unixepoch()
  `).get(token);

  if (!session) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  req.user = {
    id: session.user_id,
    username: session.username,
    publicKey: session.public_key,
    totpEnabled: session.totp_enabled === 1,
    isDecoy: session.is_decoy === 1,
    sessionId: session.id,
    token,
  };

  next();
}

module.exports = authMiddleware;
