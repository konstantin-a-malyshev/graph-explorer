import type { Vertex, VertexType } from "@/core";

import { NOTION_GROUP_LABEL } from "@/connector/gremlin/notionTree";

/** Whether the vertex is a notion group, which can contain other vertices. */
export function isNotionGroup(vertex: Vertex) {
  const notionGroupType = NOTION_GROUP_LABEL as VertexType;
  return (
    vertex.type === notionGroupType || vertex.types.includes(notionGroupType)
  );
}
