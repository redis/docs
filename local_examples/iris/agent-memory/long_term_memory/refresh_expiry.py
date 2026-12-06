# EXAMPLE: iris_agent_memory_refresh_expiry
# STEP_START refresh-expiry
from redis_iris.agent_memory import AgentMemory

memory = AgentMemory.from_env()

import os

item = memory.client.retrieve_long_term_memory(
    memory_id=os.environ["MEMORY_ID"], refresh_ttl=True,
)
print(item.text)
# STEP_END
