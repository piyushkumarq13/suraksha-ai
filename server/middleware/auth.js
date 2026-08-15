import { verifyToken } from '../services/tokenService.js';

/**
 * Protects NGO and District Official API routes.
 * Citizens NEVER authenticate to browse/report — this middleware is only ever
 * mounted on the /api/ngo and /api/district route trees (never on citizen routes).
 */
export function requireAuth(roles) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    try {
      const payload = verifyToken(token);
      if (roles && !roles.includes(payload.role)) {
        return res.status(403).json({ error: 'Insufficient permissions for this role' });
      }
      req.user = { id: payload.sub, role: payload.role };
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

export const ngoAuth = requireAuth(['ngo']);
export const districtAuth = requireAuth(['district_official']);
