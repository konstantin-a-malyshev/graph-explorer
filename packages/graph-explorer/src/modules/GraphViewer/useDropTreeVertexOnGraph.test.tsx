// @vitest-environment happy-dom
import { render, screen, waitFor } from "@testing-library/react";

import {
  createVertex,
  getAppStore,
  nodesAtom,
  nodesSelectedIdsAtom,
  toNodeMap,
} from "@/core";
import { createQueryClient } from "@/core/queryClient";
import { setTreeVertexDragData } from "@/modules/TreeView/treeVertexDragData";
import {
  DbState,
  FakeDataTransfer,
  FakeExplorer,
  fireDragEvent,
  TestProvider,
} from "@/utils/testing";

import { useDropTreeVertexOnGraph } from "./useDropTreeVertexOnGraph";

function DropArea() {
  const { isTreeVertexOver, dropTargetProps } = useDropTreeVertexOnGraph();
  return (
    <div
      data-testid="drop-area"
      data-over={isTreeVertexOver}
      {...dropTargetProps}
    >
      Graph
    </div>
  );
}

function renderDropArea(explorer: FakeExplorer) {
  const store = getAppStore();
  new DbState(explorer).applyTo(store);
  store.set(nodesAtom, toNodeMap([]));
  render(
    <TestProvider store={store} client={createQueryClient()}>
      <DropArea />
    </TestProvider>,
  );
  return { store, dropArea: screen.getByTestId("drop-area") };
}

function treeVertexDataTransfer(vertexId: string) {
  const dataTransfer = new FakeDataTransfer();
  setTreeVertexDragData(
    dataTransfer as unknown as DataTransfer,
    createVertex({ id: vertexId }).id,
    vertexId,
  );
  return dataTransfer;
}

describe("useDropTreeVertexOnGraph", () => {
  test("adds the dropped tree vertex to the graph", async () => {
    const explorer = new FakeExplorer();
    const notion = createVertex({
      id: "notion-1",
      types: ["notion"],
      attributes: { caption: "Notion" },
    });
    explorer.addVertex(notion);
    const { store, dropArea } = renderDropArea(explorer);

    fireDragEvent(dropArea, "drop", treeVertexDataTransfer("notion-1"));

    await waitFor(() => {
      expect(store.get(nodesAtom).get(notion.id)).toEqual(notion);
    });
  });

  test("selects the vertex instead when it is already on the graph", async () => {
    const explorer = new FakeExplorer();
    const notion = createVertex({ id: "notion-1", types: ["notion"] });
    explorer.addVertex(notion);
    const vertexDetailsSpy = vi.spyOn(explorer, "vertexDetails");
    const { store, dropArea } = renderDropArea(explorer);
    store.set(nodesAtom, toNodeMap([notion]));

    fireDragEvent(dropArea, "drop", treeVertexDataTransfer("notion-1"));

    await waitFor(() => {
      expect(store.get(nodesSelectedIdsAtom)).toEqual(new Set([notion.id]));
    });
    expect(vertexDetailsSpy).not.toHaveBeenCalled();
    expect(store.get(nodesAtom).size).toBe(1);
  });

  test("accepts tree vertex drags and highlights the drop area", () => {
    const { dropArea } = renderDropArea(new FakeExplorer());
    const dataTransfer = treeVertexDataTransfer("notion-1");

    const isNotCancelled = fireDragEvent(dropArea, "dragOver", dataTransfer);

    // Cancelling dragover is what allows the drop.
    expect(isNotCancelled).toBe(false);
    expect(dataTransfer.dropEffect).toBe("copy");
    expect(dropArea.dataset.over).toBe("true");

    fireDragEvent(dropArea, "drop", dataTransfer);
    expect(dropArea.dataset.over).toBe("false");
  });

  test("ignores drags that are not tree vertices", () => {
    const { store, dropArea } = renderDropArea(new FakeExplorer());
    const dataTransfer = new FakeDataTransfer();
    dataTransfer.setData("text/plain", "hello");

    const isNotCancelled = fireDragEvent(dropArea, "dragOver", dataTransfer);
    fireDragEvent(dropArea, "drop", dataTransfer);

    expect(isNotCancelled).toBe(true);
    expect(dropArea.dataset.over).toBe("false");
    expect(store.get(nodesAtom).size).toBe(0);
  });
});
