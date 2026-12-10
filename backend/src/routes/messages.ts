import { Router } from 'express';
import { sendMessage, getConversation, getConversations } from '../controllers/messageController';
import { protect } from '../middleware/auth';
import { rateLimiters } from '../middleware/rateLimiter';

const router = Router();

router.post('/', protect, rateLimiters.messages, sendMessage);
router.get('/conversations', protect, getConversations);
router.get('/:userId', protect, getConversation);

export default router;
