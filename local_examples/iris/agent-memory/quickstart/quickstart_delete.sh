# EXAMPLE: iris_agent_memory_quickstart_delete
# STEP_START agent-memory-quickstart-delete
set -euo pipefail
MEMORY_API="${IRIS_AGENT_MEMORY_URL%/}/iris/data/v1/agent-memory/stores/$IRIS_AGENT_MEMORY_STORE_ID"
AUTH="Authorization: Bearer $IRIS_AGENT_MEMORY_API_KEY"

curl --fail-with-body --silent --show-error -X DELETE \
  "$MEMORY_API/sessions/travel-planning-session" -H "$AUTH"

CURSOR=
IDS='[]'
while :; do
  PAGE=$(jq -n --arg cursor "$CURSOR" '{
    filter: {ownerId: {eq: "quickstart-user"}}, limit: 100
  } + (if $cursor == "" then {} else {cursor: $cursor} end)' |
    curl --fail-with-body --silent --show-error -X POST "$MEMORY_API/memories/search" \
      -H "$AUTH" -H 'Content-Type: application/json' --data-binary @-)
  IDS=$(jq -c --argjson ids "$IDS" '$ids + [.items[].memoryId]' <<< "$PAGE")
  CURSOR=$(jq -r '.nextCursor // empty' <<< "$PAGE")
  if [ -z "$CURSOR" ]; then break; fi
done

while IFS= read -r BODY; do
  curl --fail-with-body --silent --show-error -X POST "$MEMORY_API/memories/bulk-delete" \
    -H "$AUTH" -H 'Content-Type: application/json' --data "$BODY" | jq .
done < <(jq -c '. as $ids | range(0; length; 100) as $start | {memoryIds: $ids[$start:$start+100]}' <<< "$IDS")
# STEP_END
