#!/usr/bin/env bash
# PROTOTYPE (#65), throwaway.
# Collects the real Jira responses #65 needs before the Lead section is built. Read-only: nothing is changed in Jira.
# Every request is the one ostraka will make: REST API v3 through the Atlassian gateway, with jira.email and the
# ostraka-jira Keychain token, so the responses (and any refusals) are what the app will get.
# Each response lands in its own file under $OUT, for Claude to read. Trim or anonymise before sharing further.
#
# Usage: lead-samples.sh <RMI key> <Story key>
#   RMI:   one with Epics, Stories and Sub-tasks under it (e.g. SCHED-10566)
#   Story: one in "In Review" with an open MR and a merged one (or at least one linked MR)
set -euo pipefail

RMI=${1:?Usage: lead-samples.sh <RMI key> <Story key>}
STORY=${2:?Usage: lead-samples.sh <RMI key> <Story key>}

OUT=${OUT:-$HOME/lead-samples}
mkdir -p "$OUT"
CONFIG=$HOME/.config/ostraka/config.yml
jira_conf() { sed -n '/^jira:/,/^[^ ]/p' "$CONFIG" | awk -v k="$1:" '$1 == k { print $2 }' | tr -d "\"'"; }
CLOUD=$(jira_conf cloud_id)
EMAIL=$(jira_conf email)
TOKEN=$(security find-generic-password -s ostraka-jira -w)
GW=https://api.atlassian.com/ex/jira/$CLOUD

# A request as ostraka makes it. The HTTP status goes to the terminal; a refusal's body is still saved, since what
# Jira says when it refuses is a sample too.
call() { # call <file> <method> <path> [json body]
  local file=$1 method=$2 path=$3 body=${4:-}
  local args=(-sS -o "$OUT/$file" -w '%{http_code}' -u "$EMAIL:$TOKEN" -H 'Accept: application/json' -X "$method")
  if [ -n "$body" ]; then args+=(-H 'Content-Type: application/json' --data "$body"); fi
  local code
  code=$(curl "${args[@]}" "$GW$path")
  printf '  %s %-34s %s\n' "$code" "$file" "$( [ "${code:0:1}" = 2 ] || echo '← refused, see the file')"
}
search() { # search <file> <jql> <fields> [maxResults]
  call "$1" POST /rest/api/3/search/jql "$(jq -nc --arg jql "$2" --arg fields "$3" --argjson max "${4:-50}" '{jql: $jql, fields: ($fields | split(",")), maxResults: $max}')"
}
count() { # count <file> <jql>
  call "$1" POST /rest/api/3/search/approximate-count "$(jq -nc --arg jql "$2" '{jql: $jql}')"
}

echo "1. Field ids, found by schema type as the app does"
call 01-fields-all.json GET /rest/api/3/field
if ! jq -e 'type == "array"' "$OUT/01-fields-all.json" >/dev/null; then
  echo "Jira refused the token (see 01-fields-all.json): check jira.email, jira.cloud_id and the ostraka-jira Keychain item." >&2
  exit 1
fi
jq '[.[] | select((.schema.custom // "") | test("atlassian-team|gh-sprint|devsummary|gh-lexo-rank")) | {id, name, schema}]' "$OUT/01-fields-all.json" >"$OUT/01-fields.json"
field() { jq -r --arg t "$1" '[.[] | select(.schema.custom | test($t)) | .id][0] // empty' "$OUT/01-fields.json"; }
TEAM_F=$(field atlassian-team) SPRINT_F=$(field gh-sprint) DEV_F=$(field devsummary) RANK_F=$(field gh-lexo-rank)
echo "  Team=$TEAM_F Sprint=$SPRINT_F Development=$DEV_F Rank=$RANK_F"

echo "2. One RMI, every field: hierarchy level, the Team value's shape and the team id"
call 02-rmi-all-fields.json GET "/rest/api/3/issue/$RMI?fields=*all"
TEAM_ID=$(jq -r --arg f "$TEAM_F" '.fields[$f] | if type == "object" then .id else . end // empty' "$OUT/02-rmi-all-fields.json")
echo "  team id: $TEAM_ID"

