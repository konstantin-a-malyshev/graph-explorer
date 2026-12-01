import { type QueryClient, queryOptions } from "@tanstack/react-query";

import type { Vertex, VertexId, VertexType } from "@/core";
import type { GraphExplorerMeta } from "@/core/queryClient";

import { getAllGraphableEntities, type ResultVertex } from "../entities";
import {
  CAPTION_PROPERTY,
  NOTION_GROUP_LABEL,
  notionGroupChildrenQuery,
  notionGroupReferencesQuery,
  notionTreePathToRootQuery,
  rootNotionGroupsQuery,
} from "../gremlin/notionTree";
import { getExplorer, updateDetailsCacheFromEntities } from "./helpers";
import { patchEntityDetails } from "./patchEntityDetails";

/**
 * Common prefix of every Tree View query. Invalidate it to reload the whole
 * tree, for example after a vertex moved to another group.
 */
export const notionTreeQueryKey = ["notion-tree"] as const;

/**
 * Loads the top level of the Tree View: the notion groups whose caption is
 * marked as root.
 *
 * The tree is loaded independently from the graph canvas, so these queries
 * never touch the canvas state.
 */
export function rootNotionGroupsTreeQuery() {
  return queryOptions({
    queryKey: [...notionTreeQueryKey, "roots"],
    // The tree only reloads on demand (refresh button, moves, edits).
    staleTime: Infinity,
    queryFn: ({ signal, meta, client }) =>
      fetchNotionTreeVertices(rootNotionGroupsQuery(), {
        signal,
        meta,
        client,
      }),
  });
}

/** What an expanded notion group shows in the Tree View. */
export type NotionGroupTreeContent = {
  /** Notions and notion groups the group contains. */
  children: Vertex[];
  /** Vertices the group only refers to; they are not part of the group. */
  references: Vertex[];
};

/**
 * Loads what an expanded notion group shows: the notions and groups it
 * contains, and the vertices it refers to.
 */
export function notionGroupChildrenTreeQuery(groupId: VertexId) {
  return queryOptions({
    queryKey: [...notionTreeQueryKey, "children", groupId],
    staleTime: Infinity,
    queryFn: async ({
      signal,
      meta,
      client,
    }): Promise<NotionGroupTreeContent> => {
      const context = { signal, meta, client };
      const [children, references] = await Promise.all([
        fetchNotionTreeVertices(notionGroupChildrenQuery(groupId), context),
        fetchNotionTreeVertices(notionGroupReferencesQuery(groupId), context),
      ]);
      return { children, references };
    },
  });
}

/**
 * Finds where a vertex sits in the Tree View: the ids of one chain of groups
 * from a root group down to the vertex, ending with the vertex itself. Empty
 * when no root group contains the vertex.
 *
 * Always asks the database, because the tree may have changed since the last
 * lookup.
 */
export function notionTreePathQuery(vertexId: VertexId) {
  return queryOptions({
    queryKey: [...notionTreeQueryKey, "path", vertexId],
    staleTime: 0,
    queryFn: async ({ signal, meta }): Promise<VertexId[]> => {
      const explorer = getExplorer(meta);
      if (explorer.connection.queryEngine !== "gremlin") {
        throw new Error(
          "The Tree View is only supported on Gremlin connections",
        );
      }

      const response = await explorer.rawQuery(
        { query: notionTreePathToRootQuery(vertexId) },
        { signal },
      );

      const idsFromVertexToRoot = response.results
        .filter(
          (entity): entity is ResultVertex => entity.entityType === "vertex",
        )
        .map(vertex => vertex.id);
      return idsFromVertexToRoot.toReversed();
    },
  });
}

type NotionTreeFetchContext = {
  signal: AbortSignal;
  meta: GraphExplorerMeta | undefined;
  client: QueryClient;
};

async function fetchNotionTreeVertices(
  gremlinQuery: string,
  context: NotionTreeFetchContext,
): Promise<Vertex[]> {
  const explorer = getExplorer(context.meta);
  if (explorer.connection.queryEngine !== "gremlin") {
    throw new Error("The Tree View is only supported on Gremlin connections");
  }

  const response = await explorer.rawQuery(
    { query: gremlinQuery },
    { signal: context.signal },
  );

  // Reuse the standard detail fetching, so vertices returned without their
  // properties still get a caption, and the details cache is warm when a tree
  // vertex is later dropped on the graph.
  updateDetailsCacheFromEntities(context.client, response.results);
  const patchedResults = await patchEntityDetails(
    context.client,
    response.results,
  );
  const { vertices } = getAllGraphableEntities(patchedResults);

  return vertices.toSorted(compareNotionTreeVertices);
}

/** Groups first, then by caption in natural order ("2" before "10"). */
export function compareNotionTreeVertices(a: Vertex, b: Vertex) {
  const groupOrderDifference = groupSortOrder(a) - groupSortOrder(b);
  if (groupOrderDifference !== 0) {
    return groupOrderDifference;
  }
  return captionOf(a).localeCompare(captionOf(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function groupSortOrder(vertex: Vertex) {
  const isGroup = vertex.types.includes(NOTION_GROUP_LABEL as VertexType);
  return isGroup ? 0 : 1;
}

function captionOf(vertex: Vertex) {
  const caption = vertex.attributes[CAPTION_PROPERTY];
  return caption == null ? String(vertex.id) : String(caption);
}
