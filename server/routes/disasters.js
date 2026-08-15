import { Router } from 'express';
import { upload } from '../services/storageService.js';
import {
  createDisaster, confirmDisaster, getActivePosts, getTracked, voiceReport,
} from '../controllers/disasterController.js';

// Fully public citizen-facing endpoints. NO auth middleware here, ever.
const router = Router();

// File-bearing (multipart) create for the full form AND the Quick SOS.
router.post(
  '/',
  upload.fields([
    { name: 'photos', maxCount: 3 },
    { name: 'video', maxCount: 1 },
  ]),
  createDisaster
);
// Multilingual voice SOS line (JSON: transcript, language, lat, lng).
router.post('/voice', voiceReport);
router.post('/:id/confirm', confirmDisaster);
router.get('/active', getActivePosts);
router.get('/track/:token', getTracked);

export default router;