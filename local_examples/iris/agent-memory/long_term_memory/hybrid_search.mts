// EXAMPLE: iris_agent_memory_hybrid_search
// STEP_START hybrid-search
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});

const results = await memory.searchLongTermMemory({
  query: "Atlas Pro refund policy",
  hybrid: true,
  filter: { ownerId: { eq: "quickstart-user" } },
  limit: 10,
});
for (const item of results.items) console.log(item.text, item.hybridScore);
// STEP_END
