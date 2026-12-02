// EXAMPLE: iris_agent_memory_developer_guide
// HIDE_START
import { AgentMemoryError, FailedDependencyErrorResponseContent } from "@redis-iris/agent-memory/models/errors";
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});

const OWNER_ID = "quickstart-user";
const SESSION_ID = "travel-planning-session";
const SYSTEM_PROMPT = "You are a travel assistant. Use recalled memories as context for your answer.";

function callModel(_messages: object[]) {
  // Replace with your model provider's chat call.
  return "Try a shojin ryori lunch near Tenryu-ji in Arashiyama.";
}

async function recall(message: string, ownerId: string) {
  const { items } = await memory.searchLongTermMemory({
    query: message,
    filter: { ownerId: { eq: ownerId } },
    limit: 5,
  });
  return items.map((item) => item.text).join("\n");
}

async function recordTurn(ownerId: string, sessionId: string, message: string, reply: string) {
  for (const [role, actorId, text] of [
    ["USER", ownerId, message],
    ["ASSISTANT", "travel-agent", reply],
  ] as const) {
    await memory.addSessionEvent(sessionId, {
      actorId,
      role,
      content: [{ text }],
      createdAt: new Date(),
      idempotencyKey: crypto.randomUUID(),
    });
  }
}
// HIDE_END

// STEP_START agent-memory-turn
async function answer(ownerId: string, sessionId: string, message: string) {
  const session = await memory.getSessionMemory(sessionId).catch((error: unknown) => {
    if (error instanceof AgentMemoryError && error.statusCode === 404) return undefined;
    throw error;
  });
  if (session && session.ownerId !== ownerId) {
    throw new Error("This session belongs to another user.");
  }

  const known = await recall(message, ownerId);
  const messages = [
    { role: "system", content: `${SYSTEM_PROMPT}\n\n${known}` },
    ...(session?.summary ? [{ role: "system", content: session.summary.text }] : []),
    ...(session?.events ?? []).map((event) => ({ role: event.role.toLowerCase(), content: event.content })),
    { role: "user", content: message },
  ];

  const reply = callModel(messages);
  await recordTurn(ownerId, sessionId, message, reply);
  return reply;
}

console.log(await answer(OWNER_ID, SESSION_ID, "Where should I eat in Kyoto?"));
// STEP_END

// STEP_START agent-memory-hooks
const message = "Which Kyoto neighborhoods have casual vegetarian food?";
// Call this before the framework invokes the model.
const known = await recall(message, OWNER_ID);
const reply = callModel([
  { role: "system", content: `${SYSTEM_PROMPT}\n\n${known}` },
  { role: "user", content: message },
]);
// Call this after the framework receives the reply.
await recordTurn(OWNER_ID, SESSION_ID, message, reply);
// STEP_END

// STEP_START agent-memory-errors
try {
  console.log(await recall("Where should I eat in Kyoto?", OWNER_ID));
} catch (error) {
  if (!(error instanceof FailedDependencyErrorResponseContent)) throw error;
  const problem = JSON.parse(error.body);
  if (Object.entries(problem).some(([key, value]) => key.endsWith("_required") && value === true)) {
    throw error;
  }
  // Answer from the session alone when recall is temporarily unavailable.
  console.log("Recall unavailable:", error.type, error.title);
}
// STEP_END

// STEP_START agent-memory-remember
const saved = await memory.bulkCreateLongTermMemories({
  idempotencyKey: crypto.randomUUID(),
  memories: [{
    memoryId: "example-seat-preference",
    text: "Prefers aisle seats on long flights.",
    ownerId: OWNER_ID,
    topics: ["travel"],
  }],
});
console.log("Saved memory:", saved.created);
for (const error of saved.errors ?? []) console.log("Not created:", error);
// STEP_END
