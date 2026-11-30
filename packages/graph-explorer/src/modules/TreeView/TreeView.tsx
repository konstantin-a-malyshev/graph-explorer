import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  Link2Icon,
  ListTreeIcon,
  RefreshCwIcon,
} from "lucide-react";
import {
  createContext,
  type CSSProperties,
  useContext,
  useRef,
  useState,
} from "react";

import {
  Button,
  Panel,
  PanelContent,
  PanelError,
  PanelHeader,
  PanelHeaderActions,
  PanelTitle,
  Spinner,
  VertexIconByType,
} from "@/components";
import {
  notionGroupChildrenTreeQuery,
  notionTreeQueryKey,
  rootNotionGroupsTreeQuery,
} from "@/connector";
import {
  nodesAtom,
  useDisplayVertexFromVertex,
  useQueryEngine,
  type Vertex,
  type VertexId,
} from "@/core";
import { useMoveIntoGroup } from "@/hooks";
import { useGraphSelection } from "@/modules/GraphViewer/useGraphSelection";
import { cn, LABELS } from "@/utils";

import { isNotionGroup } from "./notionTreeVertex";
import { setTreeVertexDragData } from "./treeVertexDragData";

/** The tree vertex being dragged, and the group it is shown under. */
type DraggedTreeVertex = {
  vertexId: VertexId;
  parentGroupId: VertexId | null;
  /** References can be dropped on the graph, but never moved between groups. */
  isReference: boolean;
};

/**
 * Tree state and actions shared by every row. The tree keeps its own data and
 * expansion state, independent from the graph canvas.
 */
type NotionTreeInteractions = {
  isExpanded: (vertexId: VertexId) => boolean;
  toggleExpanded: (vertexId: VertexId) => void;
  isOnCanvas: (vertexId: VertexId) => boolean;
  /** The group row currently hovered as a valid drop target. */
  dropTargetGroupId: VertexId | null;
  setDropTargetGroupId: (groupId: VertexId | null) => void;
  onDragStart: (dragged: DraggedTreeVertex) => void;
  onDragEnd: () => void;
  /**
   * Whether the dragged vertex can move into the group. The group's ancestors
   * are needed to reject moving a group into its own subtree.
   */
  canDropOnGroup: (groupId: VertexId, groupAncestorIds: VertexId[]) => boolean;
  /** Persists the dragged vertex's move into the group. */
  dropOnGroup: (groupId: VertexId, groupAncestorIds: VertexId[]) => void;
};

const NotionTreeContext = createContext<NotionTreeInteractions | null>(null);

function useNotionTree() {
  const context = useContext(NotionTreeContext);
  if (!context) {
    throw new Error("useNotionTree must be used within a NotionTree");
  }
  return context;
}

export default function TreeView() {
  const queryEngine = useQueryEngine();
  const queryClient = useQueryClient();
  const isSupported = queryEngine === "gremlin";

  const reloadTree = () =>
    queryClient.invalidateQueries({ queryKey: notionTreeQueryKey });

  return (
    <Panel variant="sidebar">
      <PanelHeader>
        <PanelTitle>
          <ListTreeIcon className="size-5" />
          Tree View
        </PanelTitle>
        {isSupported && (
          <PanelHeaderActions>
            <Button
              tooltip="Reload tree"
              variant="ghost"
              size="icon"
              onClick={() => void reloadTree()}
            >
              <RefreshCwIcon />
            </Button>
          </PanelHeaderActions>
        )}
      </PanelHeader>
      <PanelContent className="p-1">
        {isSupported ? (
          <NotionTree />
        ) : (
          <p className="text-text-secondary px-3 py-4 text-sm">
            The Tree View is only available for Gremlin connections.
          </p>
        )}
      </PanelContent>
    </Panel>
  );
}

function NotionTree() {
  const rootsQuery = useQuery(rootNotionGroupsTreeQuery());
  const interactions = useNotionTreeInteractions();

  if (rootsQuery.isPending) {
    return <TreeLoading />;
  }

  if (rootsQuery.isError) {
    return (
      <PanelError
        error={rootsQuery.error}
        onRetry={() => void rootsQuery.refetch()}
      />
    );
  }

  if (rootsQuery.data.length === 0) {
    return (
      <p className="text-text-secondary px-3 py-4 text-sm">
        No root notion groups found. A notion group appears here when its
        caption contains &quot;(root)&quot;.
      </p>
    );
  }

  return (
    <NotionTreeContext.Provider value={interactions}>
      <ul role="tree" className="flex flex-col">
        {rootsQuery.data.map(root => (
          <TreeRow key={String(root.id)} vertex={root} ancestorIds={[]} />
        ))}
      </ul>
    </NotionTreeContext.Provider>
  );
}

