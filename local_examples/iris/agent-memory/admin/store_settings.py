# EXAMPLE: iris_agent_memory_store_settings
# STEP_START store-settings
import os

from redis_agent_memory import AgentMemoryService

service = AgentMemoryService(
    server_url=os.environ["AGENT_MEMORY_CONTROL_PLANE_URL"],
    token=os.environ["AGENT_MEMORY_SERVICE_TOKEN"],
)
store_id = os.environ["STORE_ID"]

store = service.update_store(
    store_id=store_id,
    ownership={"mode": "INHERIT"},
    extraction_enabled=True,
    builtin_extraction_enabled=False,
)
print(store.ownership, store.extraction_enabled, store.builtin_extraction_enabled)
# STEP_END
