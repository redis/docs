// EXAMPLE: iris_agent_memory_long_term_memory_custom_types
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START custom-memory-event
const saved = await memory.addSessionEvent("example-trip-preference-session", {
  actorId: OWNER_ID,
  role: "USER",
  content: [{ text: "I am visiting Tokyo and Kyoto next month. I am vegetarian." }],
  createdAt: new Date(),
  idempotencyKey: crypto.randomUUID(),
});
console.log("Saved event", saved.event.eventId);
// STEP_END

// STEP_START custom-memory-search
const search = {
  query: "What are the requirements for the user's trip?",
  filter: {
    ownerId: { eq: OWNER_ID },
    memoryType: { eq: "trip_preference" },
  },
  limit: 5,
};
let results = await memory.searchLongTermMemory(search);
for (let attempt = 0; attempt < 29 && results.items.length === 0; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  results = await memory.searchLongTermMemory(search);
}
for (const item of results.items) console.log(item.memoryId, item.memoryType, item.attributes);
// STEP_END

// STEP_START custom-memory-fields
const requirements = new Set<string>();
if (results.items.length === 0) console.log("No matching trip preferences yet. Retry after a short wait.");
for (const item of results.items) {
  const values = item.attributes?.dietary_requirements;
  if (Array.isArray(values)) {
    for (const value of values) {
      if (typeof value === "string") requirements.add(value);
    }
  }
}
console.log("Restaurant requirements:", [...requirements].sort());
// STEP_END

// STEP_START custom-memory-direct
const direct = await memory.bulkCreateLongTermMemories({
  idempotencyKey: crypto.randomUUID(),
  memories: [{
    memoryId: "example-trip-form-1",
    text: "The user plans to visit Tokyo and Kyoto next month and requires vegetarian food.",
    ownerId: OWNER_ID,
    memoryType: "trip_preference",
    attributes: {
      destinations: ["Tokyo", "Kyoto"],
      travel_period: "next month",
      dietary_requirements: ["vegetarian"],
      food_preferences: ["spicy food"],
    },
  }],
});
console.log("Created:", direct.created);
for (const error of direct.errors ?? []) console.log("Not created:", error);
// STEP_END
