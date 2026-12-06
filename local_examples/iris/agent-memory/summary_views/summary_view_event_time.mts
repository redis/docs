// EXAMPLE: iris_agent_memory_summary_view_event_time
// STEP_START summary-view-event-time
import { AgentMemory } from "@redis-iris/agent-memory";

const memory = new AgentMemory({
  serverURL: process.env.IRIS_AGENT_MEMORY_URL!,
  storeId: process.env.IRIS_AGENT_MEMORY_STORE_ID!,
  apiKey: process.env.IRIS_AGENT_MEMORY_API_KEY!,
});

const view = await memory.createSummaryView({
  name: "example-recent-travel",
  source: "LONG_TERM",
  visibility: "PRIVATE",
  groupBy: [],
  filter: { ownerId: { eq: "quickstart-user" } },
  output: { format: "TEXT", instructions: "Summarize recent travel preferences." },
  refreshPolicy: { mode: "MANUAL" },
  timeBasis: "eventTime",
  timeWindowSeconds: 1209600,
});
await memory.refreshSummaryView(view.viewId, { target: "FULL" });
const result = await memory.getSummaryViewResult(view.viewId);
if (result.refresh) console.log(result.refresh.status, result.refresh.lastProgressAt);
console.log("Result status:", result.status, "Stale:", result.stale);
// STEP_END