function useNotionTreeInteractions(): NotionTreeInteractions {
  const canvasVertices = useAtomValue(nodesAtom);
  const { moveIntoGroup } = useMoveIntoGroup();

  const [expandedIds, setExpandedIds] = useState<Set<VertexId>>(new Set());
  const draggedRef = useRef<DraggedTreeVertex | null>(null);
  const [dropTargetGroupId, setDropTargetGroupId] = useState<VertexId | null>(
    null,
  );

  const toggleExpanded = (vertexId: VertexId) =>
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(vertexId)) {
        next.delete(vertexId);
      } else {
        next.add(vertexId);
      }
      return next;
    });

  const canDropOnGroup = (groupId: VertexId, groupAncestorIds: VertexId[]) => {
    const dragged = draggedRef.current;
    if (dragged == null || dragged.isReference) {
      return false;
    }
    const isAlreadyInGroup = dragged.parentGroupId === groupId;
    const wouldCreateCycle =
      dragged.vertexId === groupId ||
      groupAncestorIds.includes(dragged.vertexId);
    return !isAlreadyInGroup && !wouldCreateCycle;
  };

  return {
    isExpanded: vertexId => expandedIds.has(vertexId),
    toggleExpanded,
    isOnCanvas: vertexId => canvasVertices.has(vertexId),
    dropTargetGroupId,
    setDropTargetGroupId,
    onDragStart: dragged => {
      draggedRef.current = dragged;
    },
    onDragEnd: () => {
      draggedRef.current = null;
      setDropTargetGroupId(null);
    },
    canDropOnGroup,
    dropOnGroup: (groupId, groupAncestorIds) => {
      const dragged = draggedRef.current;
      const canDrop = canDropOnGroup(groupId, groupAncestorIds);
      draggedRef.current = null;
      setDropTargetGroupId(null);
      if (dragged == null || !canDrop) {
        return;
      }
      moveIntoGroup({ vertexId: dragged.vertexId, toGroupId: groupId });
    },
  };
}

type TreeRowProps = {
  vertex: Vertex;
  /** Ids of the groups above this row, from the root down to its parent. */
  ancestorIds: VertexId[];
  /**
   * The parent group only refers to this vertex (`refersTo`) rather than
   * containing it. Such rows are shown as links: they do not expand, accept
   * drops, or move between groups, but can still be dropped on the graph.
   */
  isReference?: boolean;
};