echo "3. The tree as the app fetches it: a search per level, row fields only, team-filtered, in rank order"
ROW_FIELDS="summary,status,assignee,priority,parent,issuetype,$SPRINT_F,$DEV_F,$TEAM_F"
TEAM_JQL="\"Team[Team]\" = \"$TEAM_ID\""
search 03a-rmis.json "$TEAM_JQL AND issuetype = RMI AND statusCategory != Done ORDER BY Rank" "$ROW_FIELDS" 5
search 03b-epics-of-rmi.json "$TEAM_JQL AND parent = $RMI ORDER BY Rank" "$ROW_FIELDS"
EPICS=$(jq -r '[.issues[]?.key] | join(",")' "$OUT/03b-epics-of-rmi.json")
if [ -n "$EPICS" ]; then
  search 03c-work-of-epics.json "$TEAM_JQL AND parent in ($EPICS) ORDER BY Rank" "$ROW_FIELDS" 30
  # Does the Team filter drop anything under these Epics (items with no Team value)?
  count 03g-count-team-filtered.json "$TEAM_JQL AND parent in ($EPICS)"
  count 03h-count-unfiltered.json "parent in ($EPICS)"
  WORK=$(jq -r '[.issues[]?.key] | join(",")' "$OUT/03c-work-of-epics.json")
  if [ -n "$WORK" ]; then search 03i-subtasks-of-work.json "parent in ($WORK) ORDER BY Rank" "$ROW_FIELDS" 30; fi
fi
# Orphans: Epics with no RMI, open work with no Epic.
search 03d-orphan-epics.json "$TEAM_JQL AND issuetype = Epic AND parent is EMPTY AND statusCategory != Done ORDER BY Rank" "$ROW_FIELDS" 5
search 03e-orphan-work.json "$TEAM_JQL AND issuetype in standardIssueTypes() AND issuetype not in (Epic, RMI) AND parent is EMPTY AND statusCategory != Done ORDER BY Rank" "$ROW_FIELDS" 5
# Do sub-tasks carry the Team value too, or must they be fetched by parent alone?
count 03f-count-team-subtasks.json "$TEAM_JQL AND issuetype in subTaskIssueTypes()"
# Sprints as the app sees them: the Sprint field's values on open sprint work (active, then future ones with dates).
search 03j-open-sprint-work.json "$TEAM_JQL AND sprint in (openSprints(), futureSprints()) ORDER BY Rank" "summary,status,$SPRINT_F" 20

echo "4. The Story with MRs: every field (Development summary), description and comments as ADF"
call 04a-story-all-fields.json GET "/rest/api/3/issue/$STORY?fields=*all"
call 04b-story-comments.json GET "/rest/api/3/issue/$STORY/comment?orderBy=created"
STORY_ID=$(jq -r '.id // empty' "$OUT/04a-story-all-fields.json")

echo "5. Its MR links: the undocumented dev-status API, through the gateway (the open question)"
call 05a-dev-status-detail.json GET "/rest/dev-status/latest/issue/detail?issueId=$STORY_ID&applicationType=GitLab&dataType=pullrequest"
call 05b-dev-status-summary.json GET "/rest/dev-status/latest/issue/summary?issueId=$STORY_ID"

echo "6. What the side panel offers: transitions, priorities, and what this account may do"
call 06a-transitions.json GET "/rest/api/3/issue/$STORY/transitions"
call 06b-priorities.json GET /rest/api/3/priority
# The account's Jira permissions, not the token's scopes: write:jira-work only shows once an edit is tried.
call 06c-my-permissions.json GET "/rest/api/3/mypermissions?issueKey=$STORY&permissions=EDIT_ISSUES,TRANSITION_ISSUES,ASSIGN_ISSUES,ADD_COMMENTS"

echo "Done: $(ls "$OUT" | wc -l | tr -d ' ') files in $OUT"
