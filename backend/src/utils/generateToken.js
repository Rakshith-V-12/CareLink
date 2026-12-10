/**
 * JWT creation and verification helpers.
 * Only minimal claims (sub = user id, role, phv = one-way password-hash version
 * fingerprint for instant token revocation on password change) are placed in the token.
 * Passwords, raw hashes, and medical data are never included.
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

function computeTokenVersion(passwordHash) {
  if (!passwordHash) return undefined;
  return crypto.createHash('sha256').update(String(passwordHash)).digest('hex').slice(0, 12);
}

function generateToken(user) {
  const payload = {
    sub: user.id,
    role: user.role,
  };
  if (user.password_hash) {
    payload.phv = computeTokenVersion(user.password_hash);
  }
  return jwt.sign(payload, config.jwt.secret, {
    algorithm: 'HS256',
    expiresIn: config.jwt.expiresIn,
  });
}

function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret, {
    algorithms: ['HS256'],
  });
}

module.exports = { generateToken, verifyToken, computeTokenVersion };
