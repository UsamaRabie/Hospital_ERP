import jwt from 'jsonwebtoken';
import { config } from '../config/env';

const generateToken = (id: string, role: string): string => {
  return jwt.sign({ id, role }, config.jwtSecret, {
    expiresIn: config.jwtExpire as jwt.SignOptions['expiresIn'],
  });
};

export default generateToken;
