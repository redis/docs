// EXAMPLE: iris_agent_memory_long_term_memory_update
// HIDE_START
import { AgentMemoryError } from "@redis-iris/agent-memory/models/errors";
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
const MEMORY_ID = "example-seat-preference";

await memory.bulkCreateLongTermMemories({
  memories: [{
    memoryId: MEMORY_ID,
    ownerId: OWNER_ID,
    text: "The user prefers a window seat.",
    topics: ["travel"],
  }],
  idempotencyKey: crypto.randomUUID(),
});
// HIDE_END

// STEP_START ltm-get
const current = await memory.getLongTermMemory(MEMORY_ID);
console.log(current.text, current.topics, current.updatedAt, current.revision);
// STEP_END

// STEP_START ltm-patch
const patchKey = crypto.randomUUID();
const updated = await memory.updateLongTermMemory(MEMORY_ID, {
  text: "The user prefers an aisle seat on long flights.",
  topics: ["travel", "flights"],
  expectedRevision: current.revision,
  idempotencyKey: patchKey,
});
console.log(updated.text, updated.topics, updated.updatedAt);
// STEP_END

// STEP_START ltm-put
const replaceKey = crypto.randomUUID();
const replaced = await memory.upsertLongTermMemory(MEMORY_ID, {
  text: "The user prefers an aisle seat.",
  ownerId: OWNER_ID,
  topics: ["travel"],
  expectedRevision: updated.revision,
  idempotencyKey: replaceKey,
});
console.log("Created:", replaced.created);
// STEP_END

// STEP_START ltm-stale-revision
try {
  await memory.updateLongTermMemory(MEMORY_ID, {
    text: "The user prefers a window seat on short flights.",
    expectedRevision: current.revision,
    idempotencyKey: crypto.randomUUID(),
  });
} catch (error) {
  if (!(error instanceof AgentMemoryError) || error.statusCode !== 412) throw error;
  const latest = await memory.getLongTermMemory(MEMORY_ID);
  console.log("Review the current record before reapplying the change:", latest.text);
}
// STEP_END

// HIDE_START
await memory.bulkDeleteLongTermMemories({ memoryIds: [MEMORY_ID] });
// HIDE_END
