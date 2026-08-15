import jwt from 'jsonwebtoken';
import { JWT_SECRET, JWT_EXPIRES_IN } from '../config/index.js';

export function signToken({ id, role }) {
  return jwt.sign({ sub: String(id), role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

/** Verify + decode a JWT. Throws on invalid/expired. */
export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}