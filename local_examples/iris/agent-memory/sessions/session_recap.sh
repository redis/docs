# EXAMPLE: iris_agent_memory_session_recap
# STEP_START session-recap
set -euo pipefail
MEMORY_API="${IRIS_AGENT_MEMORY_URL%/}/iris/data/v1/agent-memory/stores/$IRIS_AGENT_MEMORY_STORE_ID"
AUTH="Authorization: Bearer $IRIS_AGENT_MEMORY_API_KEY"

OWNER_ID=quickstart-user
SESSION_ID=travel-planning-session

RECAP=$(jq -n --arg owner "$OWNER_ID" --arg session "$SESSION_ID" '{
  filter: {
    ownerId: {eq:$owner}, sessionId: {eq:$session}, memoryType: {eq:"session_summary"}
  }, sortBy:"updatedAt", sortOrder:"DESC", limit:1
}' | curl --fail-with-body --silent --show-error -X POST "$MEMORY_API/memories/search" \
  -H "$AUTH" -H 'Content-Type: application/json' --data-binary @- | jq -c '.items[0]')

if [ "$RECAP" != "null" ]; then
  jq -r '"Recap: " + .text' <<< "$RECAP"
  CHECKPOINT=$(jq -r '.summarizedUpToEventId // empty' <<< "$RECAP")
  FILTER=()
  if [ -n "$CHECKPOINT" ]; then
    FILTER=(--data-urlencode "afterEventId=$CHECKPOINT")
  fi
else
  FILTER=(--data-urlencode 'last=20')
fi
curl --fail-with-body --silent --show-error --get "$MEMORY_API/sessions/$SESSION_ID/events" \
  -H "$AUTH" "${FILTER[@]}" | jq '.items[] | {role, content}'
# STEP_END
