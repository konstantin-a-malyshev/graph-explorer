import type { QueryEngine } from "@shared/types";

// @vitest-environment happy-dom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import type { Explorer } from "@/connector";

import { TooltipProvider } from "@/components";
import { GraphProvider } from "@/components/Graph";
import { createResultVertex } from "@/connector/entities";
import {
  createEdge,
  createVertex,
  type Edge,
  edgesSelectedIdsAtom,
  type EdgeId,
  getAppStore,
  nodesAtom,
  nodesSelectedIdsAtom,
  userLayoutAtom,
  type Vertex,
  type VertexId,
} from "@/core";
import { createQueryClient } from "@/core/queryClient";
import {
  notionTreeRevealRequestAtom,
  treeSelectedVertexIdAtom,
} from "@/modules/TreeView/notionTreeState";
import { DbState, FakeExplorer, TestProvider } from "@/utils/testing";

import ContextMenu from "./ContextMenu";

function vertexOfType(type: string, id = `${type}-1`) {
  return createVertex({
    id,
    types: [type],
    attributes: { caption: `${id} caption` },
  });
}

function edgeBetween(source: Vertex, target: Vertex) {
  return createEdge({
    id: `${source.id}-contains-${target.id}`,
    type: "contains",
    sourceId: source.id,
    targetId: target.id,
  });
}

/**
 * Renders the context menu opened on the given entities of the graph, with
 * the given graph selection.
 */
function renderContextMenu({
  vertices = [],
  edges = [],
  affectedVertexIds = [],
  affectedEdgeIds = [],
  selectedVertexIds = [],
  selectedEdgeIds = [],
  queryEngine = "gremlin",
}: {
  vertices?: Vertex[];
  edges?: Edge[];
  affectedVertexIds?: VertexId[];
  affectedEdgeIds?: EdgeId[];
  selectedVertexIds?: VertexId[];
  selectedEdgeIds?: EdgeId[];
  queryEngine?: QueryEngine;
}) {
  const explorer = new FakeExplorer();
  explorer.connection = { ...explorer.connection, queryEngine };
  const dbState = new DbState(explorer);
  dbState.activeConfig.connection!.queryEngine = queryEngine;
  for (const vertex of vertices) {
    explorer.addVertex(vertex);
    dbState.addVertexToGraph(vertex);
  }
  for (const edge of edges) {
    explorer.addEdge(edge);
    dbState.addEdgeToGraph(edge);
  }
  const store = getAppStore();
  dbState.applyTo(store);
  store.set(nodesSelectedIdsAtom, new Set(selectedVertexIds));
  store.set(edgesSelectedIdsAtom, new Set(selectedEdgeIds));

  const onClose = vi.fn();
  render(
    <TestProvider client={createQueryClient()} store={store}>
      <TooltipProvider>
        <GraphProvider>
          <ContextMenu
            affectedNodesIds={affectedVertexIds}
            affectedEdgesIds={affectedEdgeIds}
            onClose={onClose}
          />
        </GraphProvider>
      </TooltipProvider>
    </TestProvider>,
  );

  return { explorer, store, onClose };
}

/** Renders the context menu opened on a single vertex of the graph. */
function renderContextMenuOn(
  vertex: Vertex,
  queryEngine: QueryEngine = "gremlin",
) {
  return renderContextMenu({
    vertices: [vertex],
    affectedVertexIds: [vertex.id],
    queryEngine,
  });
}

