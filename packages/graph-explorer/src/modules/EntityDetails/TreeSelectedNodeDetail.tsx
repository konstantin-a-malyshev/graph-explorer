import { useQuery } from "@tanstack/react-query";

import { PanelError, Spinner } from "@/components";
import GraphIcon from "@/components/icons/GraphIcon";
import PanelEmptyState from "@/components/PanelEmptyState/PanelEmptyState";
import { vertexDetailsQuery } from "@/connector";
import { useDisplayVertexFromVertex, type Vertex, type VertexId } from "@/core";

import NodeDetail from "./NodeDetail";

/**
 * Details of the vertex selected in the Tree View. The vertex may not be on
 * the graph, so it is read from the details cache, which the tree fills and
 * property edits keep up to date.
 */
export default function TreeSelectedNodeDetail({
  vertexId,
}: {
  vertexId: VertexId;
}) {
  const detailsQuery = useQuery(vertexDetailsQuery(vertexId));

  if (detailsQuery.isPending) {
    return (
      <div className="text-text-secondary flex items-center justify-center gap-2 p-6 text-sm">
        <Spinner className="size-4" />
        Loading…
      </div>
    );
  }

  if (detailsQuery.isError) {
    return (
      <PanelError
        error={detailsQuery.error}
        onRetry={() => void detailsQuery.refetch()}
      />
    );
  }

  const vertex = detailsQuery.data.vertex;
  if (vertex == null) {
    return (
      <PanelEmptyState
        icon={<GraphIcon />}
        title="Not Found"
        subtitle="The selected vertex no longer exists"
      />
    );
  }

  return <VertexDetail vertex={vertex} />;
}

function VertexDetail({ vertex }: { vertex: Vertex }) {
  const displayVertex = useDisplayVertexFromVertex(vertex);
  return <NodeDetail node={displayVertex} />;
}
