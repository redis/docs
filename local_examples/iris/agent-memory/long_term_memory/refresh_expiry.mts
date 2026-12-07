// EXAMPLE: iris_agent_memory_refresh_expiry
// STEP_START refresh-expiry
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});

const item = await memory.retrieveLongTermMemory(process.env.MEMORY_ID!, { refreshTtl: true });
console.log(item.text);
// STEP_END
