/**
 * useViewportCuller — hides off-screen shapes to improve render performance (MAG-01.13)
 *
 * After pan/zoom stops (100ms debounce), computes the visible world-space
 * rectangle and returns a Set of visible node IDs. When `enabled` is false,
 * all node IDs are returned so every shape renders regardless of position.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useResetOn } from '../../hooks/useResetOn';
import type { Viewport } from './useViewport';
import type { NodeBounds } from '../edges/geometry';

const DEBOUNCE_MS = 100;
const MARGIN = 200; // extra world-unit margin to avoid pop-in near viewport edges

function visibleIn(
  { x, y, scale }: Viewport,
  stageWidth: number,
  stageHeight: number,
  boundsMap: Map<string, NodeBounds>,
  enabled: boolean,
): Set<string> {
  if (!enabled) return new Set(boundsMap.keys());

  const worldLeft   = (-x / scale) - MARGIN;
  const worldTop    = (-y / scale) - MARGIN;
  const worldRight  = (stageWidth  - x) / scale + MARGIN;
  const worldBottom = (stageHeight - y) / scale + MARGIN;

  const next = new Set<string>();
  for (const [id, b] of boundsMap.entries()) {
    if (
      b.x + b.width  >= worldLeft  &&
      b.x            <= worldRight &&
      b.y + b.height >= worldTop   &&
      b.y            <= worldBottom
    ) {
      next.add(id);
    }
  }
  return next;
}

export function useViewportCuller(
  viewport: Viewport,
  stageWidth: number,
  stageHeight: number,
  boundsMap: Map<string, NodeBounds>,
  enabled: boolean = true,
): Set<string> {
  const [visibleIds, setVisibleIds] = useState<Set<string>>(() => new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const recalculate = useCallback(
    () => setVisibleIds(visibleIn(viewport, stageWidth, stageHeight, boundsMap, enabled)),
    [viewport, stageWidth, stageHeight, boundsMap, enabled],
  );

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(recalculate, DEBOUNCE_MS);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [recalculate]);

  // Immediate calculation on first render with nodes (no flicker)
  useResetOn([boundsMap.size], () => {
    if (boundsMap.size > 0 && visibleIds.size === 0) recalculate();
  });

  return visibleIds;
}
