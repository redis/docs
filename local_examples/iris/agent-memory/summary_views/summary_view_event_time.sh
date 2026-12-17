# EXAMPLE: iris_agent_memory_summary_view_event_time
# STEP_START summary-view-event-time
set -euo pipefail
MEMORY_API="${IRIS_AGENT_MEMORY_URL%/}/iris/data/v1/agent-memory/stores/$IRIS_AGENT_MEMORY_STORE_ID"
AUTH="Authorization: Bearer $IRIS_AGENT_MEMORY_API_KEY"

VIEW_ID=$(curl --fail-with-body --silent --show-error -X POST "$MEMORY_API/summary-views" \
  -H "$AUTH" -H 'Content-Type: application/json' --data '{
    "name":"example-recent-travel","source":"LONG_TERM","visibility":"PRIVATE","groupBy":[],
    "filter":{"ownerId":{"eq":"quickstart-user"}},
    "output":{"format":"TEXT","instructions":"Summarize recent travel preferences."},
    "refreshPolicy":{"mode":"MANUAL"},"timeBasis":"eventTime","timeWindowSeconds":1209600
  }' | jq -er '.viewId')
curl --fail-with-body --silent --show-error -X POST "$MEMORY_API/summary-views/$VIEW_ID/refresh" \
  -H "$AUTH" -H 'Content-Type: application/json' --data '{"target":"FULL"}' >/dev/null
curl --fail-with-body --silent --show-error "$MEMORY_API/summary-views/$VIEW_ID/result" \
  -H "$AUTH" | jq '{status, stale, refresh: (.refresh | if . then {status, lastProgressAt} else null end)}'
# STEP_END
