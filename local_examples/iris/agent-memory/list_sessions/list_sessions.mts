// EXAMPLE: iris_agent_memory_list_sessions
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START agent-memory-list-session-ids
const owned = await memory.listSessions(undefined, undefined, OWNER_ID);
for (const session of owned.items) console.log(session.sessionId);
// STEP_END

// STEP_START agent-memory-list-sessions-window
const end = new Date();
const start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1_000);
const activity = await memory.listSessions(
  20, undefined, OWNER_ID, undefined, undefined, undefined,
  undefined, undefined,               // sortBy, sortOrder
  undefined, undefined, undefined, undefined, // creation time bounds
  undefined, start, end,             // updatedAtGt, updatedAtGte, updatedAtLt
);
for (const session of activity.items) console.log(session.sessionId, session.updatedAt);
// STEP_END

// STEP_START agent-memory-list-sessions-sorted
let cursor: string | undefined;
do {
  const page = await memory.listSessions(
    20, cursor, OWNER_ID, undefined, undefined, undefined, "updatedAt", "DESC",
  );
  for (const session of page.items) console.log(session.sessionId, session.updatedAt, session.namespaceId);
  cursor = page.nextCursor;
} while (cursor);
// STEP_END
