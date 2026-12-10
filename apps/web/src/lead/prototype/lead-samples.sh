#!/usr/bin/env bash
# PROTOTYPE (#65), throwaway.
# Collects the real Jira responses #65 needs before the Lead section is built. Read-only: nothing is changed in Jira.
# Each response lands in its own JSON file under $OUT, for Claude to read. Trim or anonymise before sharing further.
#
# acli where it can (search, view, sprints, comments); curl with ostraka's own token (the ostraka-jira Keychain item,
# through the Atlassian gateway, exactly as the app will call it) for what acli has no command for: the field list,
# transitions, priorities, permissions and dev-status.
set -euo pipefail

# Usage: lead-samples.sh <RMI key> <Story key>
#   RMI:   one with Epics, Stories and Sub-tasks under it (e.g. SCHED-10566)
#   Story: one in "In Review" with an open MR and a merged one
RMI=${1:?Usage: lead-samples.sh <RMI key> <Story key>}
STORY=${2:?Usage: lead-samples.sh <RMI key> <Story key>}

OUT=${OUT:-$HOME/lead-samples}
mkdir -p "$OUT"
CONFIG=$HOME/.config/ostraka/config.yml
jira_conf() { sed -n '/^jira:/,/^[^ ]/p' "$CONFIG" | awk -v k="$1:" '$1 == k { print $2 }'; }
CLOUD=$(jira_conf cloud_id)
EMAIL=$(jira_conf email)
BOARD=$(jira_conf board_id)
TOKEN=$(security find-generic-password -s ostraka-jira -w)
GW=https://api.atlassian.com/ex/jira/$CLOUD
get() { curl -sS --fail-with-body -u "$EMAIL:$TOKEN" -H 'Accept: application/json' "$GW$1"; }
save() { echo "→ $OUT/$1"; cat >"$OUT/$1"; }

# 1. Field ids: Team, Sprint, Development (and Rank), found by schema type as the app will do it.
get /rest/api/3/field | jq '[.[] | select((.schema.custom // "") | test("atlassian-team|gh-sprint|devsummary|gh-lexo-rank")) | {id, name, schema}]' | save 01-fields.json
TEAM_F=$(jq -r '.[] | select(.schema.custom | test("atlassian-team")) | .id' "$OUT/01-fields.json" | head -1)
SPRINT_F=$(jq -r '.[] | select(.schema.custom | test("gh-sprint")) | .id' "$OUT/01-fields.json" | head -1)
DEV_F=$(jq -r '.[] | select(.schema.custom | test("devsummary")) | .id' "$OUT/01-fields.json" | head -1)
RANK_F=$(jq -r '.[] | select(.schema.custom | test("gh-lexo-rank")) | .id' "$OUT/01-fields.json" | head -1)
echo "  Team=$TEAM_F Sprint=$SPRINT_F Development=$DEV_F Rank=$RANK_F"

# 2. One RMI, every field: the hierarchy level, the Team value's shape (and the team id the JQL needs).
acli jira workitem view "$RMI" --fields '*all' --json | save 02-rmi-all-fields.json
TEAM_ID=$(jq -r --arg f "$TEAM_F" '.fields[$f].id // .fields[$f] // empty' "$OUT/02-rmi-all-fields.json")
echo "  team id: $TEAM_ID"

# 3. The tree as the app fetches it: one search per level, `parent in (…)`, row fields only, team-filtered, in rank order.
ROW_FIELDS="summary,status,assignee,priority,parent,issuetype,$SPRINT_F,$DEV_F,$TEAM_F"
TEAM_JQL="\"Team[Team]\" = \"$TEAM_ID\""
acli jira workitem search --jql "$TEAM_JQL AND issuetype = RMI AND statusCategory != Done ORDER BY Rank" --fields "$ROW_FIELDS" --limit 5 --json | save 03a-rmis.json
acli jira workitem search --jql "$TEAM_JQL AND parent = $RMI ORDER BY Rank" --fields "$ROW_FIELDS" --json | save 03b-epics-of-rmi.json
EPICS=$(jq -r '[.[].key] | join(",")' "$OUT/03b-epics-of-rmi.json")
if [ -n "$EPICS" ]; then
  acli jira workitem search --jql "$TEAM_JQL AND parent in ($EPICS) ORDER BY Rank" --fields "$ROW_FIELDS" --limit 30 --json | save 03c-work-of-epics.json
  # Does the team filter drop anything under these Epics (items with no Team value)?
  acli jira workitem search --jql "$TEAM_JQL AND parent in ($EPICS)" --count | save 03g-team-filtered-count.txt
  acli jira workitem search --jql "parent in ($EPICS)" --count | save 03h-unfiltered-count.txt
fi
# Orphans: Epics with no RMI, open work with no Epic.
acli jira workitem search --jql "$TEAM_JQL AND issuetype = Epic AND parent is EMPTY AND statusCategory != Done ORDER BY Rank" --fields "$ROW_FIELDS" --limit 5 --json | save 03d-orphan-epics.json
acli jira workitem search --jql "$TEAM_JQL AND issuetype in standardIssueTypes() AND issuetype not in (Epic, RMI) AND parent is EMPTY AND statusCategory != Done ORDER BY Rank" --fields "$ROW_FIELDS" --limit 5 --json | save 03e-orphan-work.json
# Do Sub-tasks carry the Team value too, or must they be fetched by parent alone?
acli jira workitem search --jql "$TEAM_JQL AND issuetype in subTaskIssueTypes()" --count | save 03f-team-subtask-count.txt

# 4. Sprints of the configured board: the active one's end date, then future sprints in order.
acli jira board list-sprints --id "$BOARD" --state active,future --json | save 04-sprints.json

# 5. The Story with MRs: every field (Development summary), its rich description and comments as ADF.
acli jira workitem view "$STORY" --fields '*all' --json | save 05a-story-all-fields.json
STORY_ID=$(jq -r '.id' "$OUT/05a-story-all-fields.json")
acli jira workitem comment list --key "$STORY" --json 2>/dev/null | save 05b-story-comments.json || echo "  (comment list: see 05a's comment field instead)"

# 6. Its MR links: the undocumented dev-status API through the gateway (the open question), then its summary.
get "/rest/dev-status/latest/issue/detail?issueId=$STORY_ID&applicationType=GitLab&dataType=pullrequest" | save 06a-dev-status-detail.json || echo "  dev-status detail failed: kept in the file"
get "/rest/dev-status/latest/issue/summary?issueId=$STORY_ID" | save 06b-dev-status-summary.json || echo "  dev-status summary failed: kept in the file"

# 7. What the side panel offers: the Story's transitions, the priorities, and whether this token may edit.
get "/rest/api/3/issue/$STORY/transitions" | save 07a-transitions.json
get "/rest/api/3/priority" | save 07b-priorities.json
get "/rest/api/3/mypermissions?issueKey=$STORY&permissions=EDIT_ISSUES,TRANSITION_ISSUES,ASSIGN_ISSUES,ADD_COMMENTS" | save 07c-my-permissions.json

echo "Done: $(ls "$OUT" | wc -l | tr -d ' ') files in $OUT"
