import { describe, expect, test } from "vitest";

import { createVertexId } from "@/core";

import {
  notionGroupChildrenQuery,
  notionGroupReferencesQuery,
  notionTreePathToRootQuery,
  rootNotionGroupsQuery,
} from "./notionTree";

describe("rootNotionGroupsQuery", () => {
  test("finds notion groups whose caption contains the root marker", () => {
    const query = rootNotionGroupsQuery();

    expect(query).toContain("g.V()");
    expect(query).toContain('.has("caption", containing("(root)"))');
  });

  test("narrows by the indexed type property before matching the caption", () => {
    const query = rootNotionGroupsQuery();

    expect(query).not.toContain(".hasLabel(");
    expect(query).toMatch(
      /g\.V\(\)\s*\.has\("type", "notionGroup"\)\s*\.has\("caption"/,
    );
  });
});

describe("notionGroupChildrenQuery", () => {
  test("follows outgoing contains edges to notions and notion groups", () => {
    const query = notionGroupChildrenQuery(createVertexId("group-1"));

    expect(query).toContain('g.V("group-1")');
    expect(query).toContain('.out("contains")');
    expect(query).toContain('.hasLabel("notionGroup", "notion")');
    expect(query).toContain(".dedup()");
  });

  test("uses the L suffix for numeric ids", () => {
    const query = notionGroupChildrenQuery(createVertexId(42));

    expect(query).toContain("g.V(42L)");
  });
});

describe("notionGroupReferencesQuery", () => {
  test("follows outgoing refersTo edges to vertices of any label", () => {
    const query = notionGroupReferencesQuery(createVertexId("group-1"));

    expect(query).toContain('g.V("group-1")');
    expect(query).toContain('.out("refersTo")');
    expect(query).not.toContain(".hasLabel(");
    expect(query).toContain(".dedup()");
  });
});

describe("notionTreePathToRootQuery", () => {
  test("walks up incoming contains edges through notion groups", () => {
    const query = notionTreePathToRootQuery(createVertexId("notion-1"));

    expect(query).toContain('g.V("notion-1")');
    expect(query).toContain('__.in("contains")');
    expect(query).toContain('.hasLabel("notionGroup")');
    expect(query).toContain(".simplePath()");
  });

  test("stops at a root notion group, checking the start vertex first", () => {
    const query = notionTreePathToRootQuery(createVertexId("notion-1"));

    expect(query).toMatch(
      /\.until\(\s*__\.has\("type", "notionGroup"\)\s*\.has\("caption", containing\("\(root\)"\)\)\s*\)\s*\.repeat\(/,
    );
  });

  test("returns the vertices of a single path", () => {
    const query = notionTreePathToRootQuery(createVertexId("notion-1"));

    expect(query).toMatch(/\.limit\(1\)\s*\.path\(\)\s*\.unfold\(\)$/);
  });

  test("uses the L suffix for numeric ids", () => {
    const query = notionTreePathToRootQuery(createVertexId(42));

    expect(query).toContain("g.V(42L)");
  });
});
