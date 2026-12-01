import type { ReactNode } from "react";

// @vitest-environment happy-dom
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "jotai";
import { describe, expect, onTestFinished, test, vi } from "vitest";

import type { Explorer } from "@/connector";

import { TooltipProvider } from "@/components";
import { createResultEdge, createResultVertex } from "@/connector/entities";
import {
  type AppStore,
  createEdge,
  createVertex,
  edgesAtom,
  getAppStore,
  nodesAtom,
  nodesSelectedIdsAtom,
  toEdgeMap,
  toNodeMap,
  userLayoutAtom,
  type Vertex,
  type VertexId,
} from "@/core";
import { createQueryClient } from "@/core/queryClient";
import {
  DbState,
  FakeDataTransfer,
  FakeExplorer,
  fireDragEvent,
} from "@/utils/testing";

import { treeSelectedVertexIdAtom } from "./notionTreeState";
import {
  getTreeVertexDragData,
  TREE_VERTEX_DRAG_TYPE,
} from "./treeVertexDragData";
import TreeView from "./TreeView";
import { useRevealVertexInTree } from "./useRevealVertexInTree";

function group(id: string, caption = id) {
  return createVertex({ id, types: ["notionGroup"], attributes: { caption } });
}

function rootGroup(id: string) {
  return group(id, `${id} (root)`);
}

function notion(id: string) {
  return createVertex({ id, types: ["notion"], attributes: { caption: id } });
}

function toResultVertex(vertex: Vertex) {
  return createResultVertex({
    id: vertex.id,
    types: vertex.types,
    attributes: vertex.attributes,
  });
}

/**
 * A notion database behind the explorer's raw Gremlin queries: it answers the
 * Tree View's root, children and references queries and applies moves into
 * groups.
 */
class FakeNotionDatabase {
  readonly explorer = new FakeExplorer();
  private readonly parentIdByChildId = new Map<string, string>();
  private readonly referencedIdsByGroupId = new Map<string, string[]>();

  constructor(
    vertices: Vertex[],
    containment: Array<[Vertex, Vertex]> = [],
    references: Array<[Vertex, Vertex]> = [],
  ) {
    for (const vertex of vertices) {
      this.explorer.addVertex(vertex);
    }
    for (const [parent, child] of containment) {
      this.parentIdByChildId.set(String(child.id), String(parent.id));
    }
    for (const [group, referenced] of references) {
      const groupId = String(group.id);
      this.referencedIdsByGroupId.set(groupId, [
        ...(this.referencedIdsByGroupId.get(groupId) ?? []),
        String(referenced.id),
      ]);
    }
    this.explorer.connection = {
      ...this.explorer.connection,
      queryEngine: "gremlin",
    };
  }

  readonly rawQuery = vi
    .fn<Explorer["rawQuery"]>()
    .mockImplementation(({ query }) => this.answer(query));

  install() {
    vi.spyOn(this.explorer as Explorer, "rawQuery").mockImplementation(
      this.rawQuery,
    );
    return this;
  }

  queriesContaining(text: string) {
    return this.rawQuery.mock.calls.filter(([request]) =>
      request.query.includes(text),
    );
  }

  private answer(query: string) {
    const pathToRootMatch = /g\.V\("([^"]+)"\)\s*\.until\(/.exec(query);
    if (pathToRootMatch) {
      const [, vertexId] = pathToRootMatch;
      return Promise.resolve({
        results: this.pathToRoot(vertexId).map(toResultVertex),
        rawResponse: null,
      });
    }

    if (query.includes("(root)")) {
      const roots = this.explorer.vertices.filter(vertex =>
        String(vertex.attributes.caption ?? "").includes("(root)"),
      );
      return Promise.resolve({
        results: roots.map(toResultVertex),
        rawResponse: null,
      });
    }

