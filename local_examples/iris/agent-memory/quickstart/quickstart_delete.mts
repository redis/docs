// EXAMPLE: iris_agent_memory_quickstart_delete
// STEP_START agent-memory-quickstart-delete
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});

await memory.deleteSessionMemory("travel-planning-session");

const memoryIds: string[] = [];
let cursor: string | undefined;
do {
  const page = await memory.searchLongTermMemory({
    filter: { ownerId: { eq: "quickstart-user" } },
    limit: 100,
    cursor,
  });
  memoryIds.push(...page.items.map((item) => item.memoryId));
  cursor = page.nextCursor;
} while (cursor);

for (let start = 0; start < memoryIds.length; start += 100) {
  await memory.bulkDeleteLongTermMemories({ memoryIds: memoryIds.slice(start, start + 100) });
}
// STEP_END
