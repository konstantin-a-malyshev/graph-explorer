import type { DragEvent } from "react";

import { useMutation } from "@tanstack/react-query";
import { useAtomCallback } from "jotai/utils";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { vertexDetailsQuery } from "@/connector";
import { nodesAtom, type VertexId } from "@/core";
import { useAddToGraph } from "@/hooks";
import {
  getTreeVertexDragData,
  isTreeVertexDrag,
} from "@/modules/TreeView/treeVertexDragData";
import { logger } from "@/utils";
import { createDisplayError } from "@/utils/createDisplayError";

import { useGraphSelection } from "./useGraphSelection";

/**
 * Lets the graph canvas accept vertices dragged out of the Tree View. Dropping
 * is the only way a tree vertex reaches the graph; once added it is a regular
 * graph vertex, independent from the tree.
 *
 * Returns the drag handlers to spread on the drop area and whether a tree
 * vertex is currently dragged over it, for highlighting.
 */
export function useDropTreeVertexOnGraph() {
  const [isTreeVertexOver, setIsTreeVertexOver] = useState(false);
  const addToGraph = useAddToGraph();
  const { replaceGraphSelection } = useGraphSelection();
  const getCanvasVertices = useAtomCallback(
    useCallback(get => get(nodesAtom), []),
  );

  const { mutate: addTreeVertexToGraph } = useMutation({
    mutationFn: async (vertexId: VertexId, { client }) => {
      // Already on the graph: just point the user to it.
      if (getCanvasVertices().has(vertexId)) {
        replaceGraphSelection({ vertices: [vertexId] });
        return;
      }

      const { vertex } = await client.fetchQuery(vertexDetailsQuery(vertexId));
      if (vertex == null) {
        throw new Error("The vertex no longer exists in the database");
      }
      await addToGraph({ vertices: [vertex] });
    },
    onError: error => {
      logger.error("Failed to add the tree vertex to the graph", error);
      toast.error(createDisplayError(error).message);
    },
  });

  const acceptTreeVertexDrag = (event: DragEvent<HTMLElement>) => {
    if (!isTreeVertexDrag(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsTreeVertexOver(true);
  };

  const dropTargetProps = {
    onDragEnter: acceptTreeVertexDrag,
    onDragOver: acceptTreeVertexDrag,
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      // Moving between child elements of the drop area also fires dragleave.
      const enteredElement = event.relatedTarget;
      if (
        enteredElement instanceof Node &&
        event.currentTarget.contains(enteredElement)
      ) {
        return;
      }
      setIsTreeVertexOver(false);
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const vertexId = getTreeVertexDragData(event.dataTransfer);
      if (vertexId == null) {
        return;
      }
      event.preventDefault();
      setIsTreeVertexOver(false);
      addTreeVertexToGraph(vertexId);
    },
  };

  return { isTreeVertexOver, dropTargetProps };
}
