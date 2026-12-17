// EXAMPLE: iris_agent_memory_ingestion_webhooks
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START ingestion-webhooks-test-create
const suffix = crypto.randomUUID().slice(0, 12);
const request = {
  idempotencyKey: `example-hook-request-${suffix}`,
  memories: [{
    memoryId: `example-hook-test-${suffix}`,
    ownerId: OWNER_ID,
    text: "[reject] synthetic webhook test",
  }],
};
const first = await memory.bulkCreateLongTermMemories(request);
console.log("Created:", first.created);
for (const error of first.errors ?? []) console.log("Not created:", error);

const retry = await memory.bulkCreateLongTermMemories(request);
console.log("Identical retry returns the same result:",
  JSON.stringify(retry.created) === JSON.stringify(first.created));
// STEP_END

// STEP_START ingestion-webhooks-status
let cursor: string | undefined;
let firstEventId: string | undefined;
do {
  const page = await memory.listIngestionHookStatuses(20, cursor);
  for (const event of page.items) {
    console.log(event.eventId, event.path, event.state, event.applyState);
    firstEventId ??= event.eventId;
  }
  cursor = page.nextCursor;
} while (cursor);

if (firstEventId) {
  const detail = await memory.getIngestionHookStatus(firstEventId);
  console.log(detail.status);
}
// STEP_END

// HIDE_START
if (first.created.length > 0) await memory.bulkDeleteLongTermMemories({ memoryIds: first.created });
// HIDE_END
