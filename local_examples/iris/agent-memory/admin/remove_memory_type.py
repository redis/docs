# EXAMPLE: iris_agent_memory_remove_memory_type
# STEP_START remove-memory-type
import os

from redis_agent_memory import AgentMemoryService

service = AgentMemoryService(
    server_url=os.environ["AGENT_MEMORY_CONTROL_PLANE_URL"],
    token=os.environ["AGENT_MEMORY_SERVICE_TOKEN"],
)
store_id = os.environ["STORE_ID"]

name = os.environ["MEMORY_TYPE_NAME"]
memory_type = service.get_memory_type(store_id=store_id, memory_type_name=name)
if not memory_type.revision:
    raise RuntimeError("The type has no revision. Stop and check the store.")
service.remove_memory_type(
    store_id=store_id, memory_type_name=name, expected_revision=memory_type.revision,
)
# STEP_END
