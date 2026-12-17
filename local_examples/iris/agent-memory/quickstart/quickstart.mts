// EXAMPLE: iris_agent_memory_quickstart
// STEP_START agent-memory-connect
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});

const OWNER_ID = "quickstart-user";
const SESSION_ID = "travel-planning-session";

const health = await memory.storeHealth();
console.log(health.status);
for (const [name, feature] of Object.entries(health.features)) {
  console.log(`  ${name}: ${feature.status}`);
}
// STEP_END

// STEP_START agent-memory-quickstart-save
const saved = await memory.addSessionEvent(SESSION_ID, {
  actorId: OWNER_ID,
  role: "USER",
  content: [{ text: "I am visiting Tokyo and Kyoto next month. I am vegetarian and prefer spicy food." }],
  createdAt: new Date(),
  idempotencyKey: crypto.randomUUID(),
});
console.log("Saved event", saved.event.eventId);
// STEP_END

// STEP_START agent-memory-quickstart-transcript
const transcript = await memory.getSessionMemory(SESSION_ID);
console.log("Owner:", transcript.ownerId);
for (const event of transcript.events) {
  console.log(event.role, event.actorId, event.content);
}
// STEP_END

// STEP_START agent-memory-quickstart-recall
const query = "What dietary requirements and food preferences does the user have?";
for (let attempt = 0; attempt < 30; attempt += 1) {
  const { items } = await memory.searchLongTermMemory({
    query,
    filter: { ownerId: { eq: OWNER_ID } },
    limit: 5,
  });
  if (items.length > 0) {
    for (const item of items) console.log(item.text);
    break;
  }
  await new Promise((resolve) => setTimeout(resolve, 10_000));
}
// STEP_END
