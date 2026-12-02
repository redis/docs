// EXAMPLE: iris_agent_memory_sessions
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

const memory = new AgentMemory({
  serverURL: requiredEnv("IRIS_AGENT_MEMORY_URL"),
  storeId: requiredEnv("IRIS_AGENT_MEMORY_STORE_ID"),
  apiKey: requiredEnv("IRIS_AGENT_MEMORY_API_KEY"),
});
const SESSION_ID = "travel-planning-session";
// HIDE_END

// STEP_START agent-memory-sessions-last-events
const recent = await memory.listSessionEvents(
  SESSION_ID,
  undefined, // afterEventId
  undefined, // beforeEventId
  undefined, // order
  undefined, // limit
  20, // last
);
console.log(recent.items);
// STEP_END

// HIDE_START
const checkpointEventId = recent.items[0]?.eventId;
if (!checkpointEventId) throw new Error("Record session events before running this example.");
// HIDE_END

// STEP_START agent-memory-sessions-after-checkpoint
const page = await memory.listSessionEvents(SESSION_ID, checkpointEventId);
console.log(page.items);
// STEP_END
