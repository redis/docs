// EXAMPLE: iris_agent_memory_long_term_memory_exclusions
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START exclusion-event
const saved = await memory.addSessionEvent("travel-planning-session", {
  actorId: OWNER_ID,
  role: "USER",
  content: [{ text: "I booked Hotel Sakura in Tokyo. The fictional booking code is DEMO-7QX9." }],
  createdAt: new Date(),
  idempotencyKey: crypto.randomUUID(),
});
console.log("Saved event", saved.event.eventId);
// STEP_END

// STEP_START exclusion-search
const search = {
  query: "Where is the user staying in Tokyo?",
  filter: { ownerId: { eq: OWNER_ID } },
};
for (let attempt = 0; attempt < 30; attempt += 1) {
  const { items } = await memory.searchLongTermMemory(search);
  if (items.some((item) => item.text.includes("Sakura"))) {
    for (const item of items) console.log(item.text);
    break;
  }
  await new Promise((resolve) => setTimeout(resolve, 10_000));
}
// STEP_END
