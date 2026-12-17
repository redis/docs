// EXAMPLE: iris_agent_memory_memory_etl
// HIDE_START
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
const EXTRACTOR_ID = process.env.EXTRACTOR_ID!;
const notes = "trip-notes.md";
if (!existsSync(notes)) {
  writeFileSync(notes, "Trip to Kyoto, April 3 to April 10. I am vegetarian and want to try local tofu dishes.\n");
}
// HIDE_END

// STEP_START memory-etl-submit
const accepted = await memory.createDocumentIngestion({
  documentId: "example-trip-notes",
  revision: "1",
  content: readFileSync(notes).toString("base64"),
  mediaType: "text/markdown",
  ownerId: OWNER_ID,
  extractorId: EXTRACTOR_ID,
  idempotencyKey: "example-trip-notes-revision-1",
});
const ingestionId = accepted.result.ingestionId;
console.log("Ingestion ID:", ingestionId);
// STEP_END

// STEP_START memory-etl-status
let status = (await memory.getDocumentIngestion(ingestionId)).ingestion.status;
for (let attempt = 0; !["SUCCEEDED", "PARTIAL", "FAILED"].includes(status.processing); attempt += 1) {
  if (attempt === 89) throw new Error(`Continue polling ingestion ${ingestionId}`);
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  status = (await memory.getDocumentIngestion(ingestionId)).ingestion.status;
}
console.log(status);
// STEP_END

// STEP_START memory-etl-outputs
const outputIds: string[] = [];
let cursor: string | undefined;
do {
  const page = await memory.listDocumentIngestionOutputs(ingestionId, 100, cursor);
  outputIds.push(...page.items);
  cursor = page.nextCursor;
} while (cursor);
console.log("Output memory IDs:", outputIds);
if (status.processing !== "SUCCEEDED") throw new Error(`Inspect ingestion ${ingestionId}: ${status.processing}`);
if (outputIds.length === 0) throw new Error("The extractor published no memories from this document.");
// STEP_END

// STEP_START memory-etl-provenance
const memoryId = outputIds[0];
let sourceCursor: string | undefined;
do {
  const links = await memory.listMemorySourceLinks(memoryId, 100, sourceCursor);
  for (const source of links.items) {
    console.log(source);
    let evidenceCursor = source.evidenceNextCursor;
    while (evidenceCursor) {
      const more = await memory.listMemorySourceEvidence(
        memoryId, source.sourceId, 100, evidenceCursor,
      );
      console.log(more.source);
      evidenceCursor = more.source.evidenceNextCursor;
    }
    if (source.kind !== "DOCUMENT") continue;
    let relatedCursor: string | undefined;
    do {
      const related = await memory.listSourceMemories(source.sourceId, OWNER_ID, 100, relatedCursor);
      for (const item of related.items) console.log("From the same source:", item.memoryId, item.text);
      relatedCursor = related.nextCursor;
    } while (relatedCursor);
  }
  sourceCursor = links.nextCursor;
} while (sourceCursor);
// STEP_END
