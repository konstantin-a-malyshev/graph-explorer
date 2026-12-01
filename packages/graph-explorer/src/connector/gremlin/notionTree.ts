import type { VertexId } from "@/core";

import { query } from "@/utils";

import { idParam } from "./idParam";

/** Vertex label of a notion group. */
export const NOTION_GROUP_LABEL = "notionGroup";

/** Vertex label of a notion. */
export const NOTION_LABEL = "notion";

/** Edge label that defines the parent group → child hierarchy. */
export const CONTAINS_LABEL = "contains";

/**
 * Edge label from a group to things it only mentions. Unlike `contains`, the
 * targets are not part of the group.
 */
export const REFERS_TO_LABEL = "refersTo";

/** Vertex property holding the human readable name of a notion or group. */
export const CAPTION_PROPERTY = "caption";

/**
 * Indexed vertex property mirroring the vertex label. Filtering on it lets the
 * database use its index instead of scanning every vertex.
 */
export const TYPE_PROPERTY = "type";

/** Marker in a group's caption that makes it a top level entry of the tree. */
export const ROOT_CAPTION_MARKER = "(root)";

/**
 * Builds a Gremlin traversal returning every notion group whose caption
 * contains the root marker. These groups are the top level of the Tree View.
 *
 * Narrows by the indexed `type` property first so the caption scan only runs
 * over notion groups.
 */
export function rootNotionGroupsQuery(): string {
  return query`
    g.V()
      .has("${TYPE_PROPERTY}", "${NOTION_GROUP_LABEL}")
      .has("${CAPTION_PROPERTY}", containing("${ROOT_CAPTION_MARKER}"))
  `;
}

/**
 * Builds a Gremlin traversal returning the notions and notion groups directly
 * contained by the given notion group.
 */
export function notionGroupChildrenQuery(groupId: VertexId): string {
  return query`
    g.V(${idParam(groupId)})
      .out("${CONTAINS_LABEL}")
      .hasLabel("${NOTION_GROUP_LABEL}", "${NOTION_LABEL}")
      .dedup()
  `;
}

/**
 * Builds a Gremlin traversal returning every vertex the given notion group
 * refers to, whatever its label.
 */
export function notionGroupReferencesQuery(groupId: VertexId): string {
  return query`
    g.V(${idParam(groupId)})
      .out("${REFERS_TO_LABEL}")
      .dedup()
  `;
}

/**
 * Builds a Gremlin traversal returning the vertices on one `contains` path
 * from the given vertex up to a root notion group, starting with the vertex
 * itself and ending with the root. Returns nothing when no root contains it.
 */
export function notionTreePathToRootQuery(vertexId: VertexId): string {
  return query`
    g.V(${idParam(vertexId)})
      .until(
        __.has("${TYPE_PROPERTY}", "${NOTION_GROUP_LABEL}")
          .has("${CAPTION_PROPERTY}", containing("${ROOT_CAPTION_MARKER}"))
      )
      .repeat(
        __.in("${CONTAINS_LABEL}")
          .hasLabel("${NOTION_GROUP_LABEL}")
          .simplePath()
      )
      .limit(1)
      .path()
      .unfold()
  `;
}
