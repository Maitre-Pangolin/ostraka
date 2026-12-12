// Which rows show, so GitLab is asked about their MRs only: the open, unfiltered Tree rows, or the Team tab's rows in
// its horizon for unfolded members, whose Development field reports MRs.
import { memberWork, UNASSIGNED, type Horizon, type LeadData, type LeadIssue, type LeadNode, type LeadTree } from '@ostraka/core/lead'
import type { Member } from './team-tab'

/** A member's key in the folded set: their Jira account id, `none` for Unassigned. */
export const memberKey = (member: Member) => member.accountId ?? UNASSIGNED

/** The rows the tree shows (open and not filtered out) whose Development field reports MRs: what GitLab is asked about. */
export function treeRowsWithMrs(tree: LeadTree, open: ReadonlySet<string>): string[] {
  const keys: string[] = []
  const walk = (nodes: LeadNode[]) => {
    for (const node of nodes) {
      if (tree.visible(node) === 'hide') continue
      if (node.mrs) keys.push(node.key)
      if (open.has(node.key)) walk(tree.children(node.key))
    }
  }
  walk(tree.roots)
  return keys
}

/** The rows the tab shows (unfolded members, this horizon, the filter) whose Development field reports MRs. */
export function teamRowsWithMrs(
  data: LeadData,
  members: Member[],
  horizon: Horizon,
  folded: ReadonlySet<string>,
  match?: (issue: LeadIssue) => boolean,
): string[] {
  return members
    .filter((member) => !folded.has(memberKey(member)))
    .flatMap((member) => {
      const work = memberWork(data, member.accountId, match)
      return horizon === 'sprint' ? work.sprint : work.upcoming.flatMap((bucket) => bucket.items)
    })
    .filter((issue) => issue.mrs)
    .map((issue) => issue.key)
}
