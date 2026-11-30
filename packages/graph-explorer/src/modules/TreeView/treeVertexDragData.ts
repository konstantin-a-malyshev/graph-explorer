import { createVertexId, type VertexId } from "@/core";

/**
 * Custom drag data type for a vertex dragged out of the Tree View. A custom
 * type lets drop targets (the graph canvas) accept only tree vertices and
 * ignore unrelated drags such as files or text.
 */
export const TREE_VERTEX_DRAG_TYPE = "application/x-graph-explorer-tree-vertex";

type TreeVertexDragPayload = {
  vertexId: VertexId;
};

/** Stores the dragged tree vertex on the drag event's data transfer. */
export function setTreeVertexDragData(
  dataTransfer: DataTransfer,
  vertexId: VertexId,
  label: string,
) {
  const payload: TreeVertexDragPayload = { vertexId };
  // JSON keeps numeric ids (e.g. JanusGraph) numeric.
  dataTransfer.setData(TREE_VERTEX_DRAG_TYPE, JSON.stringify(payload));
  dataTransfer.setData("text/plain", label);
}

/**
 * Whether the drag carries a tree vertex. Only the data types (not the data)
 * are readable while dragging over a target, so this is what `dragover`
 * handlers should use.
 */
export function isTreeVertexDrag(dataTransfer: DataTransfer) {
  return Array.from(dataTransfer.types).includes(TREE_VERTEX_DRAG_TYPE);
}

/** Reads the dragged tree vertex id on drop, or null if there is none. */
export function getTreeVertexDragData(
  dataTransfer: DataTransfer,
): VertexId | null {
  const serializedPayload = dataTransfer.getData(TREE_VERTEX_DRAG_TYPE);
  if (!serializedPayload) {
    return null;
  }

  try {
    const payload: unknown = JSON.parse(serializedPayload);
    if (payload == null || typeof payload !== "object") {
      return null;
    }
    const rawVertexId = (payload as Record<string, unknown>).vertexId;
    if (typeof rawVertexId !== "string" && typeof rawVertexId !== "number") {
      return null;
    }
    return createVertexId(rawVertexId);
  } catch {
    return null;
  }
}
