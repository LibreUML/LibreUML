/**
 * Deployment XMI 2.1 / UML 2.5.1 exporter (§19).
 *
 *  - uml:Node, uml:Device, uml:ExecutionEnvironment; a node inside a node is its
 *    `nestedNode`
 *  - uml:Artifact with its fileName and one uml:Manifestation per «manifest»
 *  - uml:Deployment owned by the node: one for every artifact inside it or
 *    joined to it by «deploy», which in UML are two notations for one fact
 *  - uml:CommunicationPath with an end typed by each of the two nodes
 *  - uml:Component and uml:Dependency
 *
 * Archive output, like the other exporters: positions stay in `.luml`, and a
 * reference is only written when what it points at is in the document.
 */

import type {
  SemanticModel,
  DiagramView,
  DeploymentNodeKind,
  IRArtifact,
  IRComponent,
  IRNode,
  IRRelation,
} from '../core/domain/vfs/vfs.types';
import { associationXmi, lineXmi } from './xmi/classifiers';
import { notesXmi, packaged, uml, xmiDocument, type XmiElement } from './xmi/tree';

const NODE_CLASS: Record<DeploymentNodeKind, string> = {
  NODE: 'Node',
  DEVICE: 'Device',
  EXECUTION_ENVIRONMENT: 'ExecutionEnvironment',
};

const LINE_KINDS = new Set<string>(['ASSOCIATION', 'DEPLOYMENT', 'MANIFESTATION', 'DEPENDENCY']);

interface Scope {
  nodes: IRNode[];
  artifacts: IRArtifact[];
  components: IRComponent[];
  relations: IRRelation[];
}

/** What the diagram draws, what its drawn nodes hold, and what holds those. */
function inScope(model: SemanticModel, view: DiagramView | null): Scope {
  const nodes = model.nodes ?? {};
  const artifacts = model.artifacts ?? {};
  const components = model.components ?? {};
  const drawn = view ? new Set(view.nodes.map((n) => n.elementId).filter(Boolean)) : null;

  const holders = (id: string | undefined): string[] => {
    const chain: string[] = [];
    let at = id;
    while (at && nodes[at] && !chain.includes(at)) {
      chain.push(at);
      at = nodes[at].parentNodeId;
    }
    return chain;
  };
  const included = new Set<string>();
  for (const element of [...Object.values(nodes), ...Object.values(artifacts)]) {
    const chain = [element.id, ...holders(element.parentNodeId)];
    if (!drawn || chain.some((id) => drawn.has(id))) chain.forEach((id) => included.add(id));
  }
  for (const component of Object.values(components)) {
    if (!drawn || drawn.has(component.id)) included.add(component.id);
  }

  return {
    nodes: Object.values(nodes).filter((n) => included.has(n.id)),
    artifacts: Object.values(artifacts).filter((a) => included.has(a.id)),
    components: Object.values(components).filter((c) => included.has(c.id)),
    relations: Object.values(model.relations ?? {}).filter(
      (r) => LINE_KINDS.has(r.kind) && included.has(r.sourceId) && included.has(r.targetId),
    ),
  };
}

/** Every artifact each node has on it, however that was drawn, each once. */
function deploymentsByNode(scope: Scope): Map<string, Set<string>> {
  const onNode = new Map<string, Set<string>>();
  const put = (nodeId: string, artifactId: string) =>
    onNode.set(nodeId, (onNode.get(nodeId) ?? new Set()).add(artifactId));
  const nodeIds = new Set(scope.nodes.map((n) => n.id));
  for (const a of scope.artifacts) {
    if (a.parentNodeId && nodeIds.has(a.parentNodeId)) put(a.parentNodeId, a.id);
  }
  for (const r of scope.relations) {
    if (r.kind === 'DEPLOYMENT' && nodeIds.has(r.targetId)) put(r.targetId, r.sourceId);
  }
  return onNode;
}

function nodeXmi(node: IRNode, scope: Scope, deployments: Map<string, Set<string>>, tag = 'packagedElement'): XmiElement {
  return uml(tag, NODE_CLASS[node.nodeType ?? 'NODE'], node.id, { name: node.name }, [
    ...[...(deployments.get(node.id) ?? [])].map((artifactId) => uml('deployment', 'Deployment', `${node.id}_${artifactId}`,
      { client: [node.id], supplier: [artifactId], deployedArtifact: [artifactId] })),
    ...scope.nodes.filter((n) => n.parentNodeId === node.id).map((n) => nodeXmi(n, scope, deployments, 'nestedNode')),
  ]);
}

function artifactXmi(artifact: IRArtifact, scope: Scope): XmiElement {
  return packaged('Artifact', artifact.id, { name: artifact.name, fileName: artifact.fileName?.trim() },
    scope.relations.filter((r) => r.kind === 'MANIFESTATION' && r.sourceId === artifact.id).map((r) =>
      uml('manifestation', 'Manifestation', r.id,
        { name: r.name, client: [artifact.id], supplier: [r.targetId], utilizedElement: [r.targetId] })));
}

export function buildDeploymentXmi(model: SemanticModel, diagramView: DiagramView | null, diagramName: string): string {
  const scope = inScope(model, diagramView);
  const deployments = deploymentsByNode(scope);
  const nodeIds = new Set(scope.nodes.map((n) => n.id));
  return xmiDocument('DEPLOYMENT_DIAGRAM', model.id, diagramName, [
    ...scope.nodes.filter((n) => !n.parentNodeId || !nodeIds.has(n.parentNodeId)).map((n) => nodeXmi(n, scope, deployments)),
    ...scope.artifacts.map((a) => artifactXmi(a, scope)),
    ...scope.components.map((c) => packaged('Component', c.id, { name: c.name })),
    ...scope.relations.map((r) => {
      if (r.kind === 'ASSOCIATION') return associationXmi(r, 'CommunicationPath');
      return r.kind === 'DEPENDENCY' && lineXmi(r);
    }),
    ...notesXmi(diagramView),
  ]);
}
