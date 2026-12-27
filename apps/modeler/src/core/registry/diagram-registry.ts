import type { DiagramTypeRegistry, DiagramRegistryMap, ToolConfig } from './diagram-registry.types';
import type { DiagramType } from '../domain/vfs/vfs.types';
import { classDiagramRegistry } from './diagrams/classDiagram';
import { useCaseDiagramRegistry } from './diagrams/useCaseDiagram';
import { domainModelDiagramRegistry } from './diagrams/domainModelDiagram';
import { sequenceDiagramRegistry } from './diagrams/sequenceDiagram';
import { activityDiagramRegistry } from './diagrams/activityDiagram';
import { erDiagramRegistry } from './diagrams/erDiagram';
import { stateMachineDiagramRegistry } from './diagrams/stateMachineDiagram';
import { deploymentDiagramRegistry } from './diagrams/deploymentDiagram';
import { componentDiagramRegistry } from './diagrams/componentDiagram';
import { objectDiagramRegistry } from './diagrams/objectDiagram';
import { packageDiagramRegistry } from './diagrams/packageDiagram';
import { architectureDiagramRegistry } from './diagrams/architectureDiagram';

/**
 * Global Diagram Registry (Singleton)
 *
 * This is the central registry for all diagram types in the application.
 * Each diagram type registers its capabilities, validators, and factory functions.
 */
export const diagramRegistry: DiagramRegistryMap = {
  CLASS_DIAGRAM: classDiagramRegistry,
  USE_CASE_DIAGRAM: useCaseDiagramRegistry,
  DOMAIN_MODEL_DIAGRAM: domainModelDiagramRegistry,
  SEQUENCE_DIAGRAM: sequenceDiagramRegistry,
  ACTIVITY_DIAGRAM: activityDiagramRegistry,
  ER_DIAGRAM: erDiagramRegistry,
  STATE_MACHINE_DIAGRAM: stateMachineDiagramRegistry,
  DEPLOYMENT_DIAGRAM: deploymentDiagramRegistry,
  COMPONENT_DIAGRAM: componentDiagramRegistry,
  OBJECT_DIAGRAM: objectDiagramRegistry,
  PACKAGE_DIAGRAM: packageDiagramRegistry,
  ARCHITECTURE_DIAGRAM: architectureDiagramRegistry,
};

/**
 * Helper function to get a diagram registry entry by type.
 * Throws an error if the diagram type is not registered.
 */
export function getDiagramRegistry(diagramType: DiagramType): DiagramTypeRegistry {
  const registry = diagramRegistry[diagramType];
  
  if (!registry) {
    throw new Error(`Diagram type not registered: ${diagramType}`);
  }
  
  return registry;
}

/**
 * Helper function to check if a diagram type is registered.
 */
export function isDiagramTypeRegistered(diagramType: string): diagramType is DiagramType {
  return diagramType in diagramRegistry;
}

/**
 * Helper function to get all registered diagram types.
 */
export function getRegisteredDiagramTypes(): DiagramType[] {
  return Object.keys(diagramRegistry) as DiagramType[];
}

/** Aggregated, de-duplicated tool lists across every registered diagram type. */
export interface AggregatedTools {
  nodes: ToolConfig[];
  edges: ToolConfig[];
}

/** Diagram types whose tools are offered only on their own diagrams. */
const OWN_PALETTE_ONLY: ReadonlySet<DiagramType> = new Set(['ER_DIAGRAM', 'ARCHITECTURE_DIAGRAM', 'STATE_MACHINE_DIAGRAM', 'DEPLOYMENT_DIAGRAM', 'COMPONENT_DIAGRAM', 'OBJECT_DIAGRAM', 'PACKAGE_DIAGRAM']);

/**
 * Merges the `tools.nodes`/`tools.edges` of every registered diagram type into a
 * single de-duplicated palette (first occurrence of each tool id wins). Lets the
 * ToolPalette expose every tool regardless of the active diagram type; the drop
 * guard (useKonvaDnD) decides what to do when a tool the active diagram doesn't
 * own is dropped onto the canvas.
 */
export function getAllTools(): AggregatedTools {
  const nodes = new Map<string, ToolConfig>();
  const edges = new Map<string, ToolConfig>();
  for (const type of getRegisteredDiagramTypes()) {
    // These tools make no sense elsewhere: dropped into a class diagram they would
    // create an element that diagram can only draw as an empty class.
    if (OWN_PALETTE_ONLY.has(type)) continue;
    const reg = diagramRegistry[type];
    for (const tool of reg.tools.nodes) if (!nodes.has(tool.id)) nodes.set(tool.id, tool);
    for (const tool of reg.tools.edges) if (!edges.has(tool.id)) edges.set(tool.id, tool);
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

/**
 * The set of node-tool ids that the given diagram type natively owns. Used by the
 * palette to mark "foreign" tools and by the drop guard to decide whether a
 * dropped stereotype belongs to the active diagram. Unknown/unregistered types
 * yield an empty set.
 */
export function getNativeNodeToolIds(diagramType: DiagramType): Set<string> {
  const reg = diagramRegistry[diagramType];
  return new Set(reg ? reg.tools.nodes.map((t) => t.id) : []);
}

/**
 * The subset of DiagramType values that have a registry entry (i.e. are
 * implemented). Use this instead of the full DiagramType union wherever the
 * code must only handle diagram types that are actually available.
 */
export type RegisteredDiagramType = keyof typeof diagramRegistry;
