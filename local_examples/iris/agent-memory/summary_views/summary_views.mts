// EXAMPLE: iris_agent_memory_summary_views
// HIDE_START
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});
const OWNER_ID = "quickstart-user";
// HIDE_END

// STEP_START summary-view-seed
const seeded = await memory.bulkCreateLongTermMemories({
  idempotencyKey: crypto.randomUUID(),
  memories: [
    { memoryId: crypto.randomUUID(), text: "The user is vegetarian and prefers spicy food.", ownerId: OWNER_ID },
    { memoryId: crypto.randomUUID(), text: "The user wants to visit Tokyo and Kyoto next month.", ownerId: OWNER_ID },
  ],
});
for (const error of seeded.errors ?? []) console.log("Not created:", error);
// STEP_END

// STEP_START summary-view-create
const view = await memory.createSummaryView({
  name: "example-travel-profile",
  source: "LONG_TERM",
  visibility: "PRIVATE",
  groupBy: [],
  filter: { ownerId: { eq: OWNER_ID } },
  output: {
    format: "TEXT",
    instructions: "Summarize the travel preferences in these memories.",
  },
  refreshPolicy: { mode: "MANUAL" },
});
const viewId = view.viewId;
console.log("View ID:", viewId, "owner:", view.ownerId);
// STEP_END

// STEP_START summary-view-refresh
const refresh = await memory.refreshSummaryView(viewId, { target: "FULL" });
console.log("Refresh accepted:", refresh.accepted);
// STEP_END

// STEP_START summary-view-result
for (let attempt = 0; ; attempt += 1) {
  const result = await memory.getSummaryViewResult(
    viewId, undefined, undefined, undefined, undefined, true,
  );
  if (result.status === "FAILED") throw new Error(`Refresh failed: ${result.errorCode}`);
  if (result.status === "EMPTY") {
    console.log("No matching source memories.");
    break;
  }
  if (result.status === "READY" && !result.stale && result.value && "text" in result.value) {
    console.log(result.value.text);
    console.log(`${result.summarizedMemoryCount} of ${result.sourceMemoryCount} memories, truncated: ${result.truncated}`);
    break;
  }
  if (attempt === 59) throw new Error(`Continue polling view ${viewId}`);
  await new Promise((resolve) => setTimeout(resolve, 5_000));
}
// STEP_END

// STEP_START summary-view-update
const updated = await memory.updateSummaryView(viewId, {
  description: "Travel preferences for trip planning.",
});
console.log(updated.name, "version", updated.definitionVersion);
for (const item of (await memory.listSummaryViews(20)).items) {
  console.log(item.viewId, item.name, item.state);
}
// STEP_END

// STEP_START summary-view-delete
await memory.deleteSummaryView(viewId);
// STEP_END
