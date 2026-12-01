import { atomWithReset } from "jotai/utils";

import type { VertexId } from "@/core";

/**
 * Groups expanded in the Tree View. Kept outside the tree so other parts of
 * the app, like the graph context menu, can reveal a vertex in the tree.
 */
export const notionTreeExpandedIdsAtom = atomWithReset(new Set<VertexId>());

/**
 * The vertex last selected in the Tree View, whether or not it is on the
 * graph. The details panel shows it while nothing is selected on the graph.
 * Any change to the graph selection clears it.
 */
export const treeSelectedVertexIdAtom = atomWithReset<VertexId | null>(null);

/** Identifies one row of the Tree View by its vertex and the groups above it. */
export type NotionTreeRowLocation = {
  vertexId: VertexId;
  /** Ids of the groups above the row, from the root down to its parent. */
  ancestorIds: VertexId[];
};

/**
 * A row the Tree View should scroll into view as soon as it is rendered. The
 * row clears the request once it has scrolled.
 */
export const notionTreeRevealRequestAtom =
  atomWithReset<NotionTreeRowLocation | null>(null);

export function isSameTreeRow(
  first: NotionTreeRowLocation,
  second: NotionTreeRowLocation,
) {
  return (
    first.vertexId === second.vertexId &&
    first.ancestorIds.length === second.ancestorIds.length &&
    first.ancestorIds.every(
      (ancestorId, index) => ancestorId === second.ancestorIds[index],
    )
  );
}
