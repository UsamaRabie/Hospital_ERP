import jwt from 'jsonwebtoken';
import { config } from '../config/env';

/* `tv` is the account's token version at issue time. `protect` refuses a token
   whose version no longer matches the user record, which is what makes logout,
   a password change and a password reset end existing sessions. */
const generateToken = (id: string, role: string, tokenVersion = 0): string => {
  return jwt.sign({ id, role, tv: tokenVersion }, config.jwtSecret, {
    expiresIn: config.jwtExpire as jwt.SignOptions['expiresIn'],
  });
};

export default generateToken;
