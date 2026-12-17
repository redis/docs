# EXAMPLE: iris_agent_memory_quickstart_delete
# STEP_START agent-memory-quickstart-delete
from redis_iris.agent_memory import AgentMemory

memory = AgentMemory.from_env()

memory.client.delete_session_memory(session_id="travel-planning-session")

memory_ids = []
cursor = None
while True:
    page = memory.client.search_long_term_memory(request={
        "filter_": {"owner_id": {"eq": "quickstart-user"}},
        "limit": 100,
        "cursor": cursor,
    })
    memory_ids.extend(item.memory_id for item in page.items)
    cursor = page.next_cursor
    if not cursor:
        break
for start in range(0, len(memory_ids), 100):
    memory.client.bulk_delete_long_term_memories(memory_ids=memory_ids[start:start + 100])
# STEP_END
