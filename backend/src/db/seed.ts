import { createGenAiClient, config, hasAiCredentials } from "../config.js";
import { hashPassword } from "../services/authService.js";
import { initializeSchema, pool, toPgVector } from "./pool.js";

interface KnowledgeSeed {
  docId: string;
  title: string;
  sourceType: "SOP_DOC" | "JIRA_HISTORY" | "SLACK_THREAD" | "SHIFT_NOTE";
  sourceRef: string;
  category: string;
  content: string;
  metadata: Record<string, unknown>;
}

const KNOWLEDGE_SEEDS: KnowledgeSeed[] = [
  {
    docId: "SOP-RET-04-3.2",
    title: "Electronics & Audio Wearables Open-Seal Return Inspection SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-RET-04 §3.2",
    category: "electronics_audio",
    content:
      "For electronics and audio wearables (earbuds, headphones, smartwatches) valued above INR 3,000 with an opened factory seal or damaged outer box: (1) Scan inner unit serial number and compare with order invoice serial_expected. (2) If serial matches and device passes power-on & accessory check, approve refund with 15% restocking deduction and route unit to RESTOCK_B_GRADE bin. (3) Never approve instant refund if inner charging case or unit is missing or scratched.",
    metadata: { department: "Returns QC", owner: "Ops Excellence", updated: "2026-10-12" },
  },
  {
    docId: "SOP-FRD-02-1.4",
    title: "Serial Number Mismatch & Return Swap Fraud Escalation Protocol",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-FRD-02 §1.4",
    category: "fraud_escalation",
    content:
      "CRITICAL SAFETY RULE: Whenever the physical serial number on a returned product or charging case does NOT match the order serial_expected or box sticker, immediately STOP refund approval. Set order return_status to HOLD_FRAUD_REVIEW, move the physical SKU to Quarantine Bay Q9 (QUARANTINED), create a P1 VENDOR_FRAUD Jira ticket citing the order ID and seller ID, and post a critical alert in #returns-fraud-alerts. Mandatory spoken read-back confirmation with the QC associate is required before writing the hold and Jira ticket.",
    metadata: { department: "Trust & Safety", severity: "P1", requiresConfirmation: true },
  },
  {
    docId: "SOP-COLD-07-2.1",
    title: "Cold-Chain & Perishable Leakage / Batch Defect Threshold SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-COLD-07 §2.1",
    category: "fmcg_perishable",
    content:
      "Leaking, bloated, or foul-smelling dairy and cold-chain FMCG returns must NEVER re-enter sellable inventory. Mark order return_status as QUARANTINED and dispose via bio-waste bin COLD-DISPOSAL-01. For orders under INR 2,000 with confirmed transit leakage, approve customer refund (APPROVED_REFUND_DAMAGED). Check inventory_batches.defect_rate_pct for the batch_code: if defect_rate_pct >= 4.0%, trigger full batch quarantine (QUARANTINE_HOLD) immediately, create a P1 BATCH_DEFECT Jira ticket, and alert #pune-fc-floor.",
    metadata: { department: "Cold-Chain QC", thresholdPct: 4.0 },
  },
  {
    docId: "SOP-APP-02-1.1",
    title: "Apparel Size Return & Hangtag / Mislabel Inspection SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-APP-02 §1.1",
    category: "apparel",
    content:
      "Apparel returns citing size mismatch pass Grade-A QC only if: (1) original brand MRP hangtag is intact, (2) garment has no stains, odor, or wash wear, and (3) inner collar/wash-care label size matches the outer polybag barcode. If verified clean, set return_status to APPROVED_REFUND and restock to RESTOCK_GRADE_A. If collar size differs from outer barcode (factory misprint), hold unit in QC-HOLD-TAG and escalate to vendor catalog team.",
    metadata: { department: "Apparel QC", updated: "2026-09-28" },
  },
  {
    docId: "SOP-ELEC-09-4.1",
    title: "High-Value Home Appliances DOA Bench Test & RTV SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-ELEC-09 §4.1",
    category: "home_appliance",
    content:
      "High-value kitchen and home appliances above INR 5,000 returned as DOA (Dead on Arrival) or Not Heating must undergo a 10-second wattage draw test at QC Bench #3. Confirm serial number matches invoice. If zero wattage draw is confirmed, mark order DEFECTIVE_RTV (Return to Vendor), approve customer replacement/refund, and raise a P2 BATCH_DEFECT Jira ticket for vendor credit note recovery.",
    metadata: { department: "Appliances QC", bench: "QC Bench #3" },
  },
  {
    docId: "SLACK-FRAUD-091",
    title: "Slack #returns-fraud-alerts — PixelMart BATCH-PM-09 Adhesive & Swap Alert",
    sourceType: "SLACK_THREAD",
    sourceRef: "#returns-fraud-alerts (Rohan Kulkarni)",
    category: "electronics_audio",
    content:
      "Rohan Kulkarni (Pune FC Shift Lead) posted: Heads up QC team—Seller PixelMart (SLR-PIXELMART) batch BATCH-PM-09 for Sony WF-C700N has 4 return cases this week where boxes look cleanly resealed with weak adhesive, but inner earbuds had swapped or mismatched serial numbers. Always inspect inner case serial vs box serial before clicking approve!",
    metadata: { channel: "#returns-fraud-alerts", author: "Rohan Kulkarni", batchCode: "BATCH-PM-09" },
  },
  {
    docId: "SLACK-FLOOR-092",
    title: "Slack #pune-fc-floor — MetroSport BATCH-MS-22 Collar Tag Misprint",
    sourceType: "SLACK_THREAD",
    sourceRef: "#pune-fc-floor (Sneha Joshi)",
    category: "apparel",
    content:
      "Sneha Joshi (Apparel QC Supervisor) posted: Quick alert on MetroSport batch BATCH-MS-22 (Nike Dri-FIT jackets). 6 units arrived with outer bag saying Size L while inner collar tag was stitched Size M. Verify inner collar tag before restocking!",
    metadata: { channel: "#pune-fc-floor", author: "Sneha Joshi", batchCode: "BATCH-MS-22" },
  },
  {
    docId: "JIRA-HIST-1018",
    title: "Historical Jira OPS-1018 — Premature Refund Loss on Seller PixelMart",
    sourceType: "JIRA_HISTORY",
    sourceRef: "Jira OPS-1018 (Resolved)",
    category: "fraud_escalation",
    content:
      "Past incident OPS-1018: Associates auto-approved 7 open-box audio returns from SLR-PIXELMART without checking inner unit serial numbers, causing INR 42,000 unrecoverable shrinkage. Corrective action mandated strict serial verification and immediate QUARANTINE-BAY-Q9 hold on any mismatch.",
    metadata: { ticketKey: "OPS-1018", sellerId: "SLR-PIXELMART", lossInr: 42000 },
  },
  {
    docId: "SOP-LMD-03-1.2",
    title: "Last-Mile Open-Box Delivery Refusal & OTP Verification SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-LMD-03 §1.2",
    category: "last_mile_open_box",
    content:
      "For PREPAID_OPEN_BOX or high-value electronics (> INR 3,000), riders must open the tamper-evident outer box in front of the customer BEFORE sharing or entering the open_box_otp. If the customer refuses inspection or rejects the item at the doorstep, NEVER hand over the parcel or share the OTP. Set delivery_status to REVERSE_PICKUP_SCHEDULED (or EXCEPTION_HOLD), log 'Open-Box Refusal Verified', and post an alert in #last-mile-dispatch.",
    metadata: { department: "Last-Mile Ops", requiresConfirmation: true },
  },
  {
    docId: "SOP-LMD-05-2.4",
    title: "Doorstep COD-to-UPI Payment Failure & Official Link SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-LMD-05 §2.4",
    category: "last_mile_payment",
    content:
      "When a COD customer has no cash or QR scan fails, riders MUST NEVER accept payments to their personal GPay/PhonePe/UPI ID. For orders up to INR 15,000, trigger resolve_delivery_exception with resend_upi_link=true and set delivery_status to UPI_LINK_SENT. Only hand over the parcel after the official OpsVoice payment link confirms paid; otherwise mark RESCHEDULED.",
    metadata: { department: "Last-Mile Finance", maxCodInr: 15000 },
  },
  {
    docId: "SOP-LMD-08-3.1",
    title: "Doorstep Transit Damage Claim & Replacement Protocol",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-LMD-08 §3.1",
    category: "last_mile_damage",
    content:
      "If fragile goods or appliances arrive visibly crushed or broken during doorstep open-box verification, instruct the rider to capture 2 photos in the rider app, set delivery_status to REVERSE_PICKUP_SCHEDULED, and create a P2 DAMAGED_TRANSIT Jira ticket for hub packaging audit. Assure the customer of a free 24-hour replacement dispatch.",
    metadata: { department: "Last-Mile Quality", priority: "P2" },
  },
  {
    docId: "SLACK-LMD-104",
    title: "Slack #last-mile-dispatch — Baner Zone Fake UPI Screenshot Warning",
    sourceType: "SLACK_THREAD",
    sourceRef: "#last-mile-dispatch (Deepak Kulkarni)",
    category: "last_mile_payment",
    content:
      "Deepak Kulkarni (Pune Fleet Captain) posted: Alert to all Baner-Balewadi-04 riders—2 COD orders above INR 4,000 saw fake UPI payment confirmation screenshots today. Never accept personal transfers or screenshots; always trigger official UPI payment link resend via OpsVoice!",
    metadata: { channel: "#last-mile-dispatch", zone: "Baner-Balewadi-04" },
  },
  {
    docId: "JIRA-HIST-1029",
    title: "Historical Jira OPS-1029 — Rider Personal UPI Reconciliation Loss",
    sourceType: "JIRA_HISTORY",
    sourceRef: "Jira OPS-1029 (Resolved)",
    category: "last_mile_payment",
    content:
      "Past incident OPS-1029: A rider accepted COD money on a personal UPI ID during network outage, causing settlement mismatch and customer dispute. Policy SOP-LMD-05 §2.4 strictly prohibits personal UPI acceptance.",
    metadata: { ticketKey: "OPS-1029", category: "last_mile_payment" },
  },
  {
    docId: "SOP-CAT-01-2.3",
    title: "Footwear & Leather Goods HSN Code & GST Classification SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-CAT-01 §2.3",
    category: "catalog_footwear",
    content:
      "Genuine leather footwear (including Kolhapuri leather chappals) valued above INR 1,000 must be listed under HSN 6403 (12% GST). HSN 6402 is strictly for rubber or plastic footwear and triggers automatic catalog block HSN_MISMATCH. Field reps on site may update hsn_code to 6403 and set compliance_status to FAST_TRACK_REVIEW only after verifying the seller's GST invoice and leather sole stamp.",
    metadata: { department: "Catalog Compliance", hsnExpected: "6403" },
  },
  {
    docId: "SOP-CAT-04-3.1",
    title: "Lithium-Ion Battery Hazmat Flag & BIS CRS Registration SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-CAT-04 §3.1",
    category: "catalog_electronics",
    content:
      "Powerbanks and Li-ion battery electronics require hazmat_flag=true, UN3481 Wh labeling (<100Wh), and a valid BIS CRS registration number before going live. Submissions blocked under HAZMAT_MISSING without a verified BIS number MUST NOT be moved to FAST_TRACK_REVIEW; keep BLOCKED_COMPLIANCE and raise a P2 QC_ESCALATION Jira ticket only if the seller requests hub hazmat re-labeling.",
    metadata: { department: "Hazmat & Catalog Safety", requiresBis: true },
  },
  {
    docId: "SOP-CAT-06-1.8",
    title: "Food, Honey & Ayurveda FSSAI License & Shelf-Life SOP",
    sourceType: "SOP_DOC",
    sourceRef: "SOP-CAT-06 §1.8",
    category: "catalog_consumables",
    content:
      "All edible items, honey, dairy, and Ayurvedic consumables require a valid 14-digit FSSAI license number printed on the pack plus a clear nutrition/expiry panel with at least 75% remaining shelf-life at inbound. Missing FSSAI keeps compliance_status at BLOCKED_COMPLIANCE until seller uploads updated packaging photos.",
    metadata: { department: "Food & FSSAI Compliance" },
  },
  {
    docId: "SLACK-CAT-205",
    title: "Slack #seller-onboarding-west — Kolhapuri Footwear HSN 6402 vs 6403 Alert",
    sourceType: "SLACK_THREAD",
    sourceRef: "#seller-onboarding-west (Kavita Patwardhan)",
    category: "catalog_footwear",
    content:
      "Kavita Patwardhan (Catalog Ops Lead) posted: Heads up field reps—9 Kolhapuri footwear SKUs from SLR-KOLHAPUR were auto-blocked this week because sellers picked HSN 6402 instead of 6403. Verify genuine leather stamp on invoice, fix HSN to 6403 via OpsVoice, and move to FAST_TRACK_REVIEW!",
    metadata: { channel: "#seller-onboarding-west", sellerId: "SLR-KOLHAPUR" },
  },
];

