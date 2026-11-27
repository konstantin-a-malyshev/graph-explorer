import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Chip, VertexIconByType } from "@/components";
import { ExpandGraphIcon } from "@/components/icons";
import { createVertexType, useNeighbors, type VertexId } from "@/core";
import { useExpandNode, useTranslations } from "@/hooks";
import { useDefaultNeighborExpansionLimit } from "@/hooks/useExpandNode";
import useNeighborsOptions from "@/hooks/useNeighborsOptions";

import { ContextMenuItem, contextMenuItemStyles } from "./ContextMenuItems";

/**
 * A submenu that allows expanding only the neighbors of one specific type
 * instead of expanding every neighbor of the vertex at once.
 *
 * Renders nothing when the vertex has no neighbor types left to expand.
 */
export function ExpandNeighborsByTypeMenu({
  vertexId,
}: {
  vertexId: VertexId;
}) {
  const t = useTranslations();
  const [isSubmenuOpen, setIsSubmenuOpen] = useState(false);
  const expandableNeighborTypes = useExpandableNeighborTypes(vertexId);

  if (expandableNeighborTypes.length === 0) {
    return null;
  }

  return (
    <>
      <button
        className={contextMenuItemStyles}
        aria-expanded={isSubmenuOpen}
        onClick={() => setIsSubmenuOpen(isOpen => !isOpen)}
      >
        <ExpandGraphIcon />
        <span className="grow text-left">
          Expand {t("node").toLowerCase()} by {t("node-type").toLowerCase()}
        </span>
        {isSubmenuOpen ? <ChevronDownIcon /> : <ChevronRightIcon />}
      </button>
      {isSubmenuOpen ? (
        <ul>
          {expandableNeighborTypes.map(neighborType => (
            <li key={neighborType.type}>
              <ExpandNeighborTypeMenuItem
                vertexId={vertexId}
                type={neighborType.type}
                displayLabel={neighborType.displayLabel}
                unfetchedCount={neighborType.unfetchedCount}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function ExpandNeighborTypeMenuItem({
  vertexId,
  type,
  displayLabel,
  unfetchedCount,
}: {
  vertexId: VertexId;
  type: string;
  displayLabel: string;
  unfetchedCount: number;
}) {
  const { expandNode } = useExpandNode();
  const defaultNeighborExpansionLimit = useDefaultNeighborExpansionLimit();

  const handleExpand = () =>
    expandNode({
      vertexId,
      filterByVertexTypes: [type],
      limit: defaultNeighborExpansionLimit ?? undefined,
    });

  return (
    <ContextMenuItem className="pl-9" onClick={handleExpand}>
      <VertexIconByType vertexType={createVertexType(type)} />
      <span className="grow text-left break-all">{displayLabel}</span>
      <Chip className="min-w-12">{unfetchedCount}</Chip>
    </ContextMenuItem>
  );
}

/**
 * The neighbor types of the given vertex that still have neighbors which have
 * not been added to the graph yet.
 */
function useExpandableNeighborTypes(vertexId: VertexId) {
  const neighbors = useNeighbors(vertexId);
  const neighborsOptions = useNeighborsOptions(vertexId);

  return neighborsOptions
    .filter(option => !option.isDisabled)
    .map(option => ({
      type: option.value,
      displayLabel: option.label,
      unfetchedCount:
        neighbors.byType.get(createVertexType(option.value))?.unfetched ?? 0,
    }));
}
