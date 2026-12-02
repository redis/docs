# EXAMPLE: iris_agent_memory_hybrid_search
# STEP_START hybrid-search
from redis_iris.agent_memory import AgentMemory

memory = AgentMemory.from_env()

results = memory.client.search_long_term_memory(request={
    "query": "Atlas Pro refund policy",
    "hybrid": True,
    "filter_": {"owner_id": {"eq": "quickstart-user"}},
    "limit": 10,
})
for item in results.items:
    print(item.text, item.hybrid_score)
# STEP_END
