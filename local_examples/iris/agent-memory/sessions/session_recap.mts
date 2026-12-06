// EXAMPLE: iris_agent_memory_session_recap
// STEP_START session-recap
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});

const ownerId = "quickstart-user";
const sessionId = "travel-planning-session";

const { items } = await memory.searchLongTermMemory({
  filter: {
    ownerId: { eq: ownerId },
    sessionId: { eq: sessionId },
    memoryType: { eq: "session_summary" },
  },
  sortBy: "updatedAt",
  sortOrder: "DESC",
  limit: 1,
});
const recap = items[0];
if (recap) console.log("Recap:", recap.text);
const page = recap
  ? await memory.listSessionEvents(sessionId, recap.summarizedUpToEventId)
  : await memory.listSessionEvents(sessionId, undefined, undefined, undefined, undefined, 20);
for (const event of page.items) console.log(event.role, event.content);
// STEP_END