async function generateEmbedding(text: string): Promise<number[] | null> {
  if (!hasAiCredentials()) return null;
  const ai = createGenAiClient();
  const response = await ai.models.embedContent({
    model: config.embeddingModel,
    contents: text,
    config: {
      taskType: "RETRIEVAL_DOCUMENT",
      outputDimensionality: 768,
    },
  });
  return response.embeddings?.[0]?.values ?? null;
}

export async function seedDatabase(options?: { cleanReset?: boolean }): Promise<void> {
  await initializeSchema();

  if (options?.cleanReset) {
    // Clear dynamic demo data & shift notes while preserving users and active login sessions
    await pool.query(
      `TRUNCATE TABLE qc_logs, jira_tickets, slack_messages, audit_logs, conversation_messages, conversation_sessions RESTART IDENTITY CASCADE`
    );
    await pool.query(`DELETE FROM knowledge_chunks WHERE source_type = 'SHIFT_NOTE'`);
  }

  // Seed last-mile delivery exceptions (Option 2)
  const deliveries = [
    ["DLV-4091", "88501", "Suresh More", "Baner-Balewadi-04", "Siddharth Joshi", "Sony HT-S20R Soundbar", "electronics_audio", "PREPAID_OPEN_BOX", 12990, "OPEN_BOX_REFUSAL", "OUT_FOR_DELIVERY", "4829", null, "Customer questioning outer box seal at gate"],
    ["DLV-4098", "88504", "Prakash Jadhav", "Baner-Balewadi-04", "Rutuja Deshpande", "boAt Wave + Rockerz Bundle", "electronics_audio", "COD", 4499, "UPI_COD_DISPUTE", "OUT_FOR_DELIVERY", null, null, "Customer has no cash; offering personal GPay"],
    ["DLV-4105", "88509", "Ganesh Shinde", "Kothrud-Karve-02", "Ananya Gokhale", "Borosil Glassware Dinner Set (18pc)", "fragile_home", "PREPAID_OPEN_BOX", 3250, "TRANSIT_DAMAGE_CLAIM", "OUT_FOR_DELIVERY", "7310", null, "Outer carton corner crushed; rattling sound"],
    ["DLV-4112", "88515", "Kiran Pawar", "Wakad-Hinjewadi-07", "Omkar Kulkarni", "LG 20L Grill Microwave", "home_appliance", "COD", 8790, "ADDRESS_RESCHEDULE", "OUT_FOR_DELIVERY", null, null, "Customer unavailable at office gate until 6 PM"],
  ];

  for (const d of deliveries) {
    await pool.query(
      `INSERT INTO last_mile_deliveries
        (tracking_id, order_id, rider_name, route_zone, customer_name, product_name, category, payment_mode, amount_inr, exception_type, delivery_status, open_box_otp, upi_payment_link, rider_notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (tracking_id) DO UPDATE SET
        delivery_status = EXCLUDED.delivery_status,
        upi_payment_link = EXCLUDED.upi_payment_link,
        rider_notes = EXCLUDED.rider_notes,
        updated_at = NOW()`,
      d
    );
  }

  // Seed MSME seller onboarding & catalog compliance submissions (Option 3)
  const catalogItems = [
    ["CAT-701", "SLR-KOLHAPUR", "Mahalaxmi Leather Craft", "Snehal Deshmukh", "Kolhapuri Handcrafted Leather Chappal (Men, Tan)", "footwear_leather", "6402", 12, false, "HSN_MISMATCH: Declared HSN 6402 (rubber/plastic) on genuine leather footwear > INR 1,000", "BLOCKED_COMPLIANCE", "Seller at Kolhapur workshop with GST invoice"],
    ["CAT-702", "SLR-NASHIK", "Godavari Electronics", "Pranav Kulkarni", "VoltMax 10000mAh Li-Ion Fast Powerbank", "electronics_battery", "8507", 18, false, "HAZMAT_MISSING: Li-ion SKU missing hazmat_flag & BIS CRS ID", "BLOCKED_COMPLIANCE", "Seller does not have BIS R-number handy yet"],
    ["CAT-703", "SLR-PUNEHERB", "Mulshi Naturals Co-op", "Snehal Deshmukh", "Organic Forest Honey & Ashwagandha Pack (500g)", "ayurveda_consumables", "0409", 5, false, "FSSAI_MISSING: Label photo missing 14-digit FSSAI license & expiry batch", "BLOCKED_COMPLIANCE", "Awaiting updated jar label photo"],
    ["CAT-704", "SLR-NASHIK", "Yeola Weavers Guild", "Pranav Kulkarni", "Handloom Paithani Silk Dupatta (Magenta)", "apparel_handloom", "5007", 5, false, "IMAGE_SPEC: White background studio check pending; HSN verified", "BLOCKED_COMPLIANCE", "Needs re-shoot on pure white backdrop"],
    ["CAT-705", "SLR-SATARA", "Sahyadri Spice Co-op", "Snehal Deshmukh", "Satara Turmeric Curcumin Powder (1kg)", "ayurveda_consumables", "0910", 5, false, "FSSAI_CHECK: New FSSAI 11524036000412 uploaded; awaiting QA sign-off", "METADATA_UPDATED_PENDING_REVIEW", "14-digit FSSAI & 85% shelf-life photo attached"],
    ["CAT-706", "SLR-KOLHAPUR", "Mahalaxmi Leather Craft", "Snehal Deshmukh", "Kolhapuri Women Jari Leather Sandal (Maroon)", "footwear_leather", "6403", 12, false, "HSN_CORRECTED: Fixed from 6402 to 6403 after leather sole check", "FAST_TRACK_REVIEW", "GST invoice verified on site; fast-tracked"],
    ["CAT-707", "SLR-PUNEHERB", "Mulshi Naturals Co-op", "Pranav Kulkarni", "Pune Hand-Roasted Filter Coffee (500g)", "fmcg_food", "0901", 5, false, "ALL_CHECKS_PASSED: FSSAI, HSN 0901 & shelf-life 92% verified", "APPROVED_LIVE", "Listed and live for West region delivery"],
    ["CAT-708", "SLR-NASHIK", "Godavari Electronics", "Pranav Kulkarni", "VoltMax GaN 65W USB-C Wall Adapter", "electronics_adapter", "8504", 18, false, "BIS_VERIFIED: CRS R-41098211 validated; non-battery adapter", "APPROVED_LIVE", "BIS CRS ID verified; catalog approved live"],
  ];

  for (const c of catalogItems) {
    await pool.query(
      `INSERT INTO seller_catalog_submissions
        (submission_id, seller_id, seller_name, field_rep_name, sku_title, category, hsn_code, gst_rate_pct, hazmat_flag, rejection_reason, compliance_status, compliance_notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (submission_id) DO UPDATE SET
        hsn_code = EXCLUDED.hsn_code,
        gst_rate_pct = EXCLUDED.gst_rate_pct,
        hazmat_flag = EXCLUDED.hazmat_flag,
        compliance_status = EXCLUDED.compliance_status,
        compliance_notes = EXCLUDED.compliance_notes,
        updated_at = NOW()`,
      c
    );
  }

  // Seed inventory batches
  const batches = [
    ["BATCH-PM-09", "SKU-SNY-700N", "Sony WF-C700N Wireless Earbuds (Black)", "SLR-PIXELMART", "Pune-West-FC-02", 120, 112, 8, 6.67, "INSPECTION_REQUIRED"],
    ["BATCH-PM-11", "SKU-SAM-FE01", "Samsung Galaxy Buds FE (Graphite)", "SLR-PIXELMART", "Pune-West-FC-02", 80, 77, 3, 3.75, "ACTIVE"],
    ["BATCH-SY-14", "SKU-AML-2001", "Amul Gold Cold-Chain Ghee & Dairy Combo (2L)", "SLR-SAHYADRI", "Pune-West-FC-02", 250, 237, 13, 5.2, "ACTIVE"],
    ["BATCH-MS-22", "SKU-NIK-4410", "Nike Dri-FIT Running Jacket (Size L)", "SLR-METROSPORT", "Pune-West-FC-02", 90, 84, 6, 6.67, "INSPECTION_REQUIRED"],
    ["BATCH-AH-05", "SKU-PHL-9252", "Philips Air Fryer HD9252/90 (4.1L)", "SLR-APPLIANCEHUB", "Pune-West-FC-02", 45, 44, 1, 2.22, "ACTIVE"],
  ];

  for (const b of batches) {
    await pool.query(
      `INSERT INTO inventory_batches
        (batch_code, sku, product_name, seller_id, hub_location, total_units, available_units, quarantined_units, defect_rate_pct, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (batch_code) DO UPDATE SET
        available_units = EXCLUDED.available_units,
        quarantined_units = EXCLUDED.quarantined_units,
        defect_rate_pct = EXCLUDED.defect_rate_pct,
        status = EXCLUDED.status,
        updated_at = NOW()`,
      b
    );
  }

  // Seed return orders
  const orders = [
    ["88412", "Aarav Deshmukh", "SKU-SNY-700N", "Sony WF-C700N Wireless Earbuds (Black)", "electronics_audio", "SLR-PIXELMART", "PixelMart Retail Pvt Ltd", 7990, "2026-11-29", "Box seal opened; customer says outer tape tore", "PENDING_QC", "SNY700N-9941-IN", "BATCH-PM-09", "QC-BAY-A2", "Awaiting physical inspection"],
    ["88419", "Priya Patil", "SKU-AML-2001", "Amul Gold Cold-Chain Ghee & Dairy Combo (2L)", "fmcg_perishable", "SLR-SAHYADRI", "Sahyadri Fresh Distributors", 1450, "2026-12-01", "Seal leaked in transit and sour odor reported", "PENDING_QC", null, "BATCH-SY-14", "COLD-BAY-C1", "Held in cold-storage return bin"],
    ["88425", "Vikram Shinde", "SKU-NIK-4410", "Nike Dri-FIT Running Jacket (Size L)", "apparel", "SLR-METROSPORT", "MetroSport Official", 4299, "2026-11-30", "Size mismatch - feels like Medium", "PENDING_QC", null, "BATCH-MS-22", "APP-BAY-B4", "Polybag intact"],
    ["88431", "Neha Kulkarni", "SKU-PHL-9252", "Philips Air Fryer HD9252/90 (4.1L)", "home_appliance", "SLR-APPLIANCEHUB", "ApplianceHub West", 9490, "2026-11-28", "Not heating / Dead on Arrival", "PENDING_QC", "PHL9252-4402-MH", "BATCH-AH-05", "HV-BAY-D1", "Needs QC Bench #3 wattage test"],
    ["88440", "Kabir Nair", "SKU-SAM-FE01", "Samsung Galaxy Buds FE (Graphite)", "electronics_audio", "SLR-PIXELMART", "PixelMart Retail Pvt Ltd", 5999, "2026-12-01", "Wrong color / suspected tamper", "PENDING_QC", "SAMFE-7719-IN", "BATCH-PM-11", "QC-BAY-A3", "Pending open-box verification"],
  ];

  for (const o of orders) {
    await pool.query(
      `INSERT INTO orders
        (order_id, customer_name, sku, product_name, category, seller_id, seller_name, order_value_inr, delivery_date, return_reason, return_status, serial_expected, batch_code, bin_location, qc_notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (order_id) DO UPDATE SET
        return_status = EXCLUDED.return_status,
        bin_location = EXCLUDED.bin_location,
        qc_notes = EXCLUDED.qc_notes,
        updated_at = NOW()`,
      o
    );
  }

  // Seed historical Jira tickets (idempotent)
  const existingJira = await pool.query(`SELECT COUNT(*)::int AS cnt FROM jira_tickets`);
  if (existingJira.rows[0].cnt === 0) {
    await pool.query(
      `INSERT INTO jira_tickets (ticket_key, summary, description, priority, category, status, order_id, seller_id, cited_sources)
       VALUES
       ('OPS-1018', 'Serial mismatch shrinkage on PixelMart audio returns', '7 open-box audio returns approved without inner serial check causing INR 42,000 shrinkage.', 'P1', 'VENDOR_FRAUD', 'RESOLVED', '88104', 'SLR-PIXELMART', '["SOP-FRD-02 §1.4"]'::jsonb),
       ('OPS-1029', 'Rider personal UPI settlement dispute on COD order', 'Rider accepted personal UPI transfer violating SOP-LMD-05 §2.4; mandated official payment link only.', 'P2', 'QC_ESCALATION', 'RESOLVED', '88488', NULL, '["SOP-LMD-05 §2.4"]'::jsonb),
       ('OPS-1034', 'Sahyadri cold-chain seal integrity review', 'Elevated transit leakage reported across Pune-West hub cold-chain shipments.', 'P2', 'COLD_CHAIN_BREACH', 'IN_PROGRESS', '88390', 'SLR-SAHYADRI', '["SOP-COLD-07 §2.1"]'::jsonb)`
    );
  }

  // Seed Slack messages (idempotent)
  const existingSlack = await pool.query(`SELECT COUNT(*)::int AS cnt FROM slack_messages`);
  if (existingSlack.rows[0].cnt === 0) {
    await pool.query(
      `INSERT INTO slack_messages (channel, sender, role, message, severity, order_id)
       VALUES
       ('#returns-fraud-alerts', 'Rohan Kulkarni', 'Pune FC Shift Lead', 'Heads up QC team: Seller PixelMart (SLR-PIXELMART) batch BATCH-PM-09 for Sony WF-C700N has 4 return cases with resealed adhesive and swapped inner earbuds. Verify inner charging case serial vs invoice!', 'critical', NULL),
       ('#last-mile-dispatch', 'Deepak Kulkarni', 'Pune Fleet Captain', 'Alert to Baner-Balewadi-04 riders: 2 COD orders > INR 4,000 saw fake UPI payment confirmation screenshots today. Always trigger official OpsVoice UPI payment link resend!', 'warning', NULL),
       ('#seller-onboarding-west', 'Kavita Patwardhan', 'Catalog Ops Lead', '9 Kolhapuri footwear SKUs from SLR-KOLHAPUR got blocked for HSN 6402 vs 6403. Field reps: verify leather sole stamp & update HSN to 6403 for fast-track!', 'info', NULL),
       ('#pune-fc-floor', 'Sneha Joshi', 'Apparel QC Supervisor', 'Alert on MetroSport batch BATCH-MS-22 (Nike Dri-FIT Jacket): 6 units came with outer bag L and inner collar M. Check collar tag before restocking.', 'warning', NULL),
       ('#shift-handover', 'Mahesh Pawar', 'Night Shift Captain', 'Cold-chain bay C1 temp stabilized at 3.8C. Batch BATCH-SY-14 leakage count is climbing — monitor defect % closely.', 'info', NULL)`
    );
  }

  // Seed knowledge chunks + optional embeddings
  for (const item of KNOWLEDGE_SEEDS) {
    const embedding = await generateEmbedding(`${item.title}\n${item.sourceRef}\n${item.content}`);
    const vecStr = embedding ? toPgVector(embedding) : null;
    await pool.query(
      `INSERT INTO knowledge_chunks (doc_id, title, source_type, source_ref, category, content, metadata, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::vector)
       ON CONFLICT (doc_id) DO UPDATE SET
         title = EXCLUDED.title,
         source_type = EXCLUDED.source_type,
         source_ref = EXCLUDED.source_ref,
         category = EXCLUDED.category,
         content = EXCLUDED.content,
         metadata = EXCLUDED.metadata,
         embedding = COALESCE(EXCLUDED.embedding, knowledge_chunks.embedding)`,
      [
        item.docId,
        item.title,
        item.sourceType,
        item.sourceRef,
        item.category,
        item.content,
        JSON.stringify(item.metadata),
        vecStr,
      ]
    );
  }

  // Seed users: 1 Admin (Amit) and 2 Operators (Jay & Rohan)
  const seedUsers = [
    { username: "amit", displayName: "Amit", role: "admin", password: "amit123" },
    { username: "jay", displayName: "Jay", role: "operator", password: "jay123" },
    { username: "rohan", displayName: "Rohan", role: "operator", password: "rohan123" },
  ];
  for (const u of seedUsers) {
    await pool.query(
      `INSERT INTO users (username, display_name, role, password_hash, hub_location)
       VALUES ($1, $2, $3, $4, 'Pune-West-FC-02')
       ON CONFLICT (username) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         role = EXCLUDED.role,
         password_hash = EXCLUDED.password_hash`,
      [u.username, u.displayName, u.role, hashPassword(u.password)]
    );
  }

  // Seed historical operator conversations for Admin visibility demo (idempotent)
  const existingHist = await pool.query(`SELECT COUNT(*)::int AS cnt FROM conversation_sessions`);
  if (existingHist.rows[0].cnt === 0) {
    const userRows = await pool.query<{ id: number; username: string }>(
      `SELECT id, username FROM users WHERE username IN ('jay', 'rohan')`
    );
    const byName = new Map(userRows.rows.map((r) => [r.username, r.id]));
    const jayId = byName.get("jay");
    const rohanId = byName.get("rohan");

    if (jayId) {
      await pool.query(
        `INSERT INTO auth_sessions (token, user_id, created_at, expires_at, revoked_at)
         VALUES ('hist_token_jay_01', $1, NOW() - INTERVAL '1 day', NOW() - INTERVAL '12 hours', NOW() - INTERVAL '18 hours')
         ON CONFLICT (token) DO NOTHING`,
        [jayId]
      );
      await pool.query(
        `INSERT INTO conversation_sessions (id, auth_session_token, user_id, title, started_at, ended_at)
         VALUES ('hist-jay-88412', 'hist_token_jay_01', $1, 'Sony Earbuds #88412 Return QC (Shift A)', NOW() - INTERVAL '22 hours', NOW() - INTERVAL '21 hours 55 minutes')
         ON CONFLICT (id) DO NOTHING`,
        [jayId]
      );
      await pool.query(
        `INSERT INTO conversation_messages (conversation_id, role, content, created_at)
         VALUES
         ('hist-jay-88412', 'user', 'Bhai order 88412 cha Sony earbuds box seal tutlela aahe, refund approve karoon ka?', NOW() - INTERVAL '22 hours'),
         ('hist-jay-88412', 'tool', 'lookup_order_and_batch(88412) + search_enterprise_knowledge(SOP-RET-04 §3.2, SLACK-FRAUD-091)', NOW() - INTERVAL '21 hours 59 minutes'),
         ('hist-jay-88412', 'agent', 'SOP-RET-04 section 3.2 ani Rohan chya #returns-fraud-alerts slack alert nusar inner charging case serial SNY700N-9941-IN check kara.', NOW() - INTERVAL '21 hours 58 minutes'),
         ('hist-jay-88412', 'user', 'Ruko, inner serial match nahi ho raha hai!', NOW() - INTERVAL '21 hours 57 minutes'),
         ('hist-jay-88412', 'agent', 'SOP-FRD-02 section 1.4 pramane refund hold karun QUARANTINE-BAY-Q9 madhe pathva lagel. Confirm karoon ka?', NOW() - INTERVAL '21 hours 56 minutes')`
      );
    }

    if (rohanId) {
      await pool.query(
        `INSERT INTO auth_sessions (token, user_id, created_at, expires_at, revoked_at)
         VALUES ('hist_token_rohan_01', $1, NOW() - INTERVAL '2 days', NOW() - INTERVAL '36 hours', NOW() - INTERVAL '40 hours')
         ON CONFLICT (token) DO NOTHING`,
        [rohanId]
      );
      await pool.query(
        `INSERT INTO conversation_sessions (id, auth_session_token, user_id, title, started_at, ended_at)
         VALUES ('hist-rohan-88419', 'hist_token_rohan_01', $1, 'Cold-Chain Leakage #88419 Inspection', NOW() - INTERVAL '44 hours', NOW() - INTERVAL '43 hours 54 minutes')
         ON CONFLICT (id) DO NOTHING`,
        [rohanId]
      );
      await pool.query(
        `INSERT INTO conversation_messages (conversation_id, role, content, created_at)
         VALUES
         ('hist-rohan-88419', 'user', 'Order 88419 Amul dairy pack leak hot aahe, cold bay C1 madhe thevla aahe. Kay karaycha?', NOW() - INTERVAL '44 hours'),
         ('hist-rohan-88419', 'tool', 'lookup_order_and_batch(88419) + search_enterprise_knowledge(SOP-COLD-07 §2.1)', NOW() - INTERVAL '43 hours 59 minutes'),
         ('hist-rohan-88419', 'agent', 'SOP-COLD-07 nusar leaking dairy item COLD-DISPOSAL-01 madhe dispose kara. Batch BATCH-SY-14 cha defect rate 5.2% aahe—full batch quarantine karoon ka?', NOW() - INTERVAL '43 hours 58 minutes')`
      );
    }
  }

  console.log(
    `[Seed] Database initialized & seeded (${KNOWLEDGE_SEEDS.length} knowledge chunks, 5 orders, 5 batches). Embeddings ${
      hasAiCredentials() ? "generated via Gemini" : "deferred (no API key yet — keyword search active & auto-embeds once key is added)"
    }.`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[Seed Error]", err);
      process.exit(1);
    });
}
