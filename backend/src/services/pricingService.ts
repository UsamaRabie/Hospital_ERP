import Service from '../models/Service';

/* One price for a consultation, and it lives in the services catalog.
   Online, phone and reception bookings all read it from here, so changing the
   price is a single edit to the CONSULTATION service and nothing else. */
export const CONSULTATION_SERVICE_CODE = 'CONSULTATION';

export async function getConsultationPrice(): Promise<number> {
  const service = await Service.findOne({
    code: CONSULTATION_SERVICE_CODE,
    active: true,
  }).select('defaultPrice');
  return service?.defaultPrice ?? 0;
}