function TreeRow({ vertex, ancestorIds, isReference = false }: TreeRowProps) {
  const tree = useNotionTree();
  const { graphSelection, replaceGraphSelection } = useGraphSelection();
  const display = useDisplayVertexFromVertex(vertex);

  const vertexId = vertex.id;
  const depth = ancestorIds.length;
  const parentGroupId = ancestorIds.at(-1) ?? null;
  const isGroup = isNotionGroup(vertex);
  const isDropTarget = isGroup && !isReference;
  // A group that contains one of its own ancestors would expand forever.
  const isCyclic = ancestorIds.includes(vertexId);
  const canExpand = isGroup && !isReference && !isCyclic;
  const isExpanded = canExpand && tree.isExpanded(vertexId);
  const isOnCanvas = tree.isOnCanvas(vertexId);
  const isSelected = isOnCanvas && graphSelection.isVertexSelected(vertexId);
  const isActiveDropTarget =
    isDropTarget && tree.dropTargetGroupId === vertexId;

  const label =
    display.displayName !== LABELS.MISSING_VALUE
      ? display.displayName
      : display.displayId;

  // Clicking only selects vertices that the user already added to the graph;
  // the tree never adds anything to the graph by itself.
  const selectOnCanvas = () => {
    if (isOnCanvas) {
      replaceGraphSelection({ vertices: [vertexId] });
    }
  };

  return (
    <li role="treeitem" aria-expanded={canExpand ? isExpanded : undefined}>
      <div
        className={cn(
          "hover:bg-primary-subtle-hover flex cursor-grab items-start gap-1 rounded text-sm",
          isSelected && "bg-brand-100 dark:bg-brand-900",
          isActiveDropTarget && "ring-brand-500 ring-2 ring-inset",
        )}
        style={{ paddingLeft: `${depth * 16 + 4}px` }}
        draggable
        onDragStart={event => {
          // Prevent an outer row from replacing the payload of a nested one.
          event.stopPropagation();
          tree.onDragStart({ vertexId, parentGroupId, isReference });
          // "copy" adds the vertex to the graph, "move" moves it into a group.
          event.dataTransfer.effectAllowed = isReference ? "copy" : "copyMove";
          setTreeVertexDragData(event.dataTransfer, vertexId, label);
        }}
        onDragEnd={() => tree.onDragEnd()}
        onDragOver={
          isDropTarget
            ? event => {
                if (!tree.canDropOnGroup(vertexId, ancestorIds)) {
                  return;
                }
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (tree.dropTargetGroupId !== vertexId) {
                  tree.setDropTargetGroupId(vertexId);
                }
              }
            : undefined
        }
        onDragLeave={
          isDropTarget
            ? () => {
                if (tree.dropTargetGroupId === vertexId) {
                  tree.setDropTargetGroupId(null);
                }
              }
            : undefined
        }
        onDrop={
          isDropTarget
            ? event => {
                event.preventDefault();
                tree.dropOnGroup(vertexId, ancestorIds);
              }
            : undefined
        }
      >
        {canExpand ? (
          <button
            type="button"
            aria-label={isExpanded ? "Collapse" : "Expand"}
            onClick={() => tree.toggleExpanded(vertexId)}
            className="text-text-secondary hover:text-text-primary mt-1 flex size-5 shrink-0 items-center justify-center"
          >
            {isExpanded ? (
              <ChevronDownIcon className="size-4" />
            ) : (
              <ChevronRightIcon className="size-4" />
            )}
          </button>
        ) : isReference ? (
          <span
            role="img"
            aria-label="Reference"
            title="Referenced by this group (refersTo), not contained in it"
            className="text-text-secondary mt-1 flex size-5 shrink-0 items-center justify-center"
          >
            <Link2Icon className="size-3.5" />
          </span>
        ) : (
          <span className="size-5 shrink-0" />
        )}
        <VertexIconByType
          vertexType={vertex.type}
          className={cn("mt-1.5 size-4 shrink-0", isReference && "opacity-60")}
        />
        <button
          type="button"
          onClick={selectOnCanvas}
          onDoubleClick={
            canExpand ? () => tree.toggleExpanded(vertexId) : undefined
          }
          className={cn(
            "min-w-0 grow py-1 text-left break-words",
            isReference && "text-text-secondary italic",
          )}
        >
          {label}
        </button>
      </div>
      {isExpanded && (
        <TreeRowChildren
          groupId={vertexId}
          ancestorIds={[...ancestorIds, vertexId]}
        />
      )}
    </li>
  );
}

function TreeRowChildren({
  groupId,
  ancestorIds,
}: {
  groupId: VertexId;
  /** Ids of the groups above the children, including their parent group. */
  ancestorIds: VertexId[];
}) {
  const childrenQuery = useQuery(notionGroupChildrenTreeQuery(groupId));
  const indentation = { paddingLeft: `${ancestorIds.length * 16 + 28}px` };

  if (childrenQuery.isPending) {
    return <TreeLoading style={indentation} />;
  }

  if (childrenQuery.isError) {
    return (
      <p
        className="text-text-secondary py-1 text-sm"
        style={indentation}
        role="alert"
      >
        Failed to load.{" "}
        <button
          type="button"
          className="text-text-primary underline"
          onClick={() => void childrenQuery.refetch()}
        >
          Retry
        </button>
      </p>
    );
  }

  const { children, references } = childrenQuery.data;

  if (children.length === 0 && references.length === 0) {
    return (
      <p
        className="text-text-secondary py-1 text-sm italic"
        style={indentation}
      >
        Empty
      </p>
    );
  }

  // A vertex can be both contained and referenced, so keys are prefixed.
  return (
    <ul role="group" className="flex flex-col">
      {children.map(child => (
        <TreeRow
          key={`child:${String(child.id)}`}
          vertex={child}
          ancestorIds={ancestorIds}
        />
      ))}
      {references.map(reference => (
        <TreeRow
          key={`reference:${String(reference.id)}`}
          vertex={reference}
          ancestorIds={ancestorIds}
          isReference
        />
      ))}
    </ul>
  );
}

function TreeLoading({ style }: { style?: CSSProperties }) {
  return (
    <div
      className="text-text-secondary flex items-center gap-2 px-3 py-1 text-sm"
      style={style}
    >
      <Spinner className="size-4" />
      Loading…
    </div>
  );
}
