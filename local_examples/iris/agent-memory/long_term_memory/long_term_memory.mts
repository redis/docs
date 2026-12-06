// EXAMPLE: iris_agent_memory_long_term_memory
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START ltm-create
const seeded = [
  { memoryId: "example-diet", text: "The user is vegetarian.", ownerId: OWNER_ID, topics: ["food"] },
  { memoryId: "example-cuisine", text: "The user prefers spicy food.", ownerId: OWNER_ID, topics: ["food"] },
  { memoryId: "example-seat", text: "The user prefers a window seat.", ownerId: OWNER_ID, topics: ["travel"] },
];
const created = await memory.bulkCreateLongTermMemories({
  memories: seeded,
  idempotencyKey: crypto.randomUUID(),
});
console.log("Created:", created.created);
for (const error of created.errors ?? []) console.log("Not created:", error);
// STEP_END

// STEP_START ltm-search
const known = await memory.searchLongTermMemory({
  query: "What dietary requirements and food preferences does the user have?",
  filter: { ownerId: { eq: OWNER_ID } },
  limit: 5,
});
for (const item of known.items) console.log(item.text, item.score);
// STEP_END

// STEP_START ltm-filter
const recent = await memory.searchLongTermMemory({
  filter: { ownerId: { eq: OWNER_ID } },
  sortBy: "updatedAt",
  sortOrder: "DESC",
  limit: 10,
});
for (const item of recent.items) console.log(item.updatedAt, item.memoryId, item.text);
// STEP_END

// STEP_START ltm-delete
const deleted = await memory.bulkDeleteLongTermMemories({
  memoryIds: seeded.map((item) => item.memoryId),
});
console.log("Acknowledged IDs:", deleted.deleted);
// STEP_END
