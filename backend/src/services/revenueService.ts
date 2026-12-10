import mongoose from 'mongoose';
import Appointment from '../models/Appointment';
import FinancialTransaction from '../models/FinancialTransaction';
import Visit from '../models/Visit';
import type { IInvoiceDocument } from '../models/Invoice';

/* Revenue is recognised from invoices only.
   Issuing an invoice posts one accrual entry for the whole document; payments
   post separate 'collection' entries against the same invoice. The partial
   unique index on {invoice} for type 'revenue' keeps this idempotent, so a
   retried issue never doubles the figure. */
export async function postInvoiceRevenue(
  invoice: IInvoiceDocument,
  actorId?: string
): Promise<void> {
  if (invoice.status === 'cancelled' || !invoice.invoiceNumber) return;

  let doctor: mongoose.Types.ObjectId | undefined;
  let department: mongoose.Types.ObjectId | undefined;
  let specialty: mongoose.Types.ObjectId | undefined;
  let branch: mongoose.Types.ObjectId | undefined;

  /* Attribution for the by-doctor / by-department report breakdowns. An
     invoice raised from an appointment carries all four; one raised from a
     visit carries the doctor; a walk-in invoice carries none. */
  if (invoice.appointment) {
    const appointment = await Appointment.findById(invoice.appointment).select(
      'doctor department specialty branch'
    );
    if (appointment) {
      doctor = appointment.doctor;
      department = appointment.department;
      specialty = appointment.specialty;
      branch = appointment.branch;
    }
  } else if (invoice.visit) {
    const visit = await Visit.findById(invoice.visit).select('doctor');
    if (visit) doctor = visit.doctor;
  }

  await FinancialTransaction.findOneAndUpdate(
    { invoice: invoice._id, type: 'revenue' },
    {
      $set: {
        type: 'revenue',
        source: 'invoice',
        amount: invoice.total,
        invoice: invoice._id,
        patient: invoice.patient,
        appointment: invoice.appointment,
        doctor,
        department,
        specialty,
        branch,
        transactionDate: invoice.issuedAt || new Date(),
        description: `إيراد الفاتورة ${invoice.invoiceNumber}`,
        ...(actorId && mongoose.isValidObjectId(actorId)
          ? { createdBy: new mongoose.Types.ObjectId(actorId) }
          : {}),
      },
    },
    { upsert: true }
  );
}

/* Cancelling an invoice withdraws its accrual entry, the same way deleting an
   expense removes its ledger row. A cancelled invoice can never have
   collections (cancelInvoice refuses once amountPaid > 0), so nothing else
   has to be reversed. */
export async function removeInvoiceRevenue(
  invoiceId: mongoose.Types.ObjectId | string
): Promise<void> {
  await FinancialTransaction.deleteOne({ invoice: invoiceId, type: 'revenue' });
}
