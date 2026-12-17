// EXAMPLE: iris_agent_memory_sessions
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});

const OWNER_ID = "quickstart-user";
const SESSION_ID = "travel-planning-session";
// HIDE_END

// STEP_START agent-memory-sessions-add
const saved = await memory.addSessionEvent(SESSION_ID, {
  actorId: OWNER_ID,
  role: "USER",
  content: [{ text: "I am vegetarian." }],
  createdAt: new Date(),
  idempotencyKey: crypto.randomUUID(),
});
console.log("Saved event", saved.event.eventId, "in", saved.event.sessionId);
// STEP_END

// STEP_START agent-memory-sessions-retrieve
const transcript = await memory.getSessionMemory(SESSION_ID);
if (transcript.ownerId !== OWNER_ID) {
  throw new Error("This session belongs to another user.");
}
console.log("Summary:", transcript.summary?.text);
for (const event of transcript.events) {
  console.log(event.role, event.actorId, event.content);
}
// STEP_END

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
const checkpointEventId = recent.items[0].eventId;
// HIDE_END

// STEP_START agent-memory-sessions-after-checkpoint
const afterCheckpoint = await memory.listSessionEvents(SESSION_ID, checkpointEventId);
console.log(afterCheckpoint.items);
// STEP_END

// STEP_START agent-memory-sessions-list-owner
const ownerSessions = await memory.listSessions(undefined, undefined, OWNER_ID);
for (const session of ownerSessions.items) console.log(session.sessionId);
// STEP_END

// STEP_START agent-memory-sessions-list-namespace
const { namespace } = await memory.createNamespace({
  name: "example-travel",
  scope: "PERSONAL",
  ownerId: OWNER_ID,
});
const namespaceId = namespace.namespaceId;

await memory.addSessionEvent("example-kyoto-trip", {
  actorId: OWNER_ID,
  role: "USER",
  content: [{ text: "Plan two days in Kyoto." }],
  createdAt: new Date(),
  namespaceId,
  idempotencyKey: crypto.randomUUID(),
});
const namespaceSessions = await memory.listSessions(
  undefined, undefined, undefined, undefined, undefined, namespaceId,
);
for (const session of namespaceSessions.items) {
  console.log(session.sessionId, session.ownerId, session.namespaceId);
}
// STEP_END

// STEP_START agent-memory-sessions-list-namespace-owner
const matchingSessions = await memory.listSessions(
  undefined, undefined, OWNER_ID, undefined, undefined, namespaceId,
);
for (const session of matchingSessions.items) console.log(session.sessionId, session.updatedAt);
// STEP_END

// STEP_START agent-memory-sessions-list-all
const all = await memory.listSessions(20, undefined, undefined, true);
for (const session of all.items) console.log(session.sessionId, session.ownerId);
console.log("Next page:", all.nextCursor);
// STEP_END

// STEP_START agent-memory-sessions-add-turns
const turns = [
  ["ASSISTANT", "What dates are you traveling?"],
  ["USER", "I arrive on October 10 and leave on October 18."],
  ["ASSISTANT", "Would you like formal or casual restaurants?"],
  ["USER", "Mostly casual places near public transit."],
  ["ASSISTANT", "Do you have a preferred budget?"],
  ["USER", "About 40 euros per person."],
] as const;
for (const [role, text] of turns) {
  await memory.addSessionEvent(SESSION_ID, {
    actorId: role === "USER" ? OWNER_ID : "travel-agent",
    role,
    content: [{ text }],
    createdAt: new Date(),
    idempotencyKey: crypto.randomUUID(),
  });
}
// STEP_END

// STEP_START agent-memory-sessions-summary
let summarized = await memory.getSessionMemory(SESSION_ID);
for (let attempt = 0; attempt < 11 && !summarized.summary; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  summarized = await memory.getSessionMemory(SESSION_ID);
}
console.log("Summary:", summarized.summary?.text);
console.log("Summarized up to event:", summarized.summary?.summarizedUpToEventId);
for (const event of summarized.events) console.log(event.role, event.content);
// STEP_END
