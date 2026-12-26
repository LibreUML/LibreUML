/**
 * Composite states (UML 2.5 §14.2.3): what `nesting` needs to know about the
 * vertices of a state machine. The model records the holder as `parentStateId`.
 */
import { pseudostateSize, stateHeaderHeight, stateSize } from '../../../../canvas/engine/stateSizes';
import {
  holderAt,
  nestedBoxesOf,
  planNestedCreation,
  planNestedDrag,
  planNestedReturn,
  type NestingRules,
  type Point,
} from './nesting';
import type { IRStateVertex, SemanticModel, ViewNode } from '../../../../core/domain/vfs/vfs.types';

export { withDescendants } from './nesting';
export { holderAt as stateAt };

/** The lines under a state's name (UML 2.5 §14.2.4). The keywords are part of the notation. */
export function stateBehaviourLines(vertex: IRStateVertex): string[] {
  const lines: string[] = [];
  const add = (keyword: string, behaviour: string | undefined) => {
    if (behaviour?.trim()) lines.push(`${keyword} / ${behaviour.trim()}`);
  };
  add('entry', vertex.entry);
  add('do', vertex.doActivity);
  add('exit', vertex.exit);
  return lines;
}

export function stateNestingRules(model: SemanticModel): NestingRules {
  const vertexOf = (vn: ViewNode) => model.stateVertices?.[vn.elementId];
  return {
    has: (vn) => !!vertexOf(vn),
    // Only a state can hold others; a pseudostate cannot.
    canHold: (vn) => vertexOf(vn)?.vertexType === 'STATE',
    groupOf: (vn) => vertexOf(vn)!.stateMachineId,
    sizeOf: (vn, inside) => {
      const vertex = vertexOf(vn)!;
      if (vertex.vertexType !== 'STATE') {
        const glyph = pseudostateSize(vertex.vertexType);
        return { ...glyph, minWidth: glyph.width, minHeight: glyph.height };
      }
      const least = stateSize({
        label: vertex.name,
        behaviours: stateBehaviourLines(vertex),
        fontSizeOverride: vn.fontSize,
        fontFamilyOverride: vn.fontFamily,
        manualWidth: inside.width,
        manualHeight: inside.height,
      });
      return {
        width: Math.max(least.width, vn.width ?? 0),
        height: Math.max(least.height, vn.height ?? 0),
        minWidth: least.width,
        minHeight: least.height,
      };
    },
    headerOf: (vn) => stateHeaderHeight(stateBehaviourLines(vertexOf(vn)!).length),
  };
}

export const stateBoxes = (nodes: readonly ViewNode[], model: SemanticModel) =>
  nestedBoxesOf(nodes, stateNestingRules(model));

export const planStateDrag = (nodes: readonly ViewNode[], model: SemanticModel, moved: ReadonlyMap<string, Point>) =>
  planNestedDrag(nodes, stateNestingRules(model), moved);

export const planStateCreation = (nodes: readonly ViewNode[], model: SemanticModel, point: Point, corner: Point) =>
  planNestedCreation(nodes, stateNestingRules(model), point, corner);

export const planStateReturn = (nodes: readonly ViewNode[], model: SemanticModel, elementId: string, corner: Point) =>
  planNestedReturn(nodes, stateNestingRules(model), model.stateVertices?.[elementId]?.parentStateId, corner);
