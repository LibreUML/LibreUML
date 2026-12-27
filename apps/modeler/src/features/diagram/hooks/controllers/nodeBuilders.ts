import type { DiagramType } from '../../../../core/domain/vfs/vfs.types';
import type { VFSCanvasNode } from '../useVFSCanvasController';
import type { NodeBuilderContext } from './sharedNodeBuilders';
import { buildActivityDiagramNodes } from './activityDiagramNodes';
import { buildArchitectureDiagramNodes } from './architectureDiagram';
import { buildClassDiagramNodes } from './classDiagramNodes';
import { buildComponentDiagramNodes } from './componentDiagramNodes';
import { buildObjectDiagramNodes } from './objectDiagramNodes';
import { buildDomainModelNodes } from './domainModelNodes';
import { buildErDiagramNodes } from './erDiagramNodes';
import { buildSequenceDiagramNodes } from './sequenceDiagramNodes';
import { buildDeploymentDiagramNodes } from './deploymentDiagramNodes';
import { buildStateMachineDiagramNodes } from './stateMachineDiagramNodes';
import { buildUseCaseDiagramNodes } from './useCaseDiagramNodes';

type NodeBuilder = (ctx: NodeBuilderContext) => VFSCanvasNode[];

// Extend this record when adding a new diagram type — the switch is gone.
const NODE_BUILDERS: Partial<Record<string, NodeBuilder>> = {
  CLASS_DIAGRAM:     (ctx) => buildClassDiagramNodes(ctx) as VFSCanvasNode[],
  PACKAGE_DIAGRAM:   (ctx) => buildClassDiagramNodes(ctx) as VFSCanvasNode[],
  OBJECT_DIAGRAM:    (ctx) => buildObjectDiagramNodes(ctx) as unknown as VFSCanvasNode[],
  USE_CASE_DIAGRAM:  (ctx) => buildUseCaseDiagramNodes(ctx) as VFSCanvasNode[],
  DOMAIN_MODEL_DIAGRAM: (ctx) => buildDomainModelNodes(ctx) as VFSCanvasNode[],
  SEQUENCE_DIAGRAM:  (ctx) => buildSequenceDiagramNodes(ctx) as VFSCanvasNode[],
  ACTIVITY_DIAGRAM:  (ctx) => buildActivityDiagramNodes(ctx) as VFSCanvasNode[],
  ER_DIAGRAM:        (ctx) => buildErDiagramNodes(ctx) as unknown as VFSCanvasNode[],
  STATE_MACHINE_DIAGRAM: (ctx) => buildStateMachineDiagramNodes(ctx) as unknown as VFSCanvasNode[],
  DEPLOYMENT_DIAGRAM: (ctx) => buildDeploymentDiagramNodes(ctx) as unknown as VFSCanvasNode[],
  COMPONENT_DIAGRAM: (ctx) => buildComponentDiagramNodes(ctx) as unknown as VFSCanvasNode[],
  ARCHITECTURE_DIAGRAM: (ctx) => buildArchitectureDiagramNodes(ctx) as unknown as VFSCanvasNode[],
};

/** The nodes a diagram of this type draws; unknown types read as class diagrams. */
export function routeNodes(diagramType: DiagramType, ctx: NodeBuilderContext): VFSCanvasNode[] {
  return (NODE_BUILDERS[diagramType] ?? NODE_BUILDERS.CLASS_DIAGRAM!)(ctx);
}
