import { createEvent, fireEvent } from "@testing-library/react";

/**
 * A minimal in-memory `DataTransfer` for drag-and-drop tests, since happy-dom
 * drag events do not carry a working one. Data set on drag start can be read
 * back on drop, and `types` reflects what was set, like in a browser.
 */
export class FakeDataTransfer {
  effectAllowed = "uninitialized";
  dropEffect = "none";
  private readonly dataByType = new Map<string, string>();

  get types(): string[] {
    return Array.from(this.dataByType.keys());
  }

  setData(type: string, data: string) {
    this.dataByType.set(type, data);
  }

  getData(type: string) {
    return this.dataByType.get(type) ?? "";
  }

  clearData() {
    this.dataByType.clear();
  }
}

type DragEventName =
  | "dragStart"
  | "dragEnter"
  | "dragOver"
  | "dragLeave"
  | "drop";

/**
 * Fires a drag event carrying the given data transfer. Testing Library's
 * `fireEvent.drop(el, { dataTransfer })` copies the object into happy-dom's own
 * DataTransfer, which loses the data, so the event is built by hand instead.
 *
 * @returns false when a handler cancelled the event (allowing a drop).
 */
export function fireDragEvent(
  element: Element,
  eventName: DragEventName,
  dataTransfer: FakeDataTransfer,
) {
  const event = createEvent[eventName](element);
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  return fireEvent(element, event);
}
