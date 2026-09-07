import mongoose, { Schema, Document } from 'mongoose';

export interface IReviewDocument extends Document {
  doctor: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  appointment: mongoose.Types.ObjectId;
  familyMemberName?: string;
  familyMemberRelation?: string;
  rating: number;
  comment: string;
  doctorResponse?: string;
  createdAt: Date;
  updatedAt: Date;
}

const reviewSchema = new Schema<IReviewDocument>(
  {
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    appointment: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
    },
    familyMemberName: { type: String },
    familyMemberRelation: { type: String },
    rating: {
      type: Number,
      required: [true, 'التقييم مطلوب'],
      min: [1, 'التقييم يجب أن يكون 1 على الأقل'],
      max: [5, 'التقييم يجب أن يكون 5 كحد أقصى'],
    },
    comment: {
      type: String,
      maxlength: [1000, 'التعليق يجب أن لا يتجاوز 1000 حرف'],
      required: [true, 'التعليق مطلوب'],
    },
    doctorResponse: {
      type: String,
      maxlength: [1000, 'الرد يجب أن لا يتجاوز 1000 حرف'],
    },
  },
  {
    timestamps: true,
  }
);

reviewSchema.index({ doctor: 1, rating: -1 });
reviewSchema.index({ patient: 1 });
reviewSchema.index({ createdAt: -1 });

export default mongoose.model<IReviewDocument>('Review', reviewSchema);
