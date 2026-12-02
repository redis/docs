// EXAMPLE: iris_agent_memory_mcp_client
// STEP_START agent-memory-mcp-client
const base = process.env.IRIS_AGENT_MEMORY_URL!.replace(/\/$/, "");
const url = `${base}/iris/data/v1/agent-memory/stores/${process.env.IRIS_AGENT_MEMORY_STORE_ID}/mcp`;
let protocolVersion = "2025-11-25";
const ownerId = "mcp-quickstart-user";
const memoryId = `mcp-example-${crypto.randomUUID().slice(0, 12)}`;

async function post(message: object) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.IRIS_AGENT_MEMORY_API_KEY}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": protocolVersion,
    },
    body: JSON.stringify({ jsonrpc: "2.0", ...message }),
  });
  if (!response.ok) throw new Error(`MCP request failed: ${response.status} ${await response.text()}`);
  return response;
}

async function rpc(id: number, method: string, params: object) {
  const reply = await (await post({ id, method, params })).json();
  if (reply.error) throw new Error(reply.error.message);
  if (!reply.result) throw new Error("MCP response has no result.");
  return reply.result;
}

async function callTool(id: number, name: string, args: object) {
  const result = await rpc(id, "tools/call", { name, arguments: args });
  if (result.isError) throw new Error(JSON.stringify(result.content));
  return result.structuredContent ?? JSON.parse(result.content.find((item: { type: string }) => item.type === "text").text);
}

const initialized = await rpc(1, "initialize", {
  protocolVersion,
  capabilities: {},
  clientInfo: { name: "agent-memory-typescript-example", version: "1.0.0" },
});
protocolVersion = initialized.protocolVersion;
await post({ method: "notifications/initialized" });
console.log("Tools:", (await rpc(2, "tools/list", {})).tools.map((tool: { name: string }) => tool.name));

console.log(await callTool(3, "create_long_term_memories", {
  idempotency_key: crypto.randomUUID(),
  memories: [{
    id: memoryId,
    text: "The user prefers aisle seats on long flights.",
    owner_id: ownerId,
    topics: ["travel"],
  }],
}));
console.log(await callTool(4, "search_long_term_memory", {
  text: "Which seat does the user like?",
  owner_id: ownerId,
  limit: 3,
}));
console.log(await callTool(5, "delete_long_term_memories", { memory_ids: [memoryId] }));
// STEP_END
