/**
 * Edges are drawn in two passes: the lines below the nodes, and their labels
 * above, so a node never hides them.
 */
import type { ComponentProps } from 'react';
import { Layer } from 'react-konva';
import KonvaEdge from '../edges/KonvaEdge';
import type { EdgeRenderData } from '../engine/edgeRenderData';

type EdgeProps = ComponentProps<typeof KonvaEdge>;

interface EdgeLayerProps {
  edgeRenderData: EdgeRenderData[];
  highlightedEdgeIds: ReadonlySet<string>;
  dimmedEdgeIds: ReadonlySet<string>;
  selectedEdgeId: string | null;
  hoveredEdgeId: string | null;
  fireEdgeDblClick: EdgeProps['onDblClick'];
}

interface EdgeLinesProps extends EdgeLayerProps {
  onEdgeClick: EdgeProps['onSelect'];
  handleEdgeContextMenu: EdgeProps['onContextMenu'];
  handleEdgeMouseEnter: EdgeProps['onMouseEnter'];
  handleEdgeMouseLeave: EdgeProps['onMouseLeave'];
}

interface EdgeLabelsProps extends EdgeLayerProps {
  handleEdgeWaypointsChange: EdgeProps['onWaypointsChange'];
  handleEndpointDrop: EdgeProps['onEndpointDrop'];
}

export function EdgeLines({
  edgeRenderData, highlightedEdgeIds, dimmedEdgeIds, selectedEdgeId, hoveredEdgeId, fireEdgeDblClick, onEdgeClick, handleEdgeContextMenu, handleEdgeMouseEnter, handleEdgeMouseLeave,
}: EdgeLinesProps) {
  return (
    <Layer name="edges">
      {edgeRenderData.map(({ edge, isSelfLoop, sourceBounds, targetBounds, isVisible, shouldHideEdge, obstacles, floating, sourceShape, targetShape }) => (
        <KonvaEdge
          key={edge.id}
          id={edge.id}
          kind={edge.kind}
          sourceNavigable={edge.sourceNavigable}
          targetNavigable={edge.targetNavigable}
          sourceBounds={sourceBounds}
          targetBounds={targetBounds}
          isSelfLoop={isSelfLoop}
          obstacles={obstacles}
          anchorLocked={edge.anchorLocked}
          sourceHandle={edge.sourceHandle ?? undefined}
          targetHandle={edge.targetHandle ?? undefined}
          sourceAnchor={edge.sourceAnchor}
          targetAnchor={edge.targetAnchor}
          floating={floating}
          sourceShape={sourceShape}
          targetShape={targetShape}
          waypoints={edge.waypoints}
          routingMode={edge.routingMode}
          colorOverride={edge.color}
          lineWidthOverride={edge.lineWidth}
          lineStyleOverride={edge.lineStyle}
          fontFamilyOverride={edge.fontFamily}
          fontSizeOverride={edge.fontSize}
          isInterrupting={edge.isInterrupting}
          er={edge.er}
          lollipop={edge.lollipop}
          isHighlighted={highlightedEdgeIds.has(edge.id) || selectedEdgeId === edge.id}
          isHovered={hoveredEdgeId === edge.id}
          isDimmed={dimmedEdgeIds.has(edge.id)}
          renderMode="lines"
          onSelect={onEdgeClick}
          onContextMenu={handleEdgeContextMenu}
          onMouseEnter={handleEdgeMouseEnter}
          onMouseLeave={handleEdgeMouseLeave}
          onDblClick={fireEdgeDblClick}
          visible={isVisible && !shouldHideEdge}
        />
      ))}
    </Layer>
  );
}

export function EdgeLabels({
  edgeRenderData, highlightedEdgeIds, dimmedEdgeIds, selectedEdgeId, hoveredEdgeId, fireEdgeDblClick, handleEdgeWaypointsChange, handleEndpointDrop,
}: EdgeLabelsProps) {
  return (
    <Layer name="edge-labels">
      {edgeRenderData.map(({ edge, isSelfLoop, sourceBounds, targetBounds, isVisible, shouldHideEdge, obstacles, floating, sourceShape, targetShape }) => (
        <KonvaEdge
          key={edge.id + '-lbl'}
          id={edge.id}
          kind={edge.kind}
          sourceBounds={sourceBounds}
          targetBounds={targetBounds}
          isSelfLoop={isSelfLoop}
          obstacles={obstacles}
          anchorLocked={edge.anchorLocked}
          sourceHandle={edge.sourceHandle ?? undefined}
          targetHandle={edge.targetHandle ?? undefined}
          sourceAnchor={edge.sourceAnchor}
          targetAnchor={edge.targetAnchor}
          floating={floating}
          sourceShape={sourceShape}
          targetShape={targetShape}
          waypoints={edge.waypoints}
          routingMode={edge.routingMode}
          colorOverride={edge.color}
          lineWidthOverride={edge.lineWidth}
          lineStyleOverride={edge.lineStyle}
          fontFamilyOverride={edge.fontFamily}
          fontSizeOverride={edge.fontSize}
          label={edge.label}
          labelShift={edge.labelShift}
          sourceMultiplicity={edge.sourceMultiplicity}
          targetMultiplicity={edge.targetMultiplicity}
          sourceRole={edge.sourceRole}
          targetRole={edge.targetRole}
          condition={edge.condition}
          guard={edge.guard}
          weight={edge.weight}
          trigger={edge.trigger}
          effect={edge.effect}
          isInterrupting={edge.isInterrupting}
          er={edge.er}
          lollipop={edge.lollipop}
          isHighlighted={highlightedEdgeIds.has(edge.id) || selectedEdgeId === edge.id}
          isHovered={hoveredEdgeId === edge.id}
          isDimmed={dimmedEdgeIds.has(edge.id)}
          renderMode="labels"
          selected={selectedEdgeId === edge.id}
          onWaypointsChange={handleEdgeWaypointsChange}
          onEndpointDrop={handleEndpointDrop}
          onDblClick={fireEdgeDblClick}
          visible={isVisible && !shouldHideEdge}
        />
      ))}
    </Layer>
  );
}
