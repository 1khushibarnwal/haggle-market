const db = require('../db');
const { sendMail } = require('./mailer');

// In-app notification, plus an email unless the user opted out (or opts.email === false)
module.exports = (userId, message, opts = {}) => {
  db.prepare('INSERT INTO notifications (user_id, message) VALUES (?, ?)').run(userId, message);
  if (opts.email === false) return;
  const u = db.prepare('SELECT email, name, email_notifications FROM users WHERE id = ?').get(userId);
  if (u && u.email_notifications) {
    sendMail(u.email, `Haggle Market: ${message.slice(0, 50)}`, `Hi ${u.name},\n\n${message}\n\nOpen Haggle Market to see more.`).catch(() => {});
  }
};
