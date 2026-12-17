// EXAMPLE: iris_agent_memory_store_settings
// STEP_START store-settings
import { AgentMemoryService } from "@redis-iris/agent-memory";

const service = new AgentMemoryService({
  serverURL: process.env.AGENT_MEMORY_CONTROL_PLANE_URL!,
  token: process.env.AGENT_MEMORY_SERVICE_TOKEN!,
});
const storeId = process.env.STORE_ID!;

const store = await service.updateStore(storeId, undefined, {
  ownership: { mode: "INHERIT" },
  extractionEnabled: true,
  builtinExtractionEnabled: false,
});
console.log(store.ownership, store.extractionEnabled, store.builtinExtractionEnabled);
// STEP_END
