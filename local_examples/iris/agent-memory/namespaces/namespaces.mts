// EXAMPLE: iris_agent_memory_namespaces
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START namespace-personal-create
const { namespace: personal } = await memory.createNamespace({
  name: "example-travel",
  scope: "PERSONAL",
  ownerId: OWNER_ID,
});
const namespaceId = personal.namespaceId;
console.log("Personal namespace:", namespaceId);
// STEP_END

// STEP_START namespace-personal-session
await memory.addSessionEvent("example-travel-namespace-session", {
  actorId: OWNER_ID,
  role: "USER",
  content: [{ text: "I am visiting Tokyo and Kyoto next month." }],
  createdAt: new Date(),
  namespaceId,
  idempotencyKey: crypto.randomUUID(),
});
// STEP_END

// STEP_START namespace-shared-create
const { namespace: shared } = await memory.createNamespace({
  name: "example-team-travel",
  scope: "SHARED",
});
const sharedNamespaceId = shared.namespaceId;
console.log("Shared namespace:", sharedNamespaceId);
// STEP_END

// STEP_START namespace-shared-remember
await memory.bulkCreateLongTermMemories({
  memories: [{
    memoryId: crypto.randomUUID(),
    text: "The team books refundable rail passes for every Japan trip.",
    ownerId: OWNER_ID,
    namespaceId: sharedNamespaceId,
  }],
  idempotencyKey: crypto.randomUUID(),
});
// STEP_END

// STEP_START namespace-shared-recall
const recalled = await memory.searchLongTermMemory({
  query: "What travel requirements has the team discussed?",
  filter: { namespaceId: { in: [sharedNamespaceId] } },
  limit: 5,
});
for (const item of recalled.items) console.log(item.text);
// STEP_END

// STEP_START namespace-place-patch
const hotelId = "example-kyoto-hotel";
await memory.bulkCreateLongTermMemories({
  memories: [{
    memoryId: hotelId,
    text: "The user is staying at a hotel near Gion in Kyoto.",
    ownerId: OWNER_ID,
  }],
  idempotencyKey: crypto.randomUUID(),
});
const updated = await memory.updateLongTermMemory(hotelId, { namespaceId });
console.log(updated.memoryId, "is in", updated.namespaceId);
// STEP_END

// STEP_START namespace-place-move
const arrivalId = "example-tokyo-arrival";
await memory.bulkCreateLongTermMemories({
  memories: [{
    memoryId: arrivalId,
    text: "The user lands in Tokyo on a Friday evening.",
    ownerId: OWNER_ID,
  }],
  idempotencyKey: crypto.randomUUID(),
});
const moved = await memory.moveLongTermMemories({ memoryIds: [arrivalId], namespaceId });
console.log("Moved:", moved.moved);
for (const error of moved.errors ?? []) console.log("Not moved:", error);
// STEP_END

// STEP_START namespace-place-search
const placed = await memory.searchLongTermMemory({
  query: "Where is the user staying?",
  filter: { ownerId: { eq: OWNER_ID }, namespaceId: { in: [namespaceId] } },
  limit: 5,
});
for (const item of placed.items) console.log(item.memoryId, item.namespaceId, item.text);
// STEP_END

// STEP_START namespace-child-create
const { namespace: child } = await memory.createNamespace({
  name: "japan",
  parentId: namespaceId,
});
console.log(child.path, child.namespaceId);
// STEP_END

// STEP_START namespace-path-create
const { namespace: leaf } = await memory.createNamespace({
  path: "example-travel/kyoto",
  scope: "PERSONAL",
  ownerId: OWNER_ID,
});
console.log(leaf.path, leaf.namespaceId);
// STEP_END

// STEP_START namespace-list-children
const children = await memory.listNamespaces(namespaceId);
for (const item of children.items) console.log(item.path, item.namespaceId, item.state);
// STEP_END

// STEP_START namespace-search
let cursor: string | undefined;
do {
  const page = await memory.searchNamespaces({
    query: "jap", match: "PREFIX", filter: { parentId: namespaceId }, limit: 20, cursor,
  });
  for (const item of page.items) console.log(item.namespaceId, item.path);
  cursor = page.nextCursor;
} while (cursor);
// STEP_END

// STEP_START namespace-sort
const namespaces = await memory.listNamespaces(
  undefined, "SHARED", undefined, 20, undefined, undefined, "name", "ASC",
);
for (const item of namespaces.items) console.log(item.name, item.namespaceId);
console.log("Next cursor:", namespaces.nextCursor);
// STEP_END
