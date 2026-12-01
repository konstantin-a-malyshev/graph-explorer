// @vitest-environment happy-dom
import { act } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, test, vi } from "vitest";

import type { Explorer } from "@/connector";

import { createResultVertex } from "@/connector/entities";
import {
  createVertexId,
  getAppStore,
  nodesSelectedIdsAtom,
  userLayoutAtom,
} from "@/core";
import { DbState, FakeExplorer, renderHookWithState } from "@/utils/testing";

import {
  notionTreeExpandedIdsAtom,
  notionTreeRevealRequestAtom,
  treeSelectedVertexIdAtom,
} from "./notionTreeState";
import { useRevealVertexInTree } from "./useRevealVertexInTree";

/** Renders the hook on a Gremlin connection whose path query returns `idsFromVertexToRoot`. */
function renderRevealHook(idsFromVertexToRoot: string[]) {
  const explorer = new FakeExplorer();
  explorer.connection = { ...explorer.connection, queryEngine: "gremlin" };
  const dbState = new DbState(explorer);
  dbState.activeConfig.connection!.queryEngine = "gremlin";
  const rawQuery = vi
    .spyOn(explorer as Explorer, "rawQuery")
    .mockResolvedValue({
      results: idsFromVertexToRoot.map(id =>
        createResultVertex({ id, types: ["notionGroup"] }),
      ),
      rawResponse: null,
    });

  const { result } = renderHookWithState(
    () => useRevealVertexInTree(),
    dbState,
  );
  return { revealVertexInTree: result.current, rawQuery };
}

describe("useRevealVertexInTree", () => {
  test("expands the groups above the vertex and requests its row", async () => {
    const { revealVertexInTree } = renderRevealHook([
      "notion-1",
      "subgroup",
      "root",
    ]);
    const store = getAppStore();

    await act(() => revealVertexInTree(createVertexId("notion-1")));

    expect(store.get(notionTreeExpandedIdsAtom)).toEqual(
      new Set(["root", "subgroup"]),
    );
    expect(store.get(notionTreeRevealRequestAtom)).toEqual({
      vertexId: "notion-1",
      ancestorIds: ["root", "subgroup"],
    });
  });

  test("keeps the groups the user already expanded", async () => {
    const { revealVertexInTree } = renderRevealHook(["notion-1", "root"]);
    const store = getAppStore();
    store.set(notionTreeExpandedIdsAtom, new Set([createVertexId("other")]));

    await act(() => revealVertexInTree(createVertexId("notion-1")));

    expect(store.get(notionTreeExpandedIdsAtom)).toEqual(
      new Set(["other", "root"]),
    );
  });

  test("selects the vertex in the tree and on the graph", async () => {
    const { revealVertexInTree } = renderRevealHook(["notion-1", "root"]);
    const store = getAppStore();

    await act(() => revealVertexInTree(createVertexId("notion-1")));

    expect(store.get(treeSelectedVertexIdAtom)).toBe("notion-1");
    expect(store.get(nodesSelectedIdsAtom)).toEqual(new Set(["notion-1"]));
  });

  test("shows the Tree View when it is hidden", async () => {
    const { revealVertexInTree } = renderRevealHook(["notion-1", "root"]);
    const store = getAppStore();
    store.set(userLayoutAtom, prev => ({
      ...prev,
      activeToggles: new Set(["graph-viewer"]),
    }));

    await act(() => revealVertexInTree(createVertexId("notion-1")));

    expect(store.get(userLayoutAtom).activeToggles).toEqual(
      new Set(["graph-viewer", "tree-view"]),
    );
  });

  test("reveals a root group without expanding anything", async () => {
    const { revealVertexInTree } = renderRevealHook(["root"]);
    const store = getAppStore();

    await act(() => revealVertexInTree(createVertexId("root")));

    expect(store.get(notionTreeExpandedIdsAtom).size).toBe(0);
    expect(store.get(notionTreeRevealRequestAtom)).toEqual({
      vertexId: "root",
      ancestorIds: [],
    });
  });

  test("tells the user when no root group contains the vertex", async () => {
    const { revealVertexInTree } = renderRevealHook([]);
    const store = getAppStore();

    await act(() => revealVertexInTree(createVertexId("orphan")));

    expect(toast.info).toHaveBeenCalledWith(
      expect.stringMatching(/not found in the tree/i),
    );
    expect(store.get(notionTreeRevealRequestAtom)).toBeNull();
    expect(store.get(treeSelectedVertexIdAtom)).toBeNull();
  });

  test("shows an error when the lookup fails", async () => {
    const { revealVertexInTree, rawQuery } = renderRevealHook([]);
    rawQuery.mockRejectedValue(new Error("Connection lost"));
    const store = getAppStore();

    await act(() => revealVertexInTree(createVertexId("notion-1")));

    expect(toast.error).toHaveBeenCalled();
    expect(store.get(notionTreeRevealRequestAtom)).toBeNull();
  });
});
