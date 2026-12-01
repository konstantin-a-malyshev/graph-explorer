import { describe, expect, test } from "vitest";

import { createVertex } from "@/core";

import { isNotionGroup, isNotionOrNotionGroup } from "./notionTreeVertex";

function vertexOfTypes(types: string[]) {
  return createVertex({ id: "vertex-1", types, attributes: {} });
}

describe("isNotionGroup", () => {
  test("is true for a notion group", () => {
    expect(isNotionGroup(vertexOfTypes(["notionGroup"]))).toBe(true);
  });

  test("is false for a notion", () => {
    expect(isNotionGroup(vertexOfTypes(["notion"]))).toBe(false);
  });
});

describe("isNotionOrNotionGroup", () => {
  test("is true for a notion", () => {
    expect(isNotionOrNotionGroup(vertexOfTypes(["notion"]))).toBe(true);
  });

  test("is true for a notion group", () => {
    expect(isNotionOrNotionGroup(vertexOfTypes(["notionGroup"]))).toBe(true);
  });

  test("is false for other vertices", () => {
    expect(isNotionOrNotionGroup(vertexOfTypes(["verse"]))).toBe(false);
  });
});
