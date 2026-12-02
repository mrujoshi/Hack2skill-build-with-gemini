import { pool } from "../db/pool.js";

export async function lookupDelivery(identifier: string) {
  const clean = identifier.trim().replace(/^#/, "");
  const { rows } = await pool.query(
    `SELECT *
     FROM last_mile_deliveries
     WHERE UPPER(tracking_id) = UPPER($1)
        OR order_id = $1
        OR LOWER(rider_name) LIKE LOWER($2)
        OR LOWER(route_zone) LIKE LOWER($2)
     ORDER BY updated_at DESC
     LIMIT 5`,
    [clean, `%${clean}%`]
  );
  return {
    found: rows.length > 0,
    deliveries: rows,
  };
}

export async function resolveDeliveryException(params: {
  trackingId: string;
  deliveryStatus: string;
  riderNotes: string;
  resendUpiLink?: boolean;
}) {
  const { rows: existing } = await pool.query<{
    tracking_id: string;
    order_id: string;
    amount_inr: number;
  }>(
    `SELECT tracking_id, order_id, amount_inr FROM last_mile_deliveries WHERE UPPER(tracking_id) = UPPER($1) OR order_id = $1 LIMIT 1`,
    [params.trackingId.trim().replace(/^#/, "")]
  );

  if (existing.length === 0) {
    throw new Error(`Delivery ${params.trackingId} not found in Last-Mile Dispatch`);
  }

  const target = existing[0];
  const paymentLink = params.resendUpiLink
    ? `https://pay.opsvoice.demo/upi/${target.tracking_id}?order=${target.order_id}&amt=${target.amount_inr}`
    : null;

  const { rows: updated } = await pool.query(
    `UPDATE last_mile_deliveries
     SET delivery_status = $2,
         rider_notes = $3,
         upi_payment_link = COALESCE($4, upi_payment_link),
         updated_at = NOW()
     WHERE tracking_id = $1
     RETURNING *`,
    [target.tracking_id, params.deliveryStatus, params.riderNotes, paymentLink]
  );

  return {
    success: true,
    delivery: updated[0],
    generatedPaymentLink: paymentLink,
  };
}

export async function listDeliveriesSnapshot() {
  const { rows } = await pool.query(
    `SELECT * FROM last_mile_deliveries ORDER BY updated_at DESC, tracking_id ASC`
  );
  return rows;
}
