# EXAMPLE: iris_agent_memory_session_recap
# STEP_START session-recap
from redis_iris.agent_memory import AgentMemory

memory = AgentMemory.from_env()

owner_id = "quickstart-user"
session_id = "travel-planning-session"

recaps = memory.client.search_long_term_memory(request={
    "filter_": {
        "owner_id": {"eq": owner_id},
        "session_id": {"eq": session_id},
        "memory_type": {"eq": "session_summary"},
    },
    "sort_by": "updatedAt",
    "sort_order": "DESC",
    "limit": 1,
})
if recaps.items:
    recap = recaps.items[0]
    page = memory.client.list_session_events(
        session_id=session_id, after_event_id=recap.summarized_up_to_event_id,
    )
    print("Recap:", recap.text)
else:
    page = memory.client.list_session_events(session_id=session_id, last=20)
for event in page.items:
    print(event.role, event.content)
# STEP_END
