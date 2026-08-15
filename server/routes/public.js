import { Router } from 'express';
import multer from 'multer';
import {
  getPublicStats, getShelters, getTrackedReport, getRiskFeed,
  verifyResponder, assistantChat, assistantHistory, getImpact, getPublicNgos,
  createDirectAlert,
} from '../controllers/publicController.js';
import { callStart, callTurn, callEnd, callTranscript, callTurnStream } from '../controllers/callController.js';

// AI-call turns may include a captured audio segment (webm/opus) from the
// browser's MediaRecorder. In-memory so nothing is written to disk.
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});

// Fully public citizen-facing endpoints. NO auth middleware here, ever.
const router = Router();

router.get('/stats', getPublicStats);
router.get('/shelters', getShelters);
router.get('/track/:token', getTrackedReport);
router.get('/risk', getRiskFeed);
router.get('/verify/:token', verifyResponder);
router.get('/impact', getImpact);
router.get('/ngos', getPublicNgos);
router.post('/direct-alert', createDirectAlert);
router.post('/assistant/chat', assistantChat);
router.get('/assistant/history', assistantHistory);

// AI Emergency Voice Call (Part B) — anonymous walkie-talkie session.
router.post('/call/start', callStart);
router.post('/call/turn', audioUpload.single('audio'), callTurn);
router.post('/call/turn/stream', audioUpload.single('audio'), callTurnStream);
router.post('/call/end', callEnd);
router.get('/call/transcript/:token', callTranscript);

export default router;