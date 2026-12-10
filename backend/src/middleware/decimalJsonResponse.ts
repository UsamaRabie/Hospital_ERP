import { Response, NextFunction, Request } from 'express';
import { toPlainNumbers } from '../models/plugins/decimalJson';

/* Money is stored as Decimal128. Documents already serialise through the schema
   transform, but aggregation results are plain objects that bypass it, so a
   $sum over a decimal field would reach the client as { $numberDecimal: "1.23" }
   and break every formatter. Convert the response body once, here, so the wire
   format stays exactly what it was: numbers. */
export function decimalJsonResponse(_req: Request, res: Response, next: NextFunction) {
  const json = res.json.bind(res);
  res.json = ((body: unknown) => json(toPlainNumbers(body))) as Response['json'];
  next();
}
