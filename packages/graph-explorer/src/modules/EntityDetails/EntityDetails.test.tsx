// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { Explorer } from "@/connector";

import { TooltipProvider } from "@/components";
import {
  createVertex,
  createVertexId,
  getAppStore,
  nodesSelectedIdsAtom,
  type Vertex,
} from "@/core";
import { createQueryClient } from "@/core/queryClient";
import { treeSelectedVertexIdAtom } from "@/modules/TreeView/notionTreeState";
import { DbState, FakeExplorer, TestProvider } from "@/utils/testing";

import EntityDetails from "./EntityDetails";

function notion(id: string, caption: string) {
  return createVertex({ id, types: ["notion"], attributes: { caption } });
}

/**
 * Renders the details panel on a Gremlin connection whose database holds the
 * given vertices. Nothing is on the graph unless `verticesOnGraph` says so.
 */
function renderEntityDetails({
  verticesInDatabase,
  verticesOnGraph = [],
  beforeRender,
}: {
  verticesInDatabase: Vertex[];
  verticesOnGraph?: Vertex[];
  beforeRender?: (explorer: FakeExplorer) => void;
}) {
  const explorer = new FakeExplorer();
  beforeRender?.(explorer);
  explorer.connection = { ...explorer.connection, queryEngine: "gremlin" };
  for (const vertex of verticesInDatabase) {
    explorer.addVertex(vertex);
  }
  const dbState = new DbState(explorer);
  dbState.activeConfig.connection!.queryEngine = "gremlin";
  for (const vertex of verticesOnGraph) {
    dbState.addVertexToGraph(vertex);
  }
  const store = getAppStore();
  dbState.applyTo(store);

  render(
    <TestProvider client={createQueryClient()} store={store}>
      <TooltipProvider>
        <EntityDetails />
      </TooltipProvider>
    </TestProvider>,
  );

  return { store, explorer };
}

describe("EntityDetails", () => {
  test("shows the empty selection when nothing is selected", () => {
    renderEntityDetails({ verticesInDatabase: [] });

    expect(screen.getByText("Empty Selection")).toBeVisible();
  });

  test("shows the properties of a vertex selected in the tree that is not on the graph", async () => {
    const selectedInTree = notion("notion-1", "Grace");
    const store = getAppStore();
    store.set(treeSelectedVertexIdAtom, selectedInTree.id);

    renderEntityDetails({ verticesInDatabase: [selectedInTree] });

    expect((await screen.findAllByText("Grace")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Empty Selection")).not.toBeInTheDocument();
  });

  test("lets the user edit the properties of a vertex selected in the tree", async () => {
    const selectedInTree = notion("notion-1", "Grace");
    getAppStore().set(treeSelectedVertexIdAtom, selectedInTree.id);

    renderEntityDetails({ verticesInDatabase: [selectedInTree] });

    expect(
      await screen.findByRole("button", { name: "Edit properties" }),
    ).toBeVisible();
  });

  test("says when the vertex selected in the tree no longer exists", async () => {
    getAppStore().set(treeSelectedVertexIdAtom, createVertexId("deleted"));

    renderEntityDetails({ verticesInDatabase: [] });

    expect(await screen.findByText("Not Found")).toBeVisible();
  });

  test("shows an error when the vertex selected in the tree fails to load", async () => {
    const selectedInTree = notion("notion-1", "Grace");
    getAppStore().set(treeSelectedVertexIdAtom, selectedInTree.id);

    renderEntityDetails({
      verticesInDatabase: [selectedInTree],
      beforeRender: explorer =>
        vi
          .spyOn(explorer as Explorer, "vertexDetails")
          .mockRejectedValue(new Error("Connection lost")),
    });

    expect(await screen.findByRole("button", { name: "Retry" })).toBeVisible();
  });

  test("shows the vertex selected on the graph rather than the one in the tree", async () => {
    const selectedInTree = notion("notion-1", "Grace");
    const selectedOnGraph = notion("notion-2", "Faith");
    const store = getAppStore();
    store.set(treeSelectedVertexIdAtom, selectedInTree.id);
    store.set(nodesSelectedIdsAtom, new Set([selectedOnGraph.id]));

    renderEntityDetails({
      verticesInDatabase: [selectedInTree, selectedOnGraph],
      verticesOnGraph: [selectedOnGraph],
    });

    expect((await screen.findAllByText("Faith")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Grace")).not.toBeInTheDocument();
  });
});
