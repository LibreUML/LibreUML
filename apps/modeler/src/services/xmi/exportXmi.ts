/** Which kinds of diagram can be written as XMI, and how each one is. */
import type { DiagramType, DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { buildActivityDiagramXmi } from '../activityDiagramXmiExporter';
import { buildClassDiagramXmi } from '../classDiagramXmiExporter';
import { buildComponentDiagramXmi } from '../componentDiagramXmiExporter';
import { buildDeploymentXmi } from '../deploymentXmiExporter';
import { buildDomainModelXmi } from '../domainModelXmiExporter';
import { buildObjectDiagramXmi } from '../objectDiagramXmiExporter';
import { buildSequenceDiagramXmi } from '../sequenceDiagramXmiExporter';
import { buildStateMachineXmi } from '../stateMachineXmiExporter';
import { buildUseCaseDiagramXmi } from '../useCaseXmiExporter';
import { downloadXml } from './downloadXml';

type BuildXmi = (model: SemanticModel, view: DiagramView | null, name: string) => string;

const EXPORTERS: Partial<Record<DiagramType, BuildXmi>> = {
  CLASS_DIAGRAM: buildClassDiagramXmi,
  USE_CASE_DIAGRAM: buildUseCaseDiagramXmi,
  DOMAIN_MODEL_DIAGRAM: buildDomainModelXmi,
  OBJECT_DIAGRAM: buildObjectDiagramXmi,
  PACKAGE_DIAGRAM: buildClassDiagramXmi,
  COMPONENT_DIAGRAM: buildComponentDiagramXmi,
  DEPLOYMENT_DIAGRAM: buildDeploymentXmi,
  SEQUENCE_DIAGRAM: buildSequenceDiagramXmi,
  ACTIVITY_DIAGRAM: buildActivityDiagramXmi,
  STATE_MACHINE_DIAGRAM: buildStateMachineXmi,
};

/** A file of no known kind is a class diagram, as files were before they had one. */
export const buildXmi = (type: DiagramType | undefined, model: SemanticModel, view: DiagramView | null, name: string): string =>
  ((type && EXPORTERS[type]) || buildClassDiagramXmi)(model, view, name);

export function downloadDiagramXmi(
  type: DiagramType | undefined, model: SemanticModel, view: DiagramView | null, name: string,
): void {
  downloadXml(buildXmi(type, model, view, name), name || 'diagram');
}
