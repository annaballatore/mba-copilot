/**
 * Filters the document tree by a search word. Free of React and Next.js imports so
 * `node --test` runs it directly.
 */

/** The parts of a tree node the filter needs. */
export interface FilterableNode {
  name: string;
  type: 'folder' | 'file';
  children: FilterableNode[];
  documentIds: string[];
}

/** True when `name` contains `query` (already trimmed and lower-cased), ignoring case. */
export function nameMatches(name: string, query: string): boolean {
  return name.toLowerCase().includes(query);
}

/**
 * The part of a tree that matches `query`, or null when none of it does.
 *
 * A file stays when its name matches. A folder whose own name matches stays whole, with
 * everything inside it; otherwise it stays with only the children that match. A kept
 * folder's `documentIds` list just the documents still shown, so ticking it ticks what the
 * search found. An empty `query` returns the tree as it is.
 */
export function filterTree<T extends FilterableNode>(node: T, query: string): T | null {
  if (!query) return node;
  if (node.type === 'file') return nameMatches(node.name, query) ? node : null;
  if (nameMatches(node.name, query)) return node;
  const children = node.children.flatMap((child) => {
    const kept = filterTree(child as T, query);
    return kept ? [kept] : [];
  });
  if (children.length === 0) return null;
  return { ...node, children, documentIds: children.flatMap((child) => child.documentIds) };
}
