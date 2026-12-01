import type { Vertex, VertexType } from "@/core";

import {
  NOTION_GROUP_LABEL,
  NOTION_LABEL,
} from "@/connector/gremlin/notionTree";

function hasType(vertex: Vertex, type: string) {
  const vertexType = type as VertexType;
  return vertex.type === vertexType || vertex.types.includes(vertexType);
}

/** Whether the vertex is a notion group, which can contain other vertices. */
export function isNotionGroup(vertex: Vertex) {
  return hasType(vertex, NOTION_GROUP_LABEL);
}

/** Whether the vertex is a notion or a notion group, so it can sit in the tree. */
export function isNotionOrNotionGroup(vertex: Vertex) {
  return hasType(vertex, NOTION_LABEL) || isNotionGroup(vertex);
}
