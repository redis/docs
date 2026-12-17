// EXAMPLE: iris_agent_memory_namespaces_delete
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START namespace-delete
const sessionIds = [];
let sessionCursor: string | undefined;
do {
  const page = await memory.listSessions(100, sessionCursor, OWNER_ID);
  sessionIds.push(...page.items.map((item) => item.sessionId));
  sessionCursor = page.nextCursor;
} while (sessionCursor);
for (const sessionId of sessionIds) await memory.deleteSessionMemory(sessionId);

const memoryIds = [];
let memoryCursor: string | undefined;
do {
  const page = await memory.searchLongTermMemory({
    filter: { ownerId: { eq: OWNER_ID } },
    limit: 100,
    cursor: memoryCursor,
  });
  memoryIds.push(...page.items.map((item) => item.memoryId));
  memoryCursor = page.nextCursor;
} while (memoryCursor);
for (let offset = 0; offset < memoryIds.length; offset += 100) {
  await memory.bulkDeleteLongTermMemories({ memoryIds: memoryIds.slice(offset, offset + 100) });
}

async function deleteTree(namespaceId: string) {
  const children = await memory.listNamespaces(namespaceId);
  for (const child of children.items) await deleteTree(child.namespaceId);
  await memory.deleteNamespace(namespaceId);
}

const personal = await memory.listNamespaces(undefined, "PERSONAL", OWNER_ID);
const shared = [];
let namespaceCursor: string | undefined;
do {
  const page = await memory.listNamespaces(undefined, "SHARED", undefined, 200, namespaceCursor);
  shared.push(...page.items);
  namespaceCursor = page.nextCursor;
} while (namespaceCursor);
for (const item of [...personal.items, ...shared]) {
  if (item.name === "example-travel" || item.name === "example-team-travel") {
    await deleteTree(item.namespaceId);
    console.log("Deleted", item.path);
  }
}
// STEP_END
