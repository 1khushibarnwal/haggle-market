const nodemailer = require('nodemailer');
const db = require('../db');

let transport = null;
function getTransport() {
  if (!process.env.SMTP_HOST) return null; // no SMTP configured: emails are only logged
  if (!transport) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST, port, secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

async function sendMail(to, subject, text) {
  const log = (status) => db.prepare('INSERT INTO emails (to_email, subject, body, status) VALUES (?, ?, ?, ?)').run(to, subject, text, status);
  const t = getTransport();
  if (!t) return log('logged (no SMTP)');
  try {
    await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text });
    log('sent');
  } catch (e) {
    console.warn('Email failed:', e.message);
    log('failed');
  }
}
module.exports = { sendMail };
