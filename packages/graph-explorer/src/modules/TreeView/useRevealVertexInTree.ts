import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { toast } from "sonner";

import { notionTreePathQuery } from "@/connector";
import { userLayoutAtom, type VertexId } from "@/core";
import { useGraphSelection } from "@/modules/GraphViewer/useGraphSelection";
import { createDisplayError } from "@/utils/createDisplayError";

import {
  notionTreeExpandedIdsAtom,
  notionTreeRevealRequestAtom,
  treeSelectedVertexIdAtom,
} from "./notionTreeState";

/**
 * Finds a graph vertex in the Tree View: shows the tree, expands the groups
 * leading to the vertex, selects it and scrolls its row into view.
 */
export function useRevealVertexInTree() {
  const queryClient = useQueryClient();
  const setUserLayout = useSetAtom(userLayoutAtom);
  const setExpandedIds = useSetAtom(notionTreeExpandedIdsAtom);
  const setTreeSelectedVertexId = useSetAtom(treeSelectedVertexIdAtom);
  const setRevealRequest = useSetAtom(notionTreeRevealRequestAtom);
  const { replaceGraphSelection } = useGraphSelection();

  return async (vertexId: VertexId) => {
    let pathFromRoot: VertexId[];
    try {
      pathFromRoot = await queryClient.fetchQuery(
        notionTreePathQuery(vertexId),
      );
    } catch (error) {
      toast.error(createDisplayError(error).message);
      return;
    }

    if (pathFromRoot.length === 0) {
      toast.info("Not found in the tree: no root notion group contains it");
      return;
    }

    const ancestorIds = pathFromRoot.slice(0, -1);

    setUserLayout(prev => ({
      ...prev,
      activeToggles: new Set(prev.activeToggles).add("tree-view"),
    }));
    setExpandedIds(prev => new Set([...prev, ...ancestorIds]));
    replaceGraphSelection({ vertices: [vertexId], disableSideEffects: true });
    // Set after the graph selection, which clears the tree selection.
    setTreeSelectedVertexId(vertexId);
    setRevealRequest({ vertexId, ancestorIds });
  };
}
