import { purgeExpiredCalls } from '../services/callRetentionService.js';

/**
 * District "Run cleanup now" — manually trigger the retention purge and return
 * the resulting retention_log + audit_log trail. Protected (districtAuth).
 */
export async function districtRunCallCleanup(req, res, next) {
  try {
    const result = await purgeExpiredCalls({
      actorType: 'district_official',
      actorId: req.user?.id ?? null,
      actorLabel: req.user?.email || 'district_official',
    });
    res.json({ ...result, run_by: req.user?.email || 'district_official' });
  } catch (err) {
    next(err);
  }
}