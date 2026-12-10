import 'express-async-errors';
import 'dotenv/config';
/* Fixes the process timezone before anything else runs, so every day boundary
   is computed in the hospital's zone whatever the host is set to. */
import './config/timezone';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import http from 'http';
import mongoose from 'mongoose';
import helmet from 'helmet';
import hpp from 'hpp';
import jwt from 'jsonwebtoken';
import mongoSanitize from 'express-mongo-sanitize';
import { rateLimiters } from './middleware/rateLimiter';
import { decimalJsonResponse } from './middleware/decimalJsonResponse';
import { Server } from 'socket.io';
import connectDB from './config/database';
import { config } from './config/env';
import configureCloudinary from './config/cloudinary';
import { errorHandler, notFound } from './middleware/errorHandler';
import { csrfProtect } from './middleware/csrf';
import { normalizePagination } from './middleware/pagination';
import { setIO } from './utils/socket';
import { logger } from './utils/logger';
import User from './models/User';

import authRoutes from './routes/auth';
import doctorRoutes from './routes/doctors';
import appointmentRoutes from './routes/appointments';
import notificationRoutes from './routes/notifications';
import messageRoutes from './routes/messages';
import adminRoutes from './routes/admin';
import patientRoutes from './routes/patients';
import telegramRoutes from './routes/telegram';
import hospitalRoutes from './routes/hospital';
import doctorAdminRoutes from './routes/doctorAdmin';
import patientsAdminRoutes from './routes/patientsAdmin';
import visitRoutes from './routes/visits';
import prescriptionRoutes from './routes/prescriptions';
import employeeRoutes from './routes/employees';
import financeRoutes from './routes/finance';
import auditRoutes from './routes/audit';
import dashboardRoutes from './routes/dashboard';
import { initializeBot } from './utils/telegramBot';
import { startReminderScheduler } from './utils/reminderScheduler';
import servicesRoutes from './routes/services';
import invoicesRoutes from './routes/invoices';
import paymentsRoutes from './routes/payments';
import medicationsRoutes from './routes/medications';
import pharmacyRoutes from './routes/pharmacy';
import diagnosticsRoutes from './routes/diagnostics';
import hrRoutes from './routes/hr';
import hrPhase15Routes from './routes/hrPhase15';
import inventoryRoutes from './routes/inventory';
import procurementRoutes from './routes/procurement';
import insuranceRoutes from './routes/insurance';
import accountingRoutes from './routes/accounting';
import treasuryRoutes from './routes/treasury';
import expensesRoutes from './routes/expenses';
import supplierSettlementsRoutes from './routes/supplierSettlements';
import analyticsRoutes from './routes/analytics';
import inpatientRoutes from './routes/inpatient';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: config.frontendUrl,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
  },
});

setIO(io);

/* Only proxies an operator explicitly declares (TRUST_PROXY) may set the
   client IP. With the default of 0, X-Forwarded-For is ignored entirely, so a
   caller cannot spoof its address into the rate limiter or the audit log. */
app.set('trust proxy', config.trustProxy);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(cors({ origin: config.frontendUrl, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(mongoSanitize());
/* Cookie-authenticated writes must echo the CSRF token; see middleware/csrf. */
app.use('/api', csrfProtect);
app.use(hpp());
/* Keep money decimal fields as plain numbers on the wire */
app.use(decimalJsonResponse);

if (config.env !== 'production') {
  app.use(morgan('dev'));
}

/* Global API rate limiting */
app.use('/api', rateLimiters.global);
/* Clamp client-supplied page/limit for every list endpoint */
app.use('/api', normalizePagination);
/* Stricter limits on auth + booking */
app.use('/api/auth/login', rateLimiters.login);
app.use('/api/auth/register', rateLimiters.register);

app.use('/api/auth', authRoutes);
app.use('/api/hospital', hospitalRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/doctors-admin', doctorAdminRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/staff-patients', patientsAdminRoutes);
app.use('/api/visits', visitRoutes);
app.use('/api/prescriptions', prescriptionRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/telegram', telegramRoutes);
app.use('/api/services', servicesRoutes);
app.use('/api/invoices', invoicesRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/medications', medicationsRoutes);
app.use('/api/pharmacy', pharmacyRoutes);
app.use('/api/diagnostics', diagnosticsRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/hr', hrPhase15Routes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/procurement', procurementRoutes);
app.use('/api/insurance', insuranceRoutes);
app.use('/api/accounting', accountingRoutes);
app.use('/api/treasury', treasuryRoutes);
app.use('/api/expenses', expensesRoutes);
app.use('/api/supplier-settlements', supplierSettlementsRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/inpatient', inpatientRoutes);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'OK', message: 'Hospital ERP API is running' });
});

app.use(notFound);
app.use(errorHandler);

/* Every socket must authenticate with a JWT before joining any room.
   Clients can only ever receive events addressed to their own user id. */
io.use(async (socket, next) => {
  try {
    let token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      /* Browser clients authenticate with the httpOnly session cookie. */
      const raw = socket.handshake.headers?.cookie;
      if (raw) {
        for (const part of raw.split(';')) {
          const idx = part.indexOf('=');
          if (idx !== -1 && part.slice(0, idx).trim() === 'token') {
            token = decodeURIComponent(part.slice(idx + 1).trim());
            break;
          }
        }
      }
    }
    if (!token) return next(new Error('unauthorized'));
    const decoded = jwt.verify(token, config.jwtSecret) as { id?: string; tv?: number };
    if (!decoded?.id) return next(new Error('unauthorized'));
    /* Same revocation rule as the HTTP API: a deactivated account, or one whose
       sessions were revoked, cannot open a socket either. */
    const user = await User.findById(decoded.id).select('+tokenVersion');
    if (!user || !user.isActive) return next(new Error('unauthorized'));
    if (Number(decoded.tv || 0) !== Number(user.tokenVersion || 0)) return next(new Error('unauthorized'));
    socket.data.userId = String(decoded.id);
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

io.on('connection', (socket) => {
  const userId = socket.data.userId as string;
  socket.join(userId);
  logger.info(`socket connected`, { userId });

  /* Typing indicators: sender identity comes from the authenticated
     session, never from the client payload. */
  socket.on('typing', (data: { receiverId: string }) => {
    if (data?.receiverId) io.to(data.receiverId).emit('typing', { userId });
  });

  socket.on('stopTyping', (data: { receiverId: string }) => {
    if (data?.receiverId) io.to(data.receiverId).emit('stopTyping', { userId });
  });

  socket.on('disconnect', () => {
    logger.info(`socket disconnected`, { userId });
  });
});

const startServer = async () => {
  await connectDB();
  configureCloudinary();
  startReminderScheduler();
  await initializeBot();

  server.listen(config.port, () => {
    logger.info(`Server running on port ${config.port}`);
  });
};

startServer().catch((err) => {
  logger.error('fatal: server failed to start', { message: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});

/* ---- Graceful shutdown & last-resort safety nets ---- */
let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received — draining connections`);
  try {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.connection.close();
    logger.info('shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error('error during shutdown', { message: err instanceof Error ? err.message : String(err) });
    process.exit(1);
  }
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error('unhandledRejection', { reason: reason instanceof Error ? reason.message : String(reason) });
});

export { io };
export default app;
