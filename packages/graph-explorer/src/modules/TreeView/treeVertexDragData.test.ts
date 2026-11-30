import { createVertexId } from "@/core";
import { FakeDataTransfer } from "@/utils/testing";

import {
  getTreeVertexDragData,
  isTreeVertexDrag,
  setTreeVertexDragData,
  TREE_VERTEX_DRAG_TYPE,
} from "./treeVertexDragData";

function asDataTransfer(fake: FakeDataTransfer) {
  return fake as unknown as DataTransfer;
}

describe("treeVertexDragData", () => {
  test("round trips string ids and sets a readable text fallback", () => {
    const dataTransfer = asDataTransfer(new FakeDataTransfer());

    setTreeVertexDragData(dataTransfer, createVertexId("notion-1"), "Notion");

    expect(isTreeVertexDrag(dataTransfer)).toBe(true);
    expect(getTreeVertexDragData(dataTransfer)).toBe("notion-1");
    expect(dataTransfer.getData("text/plain")).toBe("Notion");
  });

  test("keeps numeric ids numeric", () => {
    const dataTransfer = asDataTransfer(new FakeDataTransfer());

    setTreeVertexDragData(dataTransfer, createVertexId(42), "Notion");

    expect(getTreeVertexDragData(dataTransfer)).toBe(42);
  });

  test("returns null for other drags", () => {
    const dataTransfer = asDataTransfer(new FakeDataTransfer());
    dataTransfer.setData("text/plain", "hello");

    expect(isTreeVertexDrag(dataTransfer)).toBe(false);
    expect(getTreeVertexDragData(dataTransfer)).toBeNull();
  });

  test("returns null for malformed payloads", () => {
    const dataTransfer = asDataTransfer(new FakeDataTransfer());
    dataTransfer.setData(TREE_VERTEX_DRAG_TYPE, "{not json");

    expect(getTreeVertexDragData(dataTransfer)).toBeNull();
  });
});
