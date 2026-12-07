# EXAMPLE: iris_agent_memory_hybrid_search
# STEP_START hybrid-search
set -euo pipefail
MEMORY_API="${IRIS_AGENT_MEMORY_URL%/}/iris/data/v1/agent-memory/stores/$IRIS_AGENT_MEMORY_STORE_ID"
AUTH="Authorization: Bearer $IRIS_AGENT_MEMORY_API_KEY"

curl --fail-with-body --silent --show-error -X POST "$MEMORY_API/memories/search" \
  -H "$AUTH" -H 'Content-Type: application/json' \
  --data '{"query":"Atlas Pro refund policy","hybrid":true,"filter":{"ownerId":{"eq":"quickstart-user"}},"limit":10}' |
  jq '.items[] | {text, hybridScore}'
# STEP_END
