// PROTOTYPE (#65), throwaway: which tree nodes are expanded, and the quick-collapse moves.
import { SET_CODEC, useStored } from './stored'
import type { Level, Tree } from './data'

export const LEVEL_NAME: Record<Level, string> = { 2: 'RMI', 1: 'Epic', 0: 'Story', [-1]: 'Sub-task' }
export const LEVELS: Level[] = [2, 1, 0, -1]

export function useExpansion(tree: Tree, initialDepth: Level = 1) {
  const all = () => [...tree.byKey.values()]
  const openTo = (depth: Level) => new Set(all().filter((i) => i.level > depth && tree.children(i.key).length).map((i) => i.key))
  // Kept per browser: the Team tab and a reload find the tree folded as it was left.
  const [expanded, setExpanded] = useStored('ostraka.prototype.lead-tree-expanded', () => openTo(initialDepth), SET_CODEC)
  return {
    expanded,
    isOpen: (key: string) => expanded.has(key),
    toggle: (key: string) =>
      setExpanded((set) => {
        const next = new Set(set)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      }),
    /** Every node shows down to `depth`; deeper ones are folded. */
    expandAllTo: (depth: Level) => setExpanded(openTo(depth)),
    /** This node's subtree shows down to `depth`, the rest of the tree left as it is. */
    expandSubtreeTo: (key: string, depth: Level) =>
      setExpanded((set) => {
        const next = new Set(set)
        const node = tree.byKey.get(key)
        if (node && node.level > depth) next.add(key)
        for (const d of tree.descendants(key)) {
          if (d.level > depth && tree.children(d.key).length) next.add(d.key)
          else next.delete(d.key)
        }
        return next
      }),
    collapseAll: () => setExpanded(new Set()),
    /** Opens every node with a filter match somewhere under it. */
    revealMatches: () => {
      const match = tree.match
      if (!match) return
      setExpanded(new Set(all().filter((i) => tree.descendants(i.key).some((d) => !d.virtual && match(d))).map((i) => i.key)))
    },
    collapseSubtree: (key: string) =>
      setExpanded((set) => {
        const next = new Set(set)
        next.delete(key)
        for (const d of tree.descendants(key)) next.delete(d.key)
        return next
      }),
    /** The deepest level showing under a node, for the per-row control's state. */
    depthUnder: (key: string): Level | undefined => {
      if (!expanded.has(key)) return undefined
      let deepest = tree.byKey.get(key)!.level
      const walk = (k: string) => {
        for (const child of tree.children(k)) {
          deepest = Math.min(deepest, child.level) as Level
          if (expanded.has(child.key)) walk(child.key)
        }
      }
      walk(key)
      return deepest as Level
    },
  }
}
export type Expansion = ReturnType<typeof useExpansion>
