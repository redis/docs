// EXAMPLE: iris_agent_memory_remove_memory_type
// STEP_START remove-memory-type
import { AgentMemoryService } from "@redis-iris/agent-memory";

const service = new AgentMemoryService({
  serverURL: process.env.AGENT_MEMORY_CONTROL_PLANE_URL!,
  token: process.env.AGENT_MEMORY_SERVICE_TOKEN!,
});
const storeId = process.env.STORE_ID!;

const name = process.env.MEMORY_TYPE_NAME!;
const type = await service.getMemoryType(storeId, name);
if (!type.revision) throw new Error("The type has no revision. Stop and check the store.");
await service.removeMemoryType(storeId, name, undefined, type.revision);
// STEP_END
