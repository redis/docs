# EXAMPLE: iris_agent_memory_refresh_expiry
# STEP_START refresh-expiry
set -euo pipefail
MEMORY_API="${IRIS_AGENT_MEMORY_URL%/}/iris/data/v1/agent-memory/stores/$IRIS_AGENT_MEMORY_STORE_ID"
AUTH="Authorization: Bearer $IRIS_AGENT_MEMORY_API_KEY"

curl --fail-with-body --silent --show-error -X POST "$MEMORY_API/memories/$MEMORY_ID/retrieve" \
  -H "$AUTH" -H 'Content-Type: application/json' --data '{"refreshTtl":true}' |
  jq -r '.text'
# STEP_END
