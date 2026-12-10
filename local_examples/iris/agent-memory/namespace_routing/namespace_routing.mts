// EXAMPLE: iris_agent_memory_namespace_routing
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START namespace-routing-destination
const { namespace: destination } = await memory.createNamespace({
  name: "example-team-travel",
  scope: "SHARED",
});
const travelNamespaceId = destination.namespaceId;
console.log("Destination:", travelNamespaceId);
// STEP_END

// STEP_START namespace-routing-get
const { policy, revision } = (await memory.getNamespaceRouting()).result;
console.log(policy);
// STEP_END

// STEP_START namespace-routing-put
const travelRule = {
  id: "example-travel",
  enabled: true,
  action: "ACCEPT",
  destinationNamespaceId: travelNamespaceId,
  strategies: [{
    kind: "MATCHER_SPEC",
    matcher: { kind: "REGEX", regex: { pattern: "(?i)travel" } },
  }],
} as const;
// PUT replaces the whole policy, so keep the rules that are already there.
const kept = (policy.rules ?? []).filter((rule) => rule.id !== travelRule.id);
// The revision from the read makes the write fail with 412 if the policy changed since.
const saved = (await memory.putNamespaceRouting({
  policy: {
    enabled: true,
    rules: [...kept, { ...travelRule, strategies: [...travelRule.strategies] }],
  },
  expectedRevision: revision,
})).result;
console.log(saved.policy);
// STEP_END

// STEP_START namespace-routing-source
const { namespace: source } = await memory.createNamespace({
  name: "example-routing-source",
  scope: "SHARED",
});
const noteId = "example-routing-travel";
await memory.bulkCreateLongTermMemories({
  memories: [{
    memoryId: noteId,
    text: "Travel policy allows train tickets.",
    ownerId: OWNER_ID,
    namespaceId: source.namespaceId,
  }],
  idempotencyKey: crypto.randomUUID(),
});
// STEP_END

// STEP_START namespace-routing-move
const moved = await memory.moveLongTermMemories({ memoryIds: [noteId] });
console.log("Moved:", moved.moved);
for (const error of moved.errors ?? []) console.log("Not moved:", error);
// STEP_END

// STEP_START namespace-routing-explicit
const explicit = await memory.moveLongTermMemories({
  memoryIds: [noteId],
  namespaceId: travelNamespaceId,
});
console.log("Moved:", explicit.moved);
for (const error of explicit.errors ?? []) console.log("Not moved:", error);
// STEP_END
