import { Router } from 'express';
import { districtAuth } from '../middleware/auth.js';
import {
  districtOverview, districtIncidents, districtTeams,
  districtBroadcasts, districtAuditLog, verifyNgo,
  districtNgoQueue, rejectNgo, updateShelterOccupancy, manualDispatch,
  districtCreateBroadcast,
} from '../controllers/districtController.js';
import { districtRunCallCleanup } from '../controllers/districtCallController.js';

// Protected by JWT (role: district_official). Everything here sits behind the district login.
const router = Router();
router.use(districtAuth);

router.get('/overview', districtOverview);
router.get('/incidents', districtIncidents);
router.get('/teams', districtTeams);
router.get('/broadcasts', districtBroadcasts);
router.get('/audit-log', districtAuditLog);
router.get('/ngos', districtNgoQueue);
router.post('/ngos/:id/verify', verifyNgo);
router.post('/ngos/:id/reject', rejectNgo);
router.patch('/shelters/:id', updateShelterOccupancy);
router.post('/alerts/:alertId/dispatch', manualDispatch);
router.post('/broadcasts', districtCreateBroadcast);
router.post('/calls/cleanup', districtRunCallCleanup);

export default router;