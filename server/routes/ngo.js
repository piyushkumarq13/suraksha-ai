import { Router } from 'express';
import { ngoAuth } from '../middleware/auth.js';
import { upload } from '../services/storageService.js';
import {
  ngoDashboard, ngoDispatches, ngoTeamStatus, claimAlert, advanceDispatch,
  triagePost, getTriage,
} from '../controllers/ngoController.js';

// Protected by JWT (role: ngo). Everything here sits behind the NGO login.
const router = Router();
router.use(ngoAuth);

router.get('/dashboard', ngoDashboard);
router.get('/dispatches', ngoDispatches);
router.get('/team-status', ngoTeamStatus);

// Alert claiming → dispatch + smart route.
router.post('/alerts/:id/claim', claimAlert);
// Dispatch lifecycle (en_route → on_scene → completed).
router.post('/dispatches/:id/status', advanceDispatch);
// Victim triage (CV mock).
router.post(
  '/posts/:id/triage',
  upload.fields([
    { name: 'photos', maxCount: 1 },
    { name: 'video', maxCount: 1 },
  ]),
  triagePost
);
router.get('/posts/:id/triage', getTriage);

export default router;