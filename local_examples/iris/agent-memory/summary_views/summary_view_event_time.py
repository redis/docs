# EXAMPLE: iris_agent_memory_summary_view_event_time
# STEP_START summary-view-event-time
from redis_iris.agent_memory import AgentMemory

memory = AgentMemory.from_env()

view = memory.client.create_summary_view(
    name="example-recent-travel",
    source="LONG_TERM",
    visibility="PRIVATE",
    group_by=[],
    filter_={"owner_id": {"eq": "quickstart-user"}},
    output={"format_": "TEXT", "instructions": "Summarize recent travel preferences."},
    refresh_policy={"mode": "MANUAL"},
    time_basis="eventTime",
    time_window_seconds=1209600,
)
memory.client.refresh_summary_view(view_id=view.view_id, target="FULL")
result = memory.client.get_summary_view_result(view_id=view.view_id)
if result.refresh:
    print(result.refresh.status, result.refresh.last_progress_at)
print("Result status:", result.status, "Stale:", result.stale)
# STEP_END
