// @vitest-environment happy-dom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { getAppStore, nodesAtom, type VertexId } from "@/core";
import { createQueryClient } from "@/core/queryClient";
import {
  createTestableEdge,
  createTestableVertex,
  DbState,
  FakeExplorer,
  TestProvider,
} from "@/utils/testing";

import { ContextMenuCloseProvider } from "./ContextMenuItems";
import { ExpandNeighborsByTypeMenu } from "./ExpandNeighborsByTypeMenu";

/** Creates a graph containing only a single vertex of type `verse`. */
function createGraphWithVerseOnly() {
  const explorer = new FakeExplorer();
  const dbState = new DbState(explorer);
  if (dbState.activeConfig.connection) {
    dbState.activeConfig.connection.queryEngine = "gremlin";
    // Keep the expansion deterministic by removing the random limit
    delete dbState.activeConfig.connection.nodeExpansionLimit;
  }

  const verse = createTestableVertex().with({ types: ["verse"] });
  dbState.addTestableVertexToGraph(verse);
  explorer.addTestableVertex(verse);

  return { dbState, explorer, verse };
}

/**
 * Creates a graph containing a single vertex of type `verse` that has two
 * `verseGroup` neighbors and one `notion` neighbor in the database, none of
 * which have been added to the graph yet.
 */
function createGraphWithUnfetchedNeighbors() {
  const { dbState, explorer, verse } = createGraphWithVerseOnly();

  for (const neighborType of ["verseGroup", "verseGroup", "notion"]) {
    const neighbor = createTestableVertex().with({ types: [neighborType] });
    explorer.addTestableEdge(
      createTestableEdge().withSource(verse).withTarget(neighbor),
    );
  }

  return { dbState, verse };
}

function renderMenu(dbState: DbState, vertexId: VertexId) {
  const store = getAppStore();
  dbState.applyTo(store);

  const queryClient = createQueryClient();
  const defaultOptions = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    ...defaultOptions,
    queries: { ...defaultOptions.queries, retry: false },
  });

  const result = render(<ExpandNeighborsByTypeMenu vertexId={vertexId} />, {
    wrapper: ({ children }) => (
      <TestProvider client={queryClient} store={store}>
        <ContextMenuCloseProvider onClose={() => {}}>
          {children}
        </ContextMenuCloseProvider>
      </TestProvider>
    ),
  });

  return { store, ...result };
}

/** Finds the submenu toggle, which is the only collapsible button rendered. */
function getSubmenuToggle() {
  return screen.getByRole("button", { expanded: false });
}

describe("ExpandNeighborsByTypeMenu", () => {
  test("renders nothing when the vertex has no neighbors to expand", async () => {
    const { dbState, verse } = createGraphWithVerseOnly();

    const { container } = renderMenu(dbState, verse.id);

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  test("keeps the neighbor types hidden until the submenu is opened", async () => {
    const { dbState, verse } = createGraphWithUnfetchedNeighbors();

    renderMenu(dbState, verse.id);
    await waitFor(getSubmenuToggle);

    expect(
      screen.queryByRole("button", { name: /verseGroup/ }),
    ).not.toBeInTheDocument();
  });

  test("lists each neighbor type with the count of unfetched neighbors", async () => {
    const { dbState, verse } = createGraphWithUnfetchedNeighbors();

    renderMenu(dbState, verse.id);
    await userEvent.click(await waitFor(getSubmenuToggle));

    expect(
      screen.getByRole("button", { name: /verseGroup/ }),
    ).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: /notion/ })).toHaveTextContent(
      "1",
    );
  });

  test("expands only the neighbors of the selected type", async () => {
    const { dbState, verse } = createGraphWithUnfetchedNeighbors();

    const { store } = renderMenu(dbState, verse.id);
    await userEvent.click(await waitFor(getSubmenuToggle));
    await userEvent.click(screen.getByRole("button", { name: /verseGroup/ }));

    await waitFor(() => {
      expect(store.get(nodesAtom).size).toBe(3);
    });

    const addedNeighborTypes = store
      .get(nodesAtom)
      .values()
      .filter(vertex => vertex.id !== verse.id)
      .map(vertex => vertex.type)
      .toArray();

    expect(addedNeighborTypes).toStrictEqual(["verseGroup", "verseGroup"]);
  });
});
