import mongoose, { Schema } from 'mongoose';

/* Database-backed sequence generator (see counterService).
   One document per key, incremented atomically — safe under concurrency,
   unlike timestamp-based numbering. The _id is the counter KEY (a string),
   so we type the document loosely here. */
interface ICounterDoc {
  _id: string;
  seq: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const counterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0, min: 0 },
  },
  { versionKey: false }
);

export default (mongoose.models.Counter as mongoose.Model<ICounterDoc>) ||
  mongoose.model<ICounterDoc>('Counter', counterSchema);
