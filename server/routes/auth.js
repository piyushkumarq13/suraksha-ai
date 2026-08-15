import { Router } from 'express';
import auth from '../controllers/authController.js';

// Auth routes are public. They ONLY issue JWT for NGO / District / (optional) Citizen.
// No citizen-facing feature depends on these.
const router = Router();

// --- NGO ---
router.post('/ngo/register', auth.registerNgo);                 // open registration, no login
router.post('/ngo/login', auth.ngoPasswordStep);                 // step 1: email+password
router.post('/ngo/verify-otp', auth.ngoOtpStep);                 // step 2: 6-digit code

// --- District official ---
router.post('/district/login', auth.districtPasswordStep);        // step 1: email+password
router.post('/district/verify-otp', auth.districtOtpStep);        // step 2: 6-digit code

// --- Optional citizen magic-code (purely a convenience; nothing is gated by it) ---
router.post('/citizen/request', auth.citizenRequestOtp);
router.post('/citizen/verify', auth.citizenVerifyOtp);
router.get('/citizen/me', auth.citizenMe);

export default router;