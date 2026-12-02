import { config, createGenAiClient, hasAiCredentials } from "../config.js";
import { pool, toPgVector } from "../db/pool.js";

export interface KnowledgeResult {
  docId: string;
  title: string;
  sourceType: string;
  sourceRef: string;
  category: string;
  content: string;
  score: number;
  metadata: Record<string, unknown>;
}

async function embedText(
  text: string,
  taskType: "RETRIEVAL_QUERY" | "RETRIEVAL_DOCUMENT"
): Promise<number[] | null> {
  if (!hasAiCredentials()) return null;
  try {
    const ai = createGenAiClient();
    const res = await ai.models.embedContent({
      model: config.embeddingModel,
      contents: text,
      config: {
        taskType,
        outputDimensionality: 768,
      },
    });
    return res.embeddings?.[0]?.values ?? null;
  } catch (err) {
    console.warn("[KnowledgeService] Embedding fallback to keyword search:", err);
    return null;
  }
}

export async function ensureMissingEmbeddings(): Promise<number> {
  if (!hasAiCredentials()) return 0;
  const { rows } = await pool.query<{
    id: number;
    title: string;
    source_ref: string;
    content: string;
  }>(
    `SELECT id, title, source_ref, content FROM knowledge_chunks WHERE embedding IS NULL LIMIT 50`
  );
  let updated = 0;
  for (const row of rows) {
    const vec = await embedText(
      `${row.title}\n${row.source_ref}\n${row.content}`,
      "RETRIEVAL_DOCUMENT"
    );
    if (vec) {
      await pool.query(
        `UPDATE knowledge_chunks SET embedding = $1::vector WHERE id = $2`,
        [toPgVector(vec), row.id]
      );
      updated += 1;
    }
  }
  return updated;
}

export async function searchEnterpriseKnowledge(
  query: string,
  sourceTypeFilter?: string,
  limit = 4
): Promise<KnowledgeResult[]> {
  await ensureMissingEmbeddings();
  const queryVec = await embedText(query, "RETRIEVAL_QUERY");

  if (queryVec) {
    const vecStr = toPgVector(queryVec);
    const params: unknown[] = [vecStr, query, limit];
    const filterSql =
      sourceTypeFilter && sourceTypeFilter !== "ALL"
        ? `AND source_type = $4`
        : "";
    if (filterSql) params.push(sourceTypeFilter);

    const { rows } = await pool.query<{
      doc_id: string;
      title: string;
      source_type: string;
      source_ref: string;
      category: string;
      content: string;
      metadata: Record<string, unknown>;
      score: number;
    }>(
      `SELECT
         doc_id,
         title,
         source_type,
         source_ref,
         category,
         content,
         metadata,
         (
           (1 - (embedding <=> $1::vector)) * 0.72 +
           LEAST(ts_rank_cd(search_tsv, websearch_to_tsquery('english', $2)), 1.0) * 0.28
         ) AS score
       FROM knowledge_chunks
       WHERE embedding IS NOT NULL
       ${filterSql}
       ORDER BY score DESC
       LIMIT $3`,
      params
    );

    if (rows.length > 0) {
      return rows.map((r) => ({
        docId: r.doc_id,
        title: r.title,
        sourceType: r.source_type,
        sourceRef: r.source_ref,
        category: r.category,
        content: r.content,
        score: Number(r.score.toFixed(3)),
        metadata: r.metadata,
      }));
    }
  }

  // Keyword / full-text fallback if embeddings aren't available yet
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9_-]+/)
    .filter((t) => t.length >= 3)
    .slice(0, 6);

  const likeConditions = tokens.map(
    (_, idx) => `(title || ' ' || source_ref || ' ' || content) ILIKE $${idx + 2}`
  );
  const whereLikes =
    likeConditions.length > 0 ? `(${likeConditions.join(" OR ")})` : "TRUE";

  const params: unknown[] = [
    query,
    ...tokens.map((t) => `%${t}%`),
    limit,
  ];
  const filterIdx = params.length + 1;
  const filterSql =
    sourceTypeFilter && sourceTypeFilter !== "ALL"
      ? `AND source_type = $${filterIdx}`
      : "";
  if (filterSql) params.push(sourceTypeFilter);

  const { rows } = await pool.query<{
    doc_id: string;
    title: string;
    source_type: string;
    source_ref: string;
    category: string;
    content: string;
    metadata: Record<string, unknown>;
    score: number;
  }>(
    `SELECT
       doc_id,
       title,
       source_type,
       source_ref,
       category,
       content,
       metadata,
       GREATEST(ts_rank_cd(search_tsv, plainto_tsquery('english', $1)), 0.35) AS score
     FROM knowledge_chunks
     WHERE ${whereLikes}
     ${filterSql}
     ORDER BY score DESC, created_at DESC
     LIMIT $${tokens.length + 2}`,
    params
  );

  return rows.map((r) => ({
    docId: r.doc_id,
    title: r.title,
    sourceType: r.source_type,
    sourceRef: r.source_ref,
    category: r.category,
    content: r.content,
    score: Number(Number(r.score).toFixed(3)),
    metadata: r.metadata,
  }));
}

export async function captureShiftNote(params: {
  title: string;
  observation: string;
  category: string;
  author?: string;
}): Promise<KnowledgeResult> {
  const docId = `SHIFT-${Date.now().toString().slice(-6)}`;
  const author = params.author || "QC Floor Associate (Voice Capture)";
  const sourceRef = `Shift Note · ${author}`;
  const fullText = `${params.title}\n${sourceRef}\n${params.observation}`;
  const vec = await embedText(fullText, "RETRIEVAL_DOCUMENT");

  const { rows } = await pool.query<{
    doc_id: string;
    title: string;
    source_type: string;
    source_ref: string;
    category: string;
    content: string;
    metadata: Record<string, unknown>;
  }>(
    `INSERT INTO knowledge_chunks (doc_id, title, source_type, source_ref, category, content, metadata, embedding)
     VALUES ($1, $2, 'SHIFT_NOTE', $3, $4, $5, $6::jsonb, $7::vector)
     RETURNING doc_id, title, source_type, source_ref, category, content, metadata`,
    [
      docId,
      params.title,
      sourceRef,
      params.category,
      params.observation,
      JSON.stringify({ capturedVia: "voice", author, createdAt: new Date().toISOString() }),
      vec ? toPgVector(vec) : null,
    ]
  );

  const row = rows[0];
  return {
    docId: row.doc_id,
    title: row.title,
    sourceType: row.source_type,
    sourceRef: row.source_ref,
    category: row.category,
    content: row.content,
    score: 1,
    metadata: row.metadata,
  };
}

export async function listKnowledgeChunks() {
  const { rows } = await pool.query(
    `SELECT doc_id, title, source_type, source_ref, category, content, metadata,
            (embedding IS NOT NULL) AS has_embedding, created_at
     FROM knowledge_chunks
     ORDER BY CASE WHEN source_type = 'SHIFT_NOTE' THEN 0 ELSE 1 END, created_at DESC`
  );
  return rows;
}
