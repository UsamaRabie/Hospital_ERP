import { Request, Response, NextFunction } from 'express';
import { ValidationChain, validationResult } from 'express-validator';

/**
 * Runs express-validator chains and short-circuits with 400 on failure.
 * Usage: router.post('/x', validate([...chains]), handler)
 */
export const validate = (chains: ValidationChain[]) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    for (const chain of chains) {
      await chain.run(req);
    }
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const messages = errors.array().map((e) => e.msg).join('، ');
      res.status(400).json({ success: false, message: messages, errors: errors.array() });
      return;
    }
    next();
  };
};
