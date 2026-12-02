import { pool } from "../db/pool.js";

export async function lookupOrderAndBatch(identifier: string) {
  const clean = identifier.trim().replace(/^#/, "");
  const { rows: orderRows } = await pool.query(
    `SELECT o.*,
            b.total_units,
            b.available_units,
            b.quarantined_units,
            b.defect_rate_pct,
            b.status AS batch_status,
            b.hub_location
     FROM orders o
     LEFT JOIN inventory_batches b ON o.batch_code = b.batch_code
     WHERE o.order_id = $1 OR UPPER(o.sku) = UPPER($1) OR UPPER(o.batch_code) = UPPER($1)
     LIMIT 5`,
    [clean]
  );

  if (orderRows.length === 0) {
    // Try direct batch lookup
    const { rows: batchRows } = await pool.query(
      `SELECT * FROM inventory_batches WHERE UPPER(batch_code) = UPPER($1) OR UPPER(sku) = UPPER($1) LIMIT 5`,
      [clean]
    );
    return { found: batchRows.length > 0, orders: [], batches: batchRows, recentQcLogs: [] };
  }

  const orderIds = orderRows.map((r) => r.order_id);
  const { rows: qcRows } = await pool.query(
    `SELECT * FROM qc_logs WHERE order_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT 10`,
    [orderIds]
  );

  return {
    found: true,
    orders: orderRows,
    batches: [],
    recentQcLogs: qcRows,
  };
}

export async function updateOrderQcStatus(params: {
  orderId: string;
  returnStatus: string;
  binLocation: string;
  reason: string;
  inspectorNote?: string;
  languageDetected?: string;
  quarantineUnitsDelta?: number;
  quarantineEntireBatch?: boolean;
}) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: updatedOrders } = await client.query(
      `UPDATE orders
       SET return_status = $2,
           bin_location = $3,
           qc_notes = $4,
           updated_at = NOW()
       WHERE order_id = $1
       RETURNING *`,
      [
        params.orderId,
        params.returnStatus,
        params.binLocation,
        params.inspectorNote || params.reason,
      ]
    );

    if (updatedOrders.length === 0) {
      throw new Error(`Order ${params.orderId} not found in WMS`);
    }

    const order = updatedOrders[0];

    const { rows: logRows } = await client.query(
      `INSERT INTO qc_logs (order_id, sku, decision, reason, inspector_note, language_detected, confirmed_by_voice)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       RETURNING *`,
      [
        order.order_id,
        order.sku,
        params.returnStatus,
        params.reason,
        params.inspectorNote || "",
        params.languageDetected || "Hindi+Marathi+English",
      ]
    );

    let updatedBatch = null;
    const delta = params.quarantineUnitsDelta ?? (params.returnStatus.includes("QUARANTIN") || params.returnStatus.includes("HOLD") ? 1 : 0);

    if (delta > 0 || params.quarantineEntireBatch) {
      const { rows: batchRows } = await client.query(
        `UPDATE inventory_batches
         SET quarantined_units = quarantined_units + $2,
             available_units = GREATEST(0, available_units - $2),
             status = CASE WHEN $3 THEN 'QUARANTINE_HOLD' ELSE status END,
             updated_at = NOW()
         WHERE batch_code = $1
         RETURNING *`,
        [order.batch_code, delta, Boolean(params.quarantineEntireBatch)]
      );
      updatedBatch = batchRows[0] || null;
    }

    await client.query("COMMIT");
    return {
      success: true,
      order,
      qcLog: logRows[0],
      updatedBatch,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getWmsSnapshot() {
  const [ordersRes, batchesRes, logsRes] = await Promise.all([
    pool.query(`SELECT * FROM orders ORDER BY updated_at DESC, order_id ASC`),
    pool.query(`SELECT * FROM inventory_batches ORDER BY updated_at DESC, batch_code ASC`),
    pool.query(`SELECT * FROM qc_logs ORDER BY created_at DESC LIMIT 20`),
  ]);
  return {
    orders: ordersRes.rows,
    batches: batchesRes.rows,
    qcLogs: logsRes.rows,
  };
}
