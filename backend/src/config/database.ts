import mongoose from 'mongoose';
import { config } from './env';
import { logger } from '../utils/logger';

const connectDB = async (): Promise<void> => {
  try {
    mongoose.set('strictQuery', true);

    /* Production connection pool settings:
       - bounded pool sized for a modular monolith behind 2-4 app instances
       - fail fast when the primary is unreachable
       - keep sockets alive to avoid reconnect storms */
    const conn = await mongoose.connect(config.mongoUri, {
      maxPoolSize: 50,
      minPoolSize: 5,
      serverSelectionTimeoutMS: 10_000,
      socketTimeoutMS: 45_000,
      connectTimeoutMS: 10_000,
      heartbeatFrequencyMS: 10_000,
      retryWrites: true,
    });

    logger.info(`MongoDB Connected: ${conn.connection.host}`);

    mongoose.connection.on('error', (err) => {
      logger.error(`MongoDB runtime error: ${err.message}`);
    });
    mongoose.connection.on('disconnected', () => {
      logger.error('MongoDB disconnected — driver will attempt automatic reconnection');
    });
  } catch (error) {
    logger.error(`Database connection failed: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
};

export default connectDB;
