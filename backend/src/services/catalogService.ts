import { pool } from "../db/pool.js";

export async function lookupCatalogSubmission(identifier: string) {
  const clean = identifier.trim().replace(/^#/, "");
  const { rows } = await pool.query(
    `SELECT *
     FROM seller_catalog_submissions
     WHERE UPPER(submission_id) = UPPER($1)
        OR UPPER(seller_id) = UPPER($1)
        OR LOWER(seller_name) LIKE LOWER($2)
        OR LOWER(sku_title) LIKE LOWER($2)
     ORDER BY updated_at DESC
     LIMIT 5`,
    [clean, `%${clean}%`]
  );
  return {
    found: rows.length > 0,
    submissions: rows,
  };
}

export async function updateCatalogCompliance(params: {
  submissionId: string;
  complianceStatus: string;
  complianceNotes: string;
  hsnCode?: string;
  gstRatePct?: number;
  hazmatFlag?: boolean;
}) {
  const cleanId = params.submissionId.trim().replace(/^#/, "");
  const { rows: updated } = await pool.query(
    `UPDATE seller_catalog_submissions
     SET compliance_status = $2,
         compliance_notes = $3,
         hsn_code = COALESCE($4, hsn_code),
         gst_rate_pct = COALESCE($5, gst_rate_pct),
         hazmat_flag = COALESCE($6, hazmat_flag),
         updated_at = NOW()
     WHERE UPPER(submission_id) = UPPER($1)
     RETURNING *`,
    [
      cleanId,
      params.complianceStatus,
      params.complianceNotes,
      params.hsnCode ?? null,
      params.gstRatePct ?? null,
      typeof params.hazmatFlag === "boolean" ? params.hazmatFlag : null,
    ]
  );

  if (updated.length === 0) {
    throw new Error(`Catalog submission ${params.submissionId} not found`);
  }

  return {
    success: true,
    submission: updated[0],
  };
}

export async function listCatalogSnapshot() {
  const { rows } = await pool.query(
    `SELECT * FROM seller_catalog_submissions ORDER BY updated_at DESC, submission_id ASC`
  );
  return rows;
}