    const moveMatch =
      /g\.V\("([^"]+)"\)\.as\("moved"\)[\s\S]*\.V\("([^"]+)"\)/.exec(query);
    if (moveMatch) {
      const [, movedId, toGroupId] = moveMatch;
      this.parentIdByChildId.set(movedId, toGroupId);
      return Promise.resolve({
        results: [
          createResultEdge({
            id: `${toGroupId}-contains-${movedId}`,
            type: "contains",
            sourceId: toGroupId,
            targetId: movedId,
          }),
        ],
        rawResponse: null,
      });
    }

    const childrenMatch = /g\.V\("([^"]+)"\)\s*\.out\("contains"\)/.exec(query);
    if (childrenMatch) {
      const [, groupId] = childrenMatch;
      const children = this.explorer.vertices.filter(
        vertex => this.parentIdByChildId.get(String(vertex.id)) === groupId,
      );
      return Promise.resolve({
        results: children.map(toResultVertex),
        rawResponse: null,
      });
    }

    const referencesMatch = /g\.V\("([^"]+)"\)\s*\.out\("refersTo"\)/.exec(
      query,
    );
    if (referencesMatch) {
      const [, groupId] = referencesMatch;
      const referencedIds = this.referencedIdsByGroupId.get(groupId) ?? [];
      const referenced = this.explorer.vertices.filter(vertex =>
        referencedIds.includes(String(vertex.id)),
      );
      return Promise.resolve({
        results: referenced.map(toResultVertex),
        rawResponse: null,
      });
    }

    return Promise.reject(new Error(`Unexpected query: ${query}`));
  }

  /** The vertices from the given one up to its root group, or none. */
  private pathToRoot(vertexId: string): Vertex[] {
    const path: Vertex[] = [];
    let currentId: string | undefined = vertexId;
    while (currentId != null) {
      const current = this.explorer.vertices.find(
        vertex => String(vertex.id) === currentId,
      );
      if (current == null) {
        return [];
      }
      path.push(current);
      if (String(current.attributes.caption ?? "").includes("(root)")) {
        return path;
      }
      currentId = this.parentIdByChildId.get(currentId);
    }
    return [];
  }
}

function renderTreeView(
  database: FakeNotionDatabase,
  setup?: (store: AppStore) => void,
  besideTree?: ReactNode,
) {
  const store = getAppStore();
  const dbState = new DbState(database.explorer);
  dbState.activeConfig.connection!.queryEngine = "gremlin";
  dbState.applyTo(store);
  // The canvas starts empty: the tree never depends on it.
  store.set(nodesAtom, toNodeMap([]));
  store.set(edgesAtom, toEdgeMap([]));
  setup?.(store);

  const queryClient = createQueryClient();
  const defaultOptions = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    ...defaultOptions,
    queries: { ...defaultOptions.queries, retry: false },
  });

  const result = render(
    <QueryClientProvider client={queryClient}>
      <Provider store={store}>
        <TooltipProvider>
          <TreeView />
          {besideTree}
        </TooltipProvider>
      </Provider>
    </QueryClientProvider>,
  );

  return { store, ...result };
}

/** Stands in for another part of the app asking the tree to reveal a vertex. */
function RevealInTreeButton({ vertexId }: { vertexId: VertexId }) {
  const revealVertexInTree = useRevealVertexInTree();
  return (
    <button type="button" onClick={() => void revealVertexInTree(vertexId)}>
      Reveal in tree
    </button>
  );
}

function treeItemOf(label: string) {
  return screen.getByText(label).closest('[role="treeitem"]') as HTMLElement;
}

function mockScrollIntoView() {
  const scrollIntoView = vi
    .spyOn(Element.prototype, "scrollIntoView")
    .mockImplementation(() => {});
  onTestFinished(() => scrollIntoView.mockRestore());
  return scrollIntoView;
}

function expandButtonOf(label: string) {
  const row = screen.getByText(label).closest("div") as HTMLElement;
  return row.querySelector('button[aria-label="Expand"]') as HTMLElement;
}

