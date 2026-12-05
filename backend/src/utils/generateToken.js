/**
 * JWT creation and verification helpers.
 * Only minimal claims (sub = user id, role) are placed in the token.
 * Passwords, hashes, and medical data are never included.
 */
const jwt = require('jsonwebtoken');
const config = require('../config/env');

function generateToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
    },
    config.jwt.secret,
    {
      algorithm: 'HS256',
      expiresIn: config.jwt.expiresIn,
    }
  );
}

function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret, {
    algorithms: ['HS256'],
  });
}

module.exports = { generateToken, verifyToken };
