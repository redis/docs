# EXAMPLE: iris_agent_memory_remove_memory_type
# STEP_START remove-memory-type
set -euo pipefail
STORE_API="${AGENT_MEMORY_CONTROL_PLANE_URL%/}/iris/v1/agent-memory/stores/$STORE_ID"
AUTH="Authorization: Bearer $AGENT_MEMORY_SERVICE_TOKEN"

TYPE_API="$STORE_API/memory-types/$MEMORY_TYPE_NAME"
REVISION=$(curl --fail-with-body --silent --show-error "$TYPE_API" -H "$AUTH" |
  jq -er '.revision | select(type == "string" and length > 0)')
curl --fail-with-body --silent --show-error -X DELETE "$TYPE_API" --get \
  -H "$AUTH" --data-urlencode "expectedRevision=$REVISION"
# STEP_END