describe("TreeView", () => {
  test("loads root notion groups without anything on the graph", async () => {
    const database = new FakeNotionDatabase([
      rootGroup("root-1"),
      group("other-group"),
      notion("notion-1"),
    ]).install();

    const { store } = renderTreeView(database);

    expect(await screen.findByText("root-1")).toBeVisible();
    expect(screen.queryByText("other-group")).not.toBeInTheDocument();
    expect(screen.queryByText("notion-1")).not.toBeInTheDocument();
    expect(store.get(nodesAtom).size).toBe(0);
  });

  test("shows an empty state when there are no root groups", async () => {
    const database = new FakeNotionDatabase([group("group-1")]).install();

    renderTreeView(database);

    expect(
      await screen.findByText(/No root notion groups found/i),
    ).toBeVisible();
  });

  test("explains that only Gremlin connections are supported", () => {
    const database = new FakeNotionDatabase([rootGroup("root-1")]).install();
    const store = getAppStore();
    const dbState = new DbState(database.explorer);
    dbState.activeConfig.connection!.queryEngine = "sparql";
    dbState.applyTo(store);

    render(
      <QueryClientProvider client={createQueryClient()}>
        <Provider store={store}>
          <TooltipProvider>
            <TreeView />
          </TooltipProvider>
        </Provider>
      </QueryClientProvider>,
    );

    expect(screen.getByText(/only available for Gremlin/i)).toBeVisible();
    expect(database.rawQuery).not.toHaveBeenCalled();
  });

  test("loads children on expand and hides them on collapse, without touching the graph", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const child = notion("notion-1");
    const database = new FakeNotionDatabase(
      [root, child],
      [[root, child]],
    ).install();

    const { store } = renderTreeView(database);

    await user.click(await screen.findByRole("button", { name: "Expand" }));
    expect(await screen.findByText("notion-1")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Collapse" }));
    expect(screen.queryByText("notion-1")).not.toBeInTheDocument();

    expect(store.get(nodesAtom).size).toBe(0);
    expect(store.get(edgesAtom).size).toBe(0);
  });

  test("expands nested groups level by level", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const subgroup = group("subgroup-1");
    const leaf = notion("notion-1");
    const database = new FakeNotionDatabase(
      [root, subgroup, leaf],
      [
        [root, subgroup],
        [subgroup, leaf],
      ],
    ).install();

    renderTreeView(database);

    await user.click(await screen.findByRole("button", { name: "Expand" }));
    await screen.findByText("subgroup-1");
    expect(screen.queryByText("notion-1")).not.toBeInTheDocument();

    await user.click(expandButtonOf("subgroup-1"));

    expect(await screen.findByText("notion-1")).toBeVisible();
  });

  test("toggles a group on double click", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const child = notion("notion-1");
    const database = new FakeNotionDatabase(
      [root, child],
      [[root, child]],
    ).install();

    renderTreeView(database);

    await user.dblClick(await screen.findByText("root-1"));
    expect(await screen.findByText("notion-1")).toBeVisible();

    await user.dblClick(screen.getByText("root-1"));
    expect(screen.queryByText("notion-1")).not.toBeInTheDocument();
  });

  test("shows that an expanded group is empty", async () => {
    const user = userEvent.setup();
    const database = new FakeNotionDatabase([rootGroup("root-1")]).install();

    renderTreeView(database);

    await user.click(await screen.findByRole("button", { name: "Expand" }));

    expect(await screen.findByText("Empty")).toBeVisible();
  });

  test("keeps the tree unchanged when the graph changes", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const child = notion("notion-1");
    const database = new FakeNotionDatabase(
      [root, child],
      [[root, child]],
    ).install();

    const { store } = renderTreeView(database, s => {
      s.set(nodesAtom, toNodeMap([root, child]));
    });

    await user.click(await screen.findByRole("button", { name: "Expand" }));
    await screen.findByText("notion-1");

    store.set(nodesAtom, toNodeMap([]));

    await waitFor(() => expect(store.get(nodesAtom).size).toBe(0));
    expect(screen.getByText("root-1")).toBeVisible();
    expect(screen.getByText("notion-1")).toBeVisible();
  });

  test("selects the vertex on the graph when its row is clicked and it is on the graph", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const database = new FakeNotionDatabase([root]).install();

    const { store } = renderTreeView(database, s => {
      s.set(nodesAtom, toNodeMap([root]));
    });

    await user.click(await screen.findByText("root-1"));

    expect(store.get(nodesSelectedIdsAtom)).toEqual(new Set([root.id]));
  });

  test("does not select or add a vertex that is not on the graph", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const database = new FakeNotionDatabase([root]).install();

    const { store } = renderTreeView(database);

    await user.click(await screen.findByText("root-1"));

    expect(store.get(nodesSelectedIdsAtom).size).toBe(0);
    expect(store.get(nodesAtom).size).toBe(0);
  });

  test("selects a vertex that is not on the graph in the tree only", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const database = new FakeNotionDatabase([root]).install();

    const { store } = renderTreeView(database);

    await user.click(await screen.findByText("root-1"));

    expect(store.get(treeSelectedVertexIdAtom)).toBe(root.id);
    expect(treeItemOf("root-1")).toHaveAttribute("aria-selected", "true");
    expect(store.get(nodesSelectedIdsAtom).size).toBe(0);
  });

  test("selects a vertex in the tree and on the graph when it is on the graph", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const database = new FakeNotionDatabase([root]).install();

    const { store } = renderTreeView(database, s => {
      s.set(nodesAtom, toNodeMap([root]));
    });

    await user.click(await screen.findByText("root-1"));

    expect(store.get(treeSelectedVertexIdAtom)).toBe(root.id);
    expect(store.get(nodesSelectedIdsAtom)).toEqual(new Set([root.id]));
  });

  test("replaces the previous graph selection when a row is selected", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const onGraph = notion("on-graph");
    const database = new FakeNotionDatabase([root, onGraph]).install();

    const { store } = renderTreeView(database, s => {
      s.set(nodesAtom, toNodeMap([onGraph]));
      s.set(nodesSelectedIdsAtom, new Set([onGraph.id]));
    });

    await user.click(await screen.findByText("root-1"));

    expect(store.get(nodesSelectedIdsAtom).size).toBe(0);
    expect(store.get(treeSelectedVertexIdAtom)).toBe(root.id);
  });

  test("opens the details panel when a row is selected", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const database = new FakeNotionDatabase([root]).install();

    const { store } = renderTreeView(database, s => {
      s.set(userLayoutAtom, prev => ({
        ...prev,
        activeSidebarItem: null,
        detailsAutoOpenOnSelection: true,
      }));
    });

    await user.click(await screen.findByText("root-1"));

    expect(store.get(userLayoutAtom).activeSidebarItem).toBe("details");
  });

  test("highlights the row of a vertex selected on the graph", async () => {
    const root = rootGroup("root-1");
    const database = new FakeNotionDatabase([root]).install();

    renderTreeView(database, s => {
      s.set(nodesAtom, toNodeMap([root]));
      s.set(nodesSelectedIdsAtom, new Set([root.id]));
    });

    await screen.findByText("root-1");

    expect(treeItemOf("root-1")).toHaveAttribute("aria-selected", "true");
  });

  test("reveals a nested notion by expanding its groups, selecting it and scrolling to it", async () => {
    const user = userEvent.setup();
    const scrollIntoView = mockScrollIntoView();
    const root = rootGroup("root-1");
    const subgroup = group("subgroup-1");
    const leaf = notion("notion-1");
    const database = new FakeNotionDatabase(
      [root, subgroup, leaf],
      [
        [root, subgroup],
        [subgroup, leaf],
      ],
    ).install();

    renderTreeView(
      database,
      undefined,
      <RevealInTreeButton vertexId={leaf.id} />,
    );
    await screen.findByText("root-1");

    await user.click(screen.getByRole("button", { name: "Reveal in tree" }));

    expect(await screen.findByText("notion-1")).toBeVisible();
    expect(treeItemOf("notion-1")).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView.mock.contexts[0]).toBe(
      treeItemOf("notion-1").firstElementChild,
    );
  });

  test("keeps the reveal request until the row has loaded", async () => {
    const user = userEvent.setup();
    const scrollIntoView = mockScrollIntoView();
    const root = rootGroup("root-1");
    const leaf = notion("notion-1");
    const database = new FakeNotionDatabase(
      [root, leaf],
      [[root, leaf]],
    ).install();

    renderTreeView(
      database,
      undefined,
      <RevealInTreeButton vertexId={leaf.id} />,
    );

    // Asked before the tree has even loaded its roots.
    await user.click(screen.getByRole("button", { name: "Reveal in tree" }));

    expect(await screen.findByText("notion-1")).toBeVisible();
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
  });

  test("puts the vertex id on the drag data so it can be dropped on the graph", async () => {
    const database = new FakeNotionDatabase([rootGroup("root-1")]).install();

    renderTreeView(database);

    const row = (await screen.findByText("root-1")).closest(
      '[draggable="true"]',
    ) as HTMLElement;
    const dataTransfer = new FakeDataTransfer();
    fireDragEvent(row, "dragStart", dataTransfer);

    expect(dataTransfer.types).toContain(TREE_VERTEX_DRAG_TYPE);
    expect(getTreeVertexDragData(dataTransfer as unknown as DataTransfer)).toBe(
      "root-1",
    );
    expect(dataTransfer.effectAllowed).toBe("copyMove");
  });

  test("moves a notion to another group when dropped onto it and reloads the tree", async () => {
    const user = userEvent.setup();
    const root1 = rootGroup("root-1");
    const root2 = rootGroup("root-2");
    const movedNotion = notion("notion-1");
    const database = new FakeNotionDatabase(
      [root1, root2, movedNotion],
      [[root1, movedNotion]],
    ).install();

    renderTreeView(database);

    await user.click(expandButtonOf(await findText("root-1")));
    await screen.findByText("notion-1");
    await user.click(expandButtonOf("root-2"));
    await screen.findByText("Empty");

    dragRowOntoGroup("notion-1", "root-2");

    // The reloaded tree shows the notion under root-2 only.
    await waitFor(() => {
      const root2Item = screen.getByText("root-2").closest("li")!;
      expect(root2Item.textContent).toContain("notion-1");
      const root1Item = screen.getByText("root-1").closest("li")!;
      expect(root1Item.textContent).not.toContain("notion-1");
    });
    expect(database.queriesContaining('.as("moved")')).toHaveLength(1);
  });

  test("adds the new contains edge to the graph only when both ends are on it", async () => {
    const root1 = rootGroup("root-1");
    const root2 = rootGroup("root-2");
    const movedNotion = notion("notion-1");
    const oldEdge = createEdge({
      id: "root-1-contains-notion-1",
      type: "contains",
      sourceId: root1.id,
      targetId: movedNotion.id,
    });
    const database = new FakeNotionDatabase(
      [root1, root2, movedNotion],
      [[root1, movedNotion]],
    ).install();

    const { store } = renderTreeView(database, s => {
      // root-2 is not on the graph.
      s.set(nodesAtom, toNodeMap([root1, movedNotion]));
      s.set(edgesAtom, toEdgeMap([oldEdge]));
    });

    const user = userEvent.setup();
    await user.click(expandButtonOf(await findText("root-1")));
    await screen.findByText("notion-1");

    dragRowOntoGroup("notion-1", "root-2");

    await waitFor(() => {
      expect(store.get(edgesAtom).has(oldEdge.id)).toBe(false);
    });
    expect(store.get(edgesAtom).size).toBe(0);
  });

  test("does nothing when a notion is dropped onto its current group", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const child = notion("notion-1");
    const database = new FakeNotionDatabase(
      [root, child],
      [[root, child]],
    ).install();

    renderTreeView(database);

    await user.click(await screen.findByRole("button", { name: "Expand" }));
    await screen.findByText("notion-1");

    dragRowOntoGroup("notion-1", "root-1");

    expect(database.queriesContaining('.as("moved")')).toHaveLength(0);
  });

  test("shows referenced vertices after the children, marked as references", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const child = notion("notion-1");
    const referencedNotion = notion("referenced-notion");
    const database = new FakeNotionDatabase(
      [root, child, referencedNotion],
      [[root, child]],
      [[root, referencedNotion]],
    ).install();

    const { store } = renderTreeView(database);

    await user.click(await screen.findByRole("button", { name: "Expand" }));

    const referenceRow = (await screen.findByText("referenced-notion")).closest(
      "li",
    )!;
    const childRow = screen.getByText("notion-1").closest("li")!;
    expect(
      within(referenceRow).getByRole("img", { name: "Reference" }),
    ).toBeInTheDocument();
    expect(
      within(childRow).queryByRole("img", { name: "Reference" }),
    ).not.toBeInTheDocument();
    expect(
      childRow.compareDocumentPosition(referenceRow) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(store.get(nodesAtom).size).toBe(0);
  });

  test("does not expand a referenced group or accept drops onto it", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const child = notion("notion-1");
    const referencedGroup = group("referenced-group");
    const database = new FakeNotionDatabase(
      [root, child, referencedGroup],
      [[root, child]],
      [[root, referencedGroup]],
    ).install();

    renderTreeView(database);

    await user.click(await screen.findByRole("button", { name: "Expand" }));
    await screen.findByText("referenced-group");

    expect(expandButtonOf("referenced-group")).toBeNull();

    dragRowOntoGroup("notion-1", "referenced-group");

    expect(database.queriesContaining('.as("moved")')).toHaveLength(0);
  });

  test("lets a reference be dragged onto the graph but not moved between groups", async () => {
    const user = userEvent.setup();
    const root1 = rootGroup("root-1");
    const root2 = rootGroup("root-2");
    const referencedNotion = notion("referenced-notion");
    const database = new FakeNotionDatabase(
      [root1, root2, referencedNotion],
      [],
      [[root1, referencedNotion]],
    ).install();

    renderTreeView(database);

    await user.click(expandButtonOf(await findText("root-1")));
    const referenceRow = (await screen.findByText("referenced-notion")).closest(
      '[draggable="true"]',
    ) as HTMLElement;
    const dataTransfer = new FakeDataTransfer();
    fireDragEvent(referenceRow, "dragStart", dataTransfer);

    expect(getTreeVertexDragData(dataTransfer as unknown as DataTransfer)).toBe(
      "referenced-notion",
    );
    expect(dataTransfer.effectAllowed).toBe("copy");

    dragRowOntoGroup("referenced-notion", "root-2");

    expect(database.queriesContaining('.as("moved")')).toHaveLength(0);
  });

  test("does not move a group into one of its own subgroups", async () => {
    const user = userEvent.setup();
    const root = rootGroup("root-1");
    const subgroup = group("subgroup-1");
    const database = new FakeNotionDatabase(
      [root, subgroup],
      [[root, subgroup]],
    ).install();

    renderTreeView(database);

    await user.click(await screen.findByRole("button", { name: "Expand" }));
    await screen.findByText("subgroup-1");

    dragRowOntoGroup("root-1", "subgroup-1");

    expect(database.queriesContaining('.as("moved")')).toHaveLength(0);
  });
});

async function findText(text: string) {
  await screen.findByText(text);
  return text;
}

function dragRowOntoGroup(draggedLabel: string, groupLabel: string) {
  const draggedRow = screen
    .getByText(draggedLabel)
    .closest('[draggable="true"]') as HTMLElement;
  const groupRow = screen.getByText(groupLabel).closest("div") as HTMLElement;
  const dataTransfer = new FakeDataTransfer();

  fireDragEvent(draggedRow, "dragStart", dataTransfer);
  fireDragEvent(groupRow, "dragOver", dataTransfer);
  fireDragEvent(groupRow, "drop", dataTransfer);
}
