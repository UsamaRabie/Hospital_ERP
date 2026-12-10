import { Router } from 'express';
import { generateLink, unlinkTelegram, getStatus, testBot } from '../controllers/telegramController';
import { protect } from '../middleware/auth';
import { rateLimiters } from '../middleware/rateLimiter';

const router = Router();

router.get('/status', protect, getStatus);
router.post('/link', protect, generateLink);
router.delete('/unlink', protect, unlinkTelegram);
router.post('/test', protect, rateLimiters.telegramTest, testBot);

export default router;
