import type { Explorer } from "@/connector";

import { createResultVertex, type ResultVertex } from "@/connector/entities";
import {
  createVertex,
  createVertexId,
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
  notionTreePathQuery,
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
  function answerByEdgeLabel(
    explorer: FakeExplorer,
    resultsByEdgeLabel: Record<string, ResultVertex[]>,
  ) {
    return vi
      .spyOn(explorer as Explorer, "rawQuery")
      .mockImplementation(({ query }) => {
        const edgeLabel = Object.keys(resultsByEdgeLabel).find(label =>
          query.includes(`.out("${label}")`),
        );
        return Promise.resolve({
          results: edgeLabel ? resultsByEdgeLabel[edgeLabel] : [],
          rawResponse: null,
        });
      });
  }

  it("returns the children sorted with groups first, then by caption", async () => {
    const explorer = gremlinExplorer();
    const rawQuerySpy = answerByEdgeLabel(explorer, {
      contains: [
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
    });

    const result = await createQueryClient().fetchQuery(
      notionGroupChildrenTreeQuery(createVertexId("group-1")),
    );

    expect(result.children.map(vertex => vertex.id)).toEqual([
      "subgroup",
      "notion-2",
      "notion-10",
    ]);
    expect(result.references).toEqual([]);
    expect(rawQuerySpy.mock.calls[0][0].query).toContain('g.V("group-1")');
  });

  it("returns the referenced vertices separately from the children", async () => {
    const explorer = gremlinExplorer();
    const rawQuerySpy = answerByEdgeLabel(explorer, {
      contains: [
        createResultVertex({
          id: "notion-1",
          types: ["notion"],
          attributes: { caption: "Contained" },
        }),
      ],
      refersTo: [
        createResultVertex({
          id: "verse-1",
          types: ["verse"],
          attributes: { caption: "Verse B" },
        }),
        createResultVertex({
          id: "other-group",
          types: ["notionGroup"],
          attributes: { caption: "Verse A" },
        }),
      ],
    });

    const result = await createQueryClient().fetchQuery(
      notionGroupChildrenTreeQuery(createVertexId("group-1")),
    );

    expect(result.children.map(vertex => vertex.id)).toEqual(["notion-1"]);
    expect(result.references.map(vertex => vertex.id)).toEqual([
      "other-group",
      "verse-1",
    ]);
    const queries = rawQuerySpy.mock.calls.map(([request]) => request.query);
    expect(queries.some(query => query.includes('.out("refersTo")'))).toBe(
      true,
    );
  });
});

describe("compareNotionTreeVertices", () => {
  it("falls back to the id when there is no caption", () => {
    const a = createVertex({ id: "a", types: ["notion"] });
    const b = createVertex({ id: "b", types: ["notion"] });

    expect([b, a].toSorted(compareNotionTreeVertices)).toEqual([a, b]);
  });
});

describe("notionTreePathQuery", () => {
  it("returns the ids from the root group down to the vertex", async () => {
    const explorer = gremlinExplorer();
    const rawQuerySpy = vi
      .spyOn(explorer as Explorer, "rawQuery")
      .mockResolvedValue({
        results: [
          createResultVertex({ id: "notion-1", types: ["notion"] }),
          createResultVertex({ id: "subgroup", types: ["notionGroup"] }),
          createResultVertex({ id: "root", types: ["notionGroup"] }),
        ],
        rawResponse: null,
      });

    const result = await createQueryClient().fetchQuery(
      notionTreePathQuery(createVertexId("notion-1")),
    );

    expect(result).toEqual(["root", "subgroup", "notion-1"]);
    expect(rawQuerySpy.mock.calls[0][0].query).toContain('g.V("notion-1")');
  });

  it("returns an empty path when no root group contains the vertex", async () => {
    const explorer = gremlinExplorer();
    vi.spyOn(explorer as Explorer, "rawQuery").mockResolvedValue({
      results: [],
      rawResponse: null,
    });

    const result = await createQueryClient().fetchQuery(
      notionTreePathQuery(createVertexId("orphan")),
    );

    expect(result).toEqual([]);
  });

  it("does not add anything to the graph canvas", async () => {
    const explorer = gremlinExplorer();
    getAppStore().set(nodesAtom, toNodeMap([]));
    vi.spyOn(explorer as Explorer, "rawQuery").mockResolvedValue({
      results: [createResultVertex({ id: "root", types: ["notionGroup"] })],
      rawResponse: null,
    });

    await createQueryClient().fetchQuery(
      notionTreePathQuery(createVertexId("root")),
    );

    expect(getAppStore().get(nodesAtom).size).toBe(0);
  });

  it("fails on non-Gremlin connections", async () => {
    const explorer = new FakeExplorer();
    explorer.connection = { ...explorer.connection, queryEngine: "sparql" };
    getAppStore().set(explorerForTestingAtom, explorer);

    await expect(
      createQueryClient().fetchQuery(
        notionTreePathQuery(createVertexId("notion-1")),
      ),
    ).rejects.toThrow(/only supported on Gremlin/);
  });
});