describe("ContextMenu", () => {
  describe("on a single vertex", () => {
    test.each(["notion", "notionGroup"])(
      "offers to show a %s in the tree",
      type => {
        renderContextMenuOn(vertexOfType(type));

        expect(
          screen.getByRole("button", { name: "Show in tree" }),
        ).toBeVisible();
      },
    );

    test("does not offer to show other vertices in the tree", () => {
      renderContextMenuOn(vertexOfType("verse"));

      expect(
        screen.queryByRole("button", { name: "Show in tree" }),
      ).not.toBeInTheDocument();
    });

    test("does not offer to show a notion in the tree on non-Gremlin connections", () => {
      renderContextMenuOn(vertexOfType("notion"), "openCypher");

      expect(
        screen.queryByRole("button", { name: "Show in tree" }),
      ).not.toBeInTheDocument();
    });

    test("reveals the vertex in the tree and closes the menu", async () => {
      const user = userEvent.setup();
      const notion = vertexOfType("notion");
      const { explorer, store, onClose } = renderContextMenuOn(notion);
      vi.spyOn(explorer as Explorer, "rawQuery").mockResolvedValue({
        results: [
          createResultVertex({ id: notion.id, types: ["notion"] }),
          createResultVertex({ id: "root", types: ["notionGroup"] }),
        ],
        rawResponse: null,
      });

      await user.click(screen.getByRole("button", { name: "Show in tree" }));

      expect(onClose).toHaveBeenCalled();
      await waitFor(() =>
        expect(store.get(notionTreeRevealRequestAtom)).toEqual({
          vertexId: notion.id,
          ancestorIds: ["root"],
        }),
      );
      expect(store.get(treeSelectedVertexIdAtom)).toBe(notion.id);
    });

    test("opens the details panel with the vertex selected", async () => {
      const user = userEvent.setup();
      const notion = vertexOfType("notion");
      const { store } = renderContextMenuOn(notion);

      await user.click(
        screen.getByRole("button", { name: "Show details panel" }),
      );

      expect(store.get(userLayoutAtom).activeSidebarItem).toBe("details");
      expect(store.get(nodesSelectedIdsAtom)).toEqual(new Set([notion.id]));
    });

    test("removes the vertex from the graph", async () => {
      const user = userEvent.setup();
      const notion = vertexOfType("notion");
      const { store, onClose } = renderContextMenuOn(notion);

      await user.click(
        screen.getByRole("button", { name: /^Remove .* from view$/ }),
      );

      expect(store.get(nodesAtom).has(notion.id)).toBe(false);
      expect(onClose).toHaveBeenCalled();
    });
  });

  describe("on a single edge", () => {
    test("opens the details panel with the edge selected", async () => {
      const user = userEvent.setup();
      const group = vertexOfType("notionGroup");
      const notion = vertexOfType("notion");
      const edge = edgeBetween(group, notion);
      const { store } = renderContextMenu({
        vertices: [group, notion],
        edges: [edge],
        affectedEdgeIds: [edge.id],
      });

      await user.click(
        screen.getByRole("button", { name: "Show details panel" }),
      );

      expect(store.get(userLayoutAtom).activeSidebarItem).toBe("details");
      expect(store.get(edgesSelectedIdsAtom)).toEqual(new Set([edge.id]));
    });

    test("does not offer to show an edge in the tree", () => {
      const group = vertexOfType("notionGroup");
      const notion = vertexOfType("notion");
      const edge = edgeBetween(group, notion);
      renderContextMenu({
        vertices: [group, notion],
        edges: [edge],
        affectedEdgeIds: [edge.id],
      });

      expect(
        screen.queryByRole("button", { name: "Show in tree" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("on a selection of several entities", () => {
    test("acts on the whole selection when opened on one of its vertices", async () => {
      const user = userEvent.setup();
      const first = vertexOfType("notion", "notion-1");
      const second = vertexOfType("notion", "notion-2");
      const { store } = renderContextMenu({
        vertices: [first, second],
        affectedVertexIds: [first.id],
        selectedVertexIds: [first.id, second.id],
      });

      expect(screen.getByText("2 items selected")).toBeVisible();
      expect(
        screen.getByRole("button", { name: "Expand selection" }),
      ).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Show in tree" }),
      ).not.toBeInTheDocument();

      await user.click(
        screen.getByRole("button", { name: "Remove selection from view" }),
      );

      expect(store.get(nodesAtom).size).toBe(0);
    });

    test("does not offer to expand a selection of edges only", () => {
      const group = vertexOfType("notionGroup");
      const first = vertexOfType("notion", "notion-1");
      const second = vertexOfType("notion", "notion-2");
      const firstEdge = edgeBetween(group, first);
      const secondEdge = edgeBetween(group, second);
      renderContextMenu({
        vertices: [group, first, second],
        edges: [firstEdge, secondEdge],
        affectedEdgeIds: [firstEdge.id],
        selectedEdgeIds: [firstEdge.id, secondEdge.id],
      });

      expect(screen.getByText("2 items selected")).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Expand selection" }),
      ).not.toBeInTheDocument();
    });

    test("counts both vertices and edges of a mixed selection", () => {
      const group = vertexOfType("notionGroup");
      const notion = vertexOfType("notion");
      const edge = edgeBetween(group, notion);
      renderContextMenu({
        vertices: [group, notion],
        edges: [edge],
        affectedVertexIds: [group.id],
        selectedVertexIds: [group.id, notion.id],
        selectedEdgeIds: [edge.id],
      });

      expect(screen.getByText("3 items selected")).toBeVisible();
    });
  });

  describe("on the empty canvas", () => {
    test("offers the canvas actions", () => {
      renderContextMenu({});

      for (const name of [
        "Fit to frame",
        "Center",
        "Download screenshot",
        "Zoom in",
        "Zoom out",
        "Clear canvas",
      ]) {
        expect(screen.getByRole("button", { name })).toBeVisible();
      }
    });
  });
});
