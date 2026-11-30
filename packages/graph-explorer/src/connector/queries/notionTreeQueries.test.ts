import type { Explorer } from "@/connector";

import { createResultVertex } from "@/connector/entities";
import {
  createVertex,
  explorerForTestingAtom,
  getAppStore,
  nodesAtom,
  toNodeMap,
} from "@/core";
import { createQueryClient } from "@/core/queryClient";
import { FakeExplorer } from "@/utils/testing";

import {
  compareNotionTreeVertices,
  notionGroupChildrenTreeQuery,
  rootNotionGroupsTreeQuery,
} from "./notionTreeQueries";

function gremlinExplorer() {
  const explorer = new FakeExplorer();
  explorer.connection = { ...explorer.connection, queryEngine: "gremlin" };
  getAppStore().set(explorerForTestingAtom, explorer);
  return explorer;
}

describe("rootNotionGroupsTreeQuery", () => {
  it("returns the root groups returned by the database", async () => {
    const explorer = gremlinExplorer();
    const rawQuerySpy = vi
      .spyOn(explorer as Explorer, "rawQuery")
      .mockResolvedValue({
        results: [
          createResultVertex({
            id: "group-1",
            types: ["notionGroup"],
            attributes: { caption: "Theology (root)" },
          }),
        ],
        rawResponse: null,
      });

    const result = await createQueryClient().fetchQuery(
      rootNotionGroupsTreeQuery(),
    );

    expect(result.map(vertex => vertex.id)).toEqual(["group-1"]);
    expect(result[0].attributes.caption).toBe("Theology (root)");
    expect(rawQuerySpy.mock.calls[0][0].query).toContain(
      'containing("(root)")',
    );
  });

  it("fetches details for vertices returned without properties", async () => {
    const explorer = gremlinExplorer();
    explorer.addVertex(
      createVertex({
        id: "group-1",
        types: ["notionGroup"],
        attributes: { caption: "Theology (root)" },
      }),
    );
    vi.spyOn(explorer as Explorer, "rawQuery").mockResolvedValue({
      results: [createResultVertex({ id: "group-1", types: ["notionGroup"] })],
      rawResponse: null,
    });

    const result = await createQueryClient().fetchQuery(
      rootNotionGroupsTreeQuery(),
    );

    expect(result[0].attributes.caption).toBe("Theology (root)");
  });

  it("does not add anything to the graph canvas", async () => {
    const explorer = gremlinExplorer();
    getAppStore().set(nodesAtom, toNodeMap([]));
    vi.spyOn(explorer as Explorer, "rawQuery").mockResolvedValue({
      results: [
        createResultVertex({
          id: "group-1",
          types: ["notionGroup"],
          attributes: { caption: "Theology (root)" },
        }),
      ],
      rawResponse: null,
    });

    await createQueryClient().fetchQuery(rootNotionGroupsTreeQuery());

    expect(getAppStore().get(nodesAtom).size).toBe(0);
  });

  it("fails on non-Gremlin connections", async () => {
    const explorer = new FakeExplorer();
    explorer.connection = { ...explorer.connection, queryEngine: "sparql" };
    getAppStore().set(explorerForTestingAtom, explorer);
    const queryClient = createQueryClient();
    const defaultOptions = queryClient.getDefaultOptions();
    queryClient.setDefaultOptions({
      ...defaultOptions,
      queries: { ...defaultOptions.queries, retry: false },
    });

    await expect(
      queryClient.fetchQuery(rootNotionGroupsTreeQuery()),
    ).rejects.toThrow(/only supported on Gremlin/);
  });
});

describe("notionGroupChildrenTreeQuery", () => {
  it("returns the children sorted with groups first, then by caption", async () => {
    const explorer = gremlinExplorer();
    const rawQuerySpy = vi
      .spyOn(explorer as Explorer, "rawQuery")
      .mockResolvedValue({
        results: [
          createResultVertex({
            id: "notion-10",
            types: ["notion"],
            attributes: { caption: "Notion 10" },
          }),
          createResultVertex({
            id: "notion-2",
            types: ["notion"],
            attributes: { caption: "Notion 2" },
          }),
          createResultVertex({
            id: "subgroup",
            types: ["notionGroup"],
            attributes: { caption: "Zeta" },
          }),
        ],
        rawResponse: null,
      });

    const result = await createQueryClient().fetchQuery(
      notionGroupChildrenTreeQuery(createVertex({ id: "group-1" }).id),
    );

    expect(result.map(vertex => vertex.id)).toEqual([
      "subgroup",
      "notion-2",
      "notion-10",
    ]);
    expect(rawQuerySpy.mock.calls[0][0].query).toContain('g.V("group-1")');
  });
});

describe("compareNotionTreeVertices", () => {
  it("falls back to the id when there is no caption", () => {
    const a = createVertex({ id: "a", types: ["notion"] });
    const b = createVertex({ id: "b", types: ["notion"] });

    expect([b, a].toSorted(compareNotionTreeVertices)).toEqual([a, b]);
  });
});
