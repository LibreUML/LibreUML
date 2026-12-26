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
import { esc, xmiId, xmiHeader, xmiFooter, downloadXml } from './xmi/xmiHelpers';

const NODE_CLASS: Record<DeploymentNodeKind, string> = {
  NODE: 'uml:Node',
  DEVICE: 'uml:Device',
  EXECUTION_ENVIRONMENT: 'uml:ExecutionEnvironment',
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

const named = (name: string | undefined) => (name ? ` name="${esc(name)}"` : '');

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

function nodeXml(
  node: IRNode,
  scope: Scope,
  deployments: Map<string, Set<string>>,
  tag: string,
  indent: string,
): string[] {
  const id = xmiId(node.id);
  const body: string[] = [];
  for (const child of scope.nodes.filter((n) => n.parentNodeId === node.id)) {
    body.push(...nodeXml(child, scope, deployments, 'nestedNode', `${indent}  `));
  }
  for (const artifactId of deployments.get(node.id) ?? []) {
    body.push(
      `${indent}  <deployment xmi:type="uml:Deployment" xmi:id="${id}_${xmiId(artifactId)}" deployedArtifact="${xmiId(artifactId)}" location="${id}"/>`,
    );
  }
  const head = `${indent}<${tag} xmi:type="${NODE_CLASS[node.nodeType ?? 'NODE']}" xmi:id="${id}"${named(node.name)}`;
  return body.length === 0 ? [`${head}/>`] : [`${head}>`, ...body, `${indent}</${tag}>`];
}

function artifactXml(artifact: IRArtifact, scope: Scope): string[] {
  const id = xmiId(artifact.id);
  const file = artifact.fileName?.trim();
  const head = `  <packagedElement xmi:type="uml:Artifact" xmi:id="${id}"${named(artifact.name)}${file ? ` fileName="${esc(file)}"` : ''}`;
  const manifests = scope.relations.filter((r) => r.kind === 'MANIFESTATION' && r.sourceId === artifact.id);
  if (manifests.length === 0) return [`${head}/>`];
  return [
    `${head}>`,
    ...manifests.map((r) => {
      const component = xmiId(r.targetId);
      return `    <manifestation xmi:type="uml:Manifestation" xmi:id="${xmiId(r.id)}"${named(r.name)} client="${id}" supplier="${component}" utilizedElement="${component}"/>`;
    }),
    `  </packagedElement>`,
  ];
}

function lineXml(line: IRRelation): string[] {
  const id = xmiId(line.id);
  const source = xmiId(line.sourceId);
  const target = xmiId(line.targetId);
  if (line.kind === 'DEPENDENCY') {
    return [`  <packagedElement xmi:type="uml:Dependency" xmi:id="${id}"${named(line.name)} client="${source}" supplier="${target}"/>`];
  }
  return [
    `  <packagedElement xmi:type="uml:CommunicationPath" xmi:id="${id}"${named(line.name)} memberEnd="${id}_source ${id}_target">`,
    `    <ownedEnd xmi:type="uml:Property" xmi:id="${id}_source" type="${source}" association="${id}"/>`,
    `    <ownedEnd xmi:type="uml:Property" xmi:id="${id}_target" type="${target}" association="${id}"/>`,
    `  </packagedElement>`,
  ];
}

export function buildDeploymentXmi(
  model: SemanticModel,
  diagramView: DiagramView | null,
  diagramName: string,
): string {
  const scope = inScope(model, diagramView);
  const deployments = deploymentsByNode(scope);
  const lines = xmiHeader(model.id, diagramName);

  const nodeIds = new Set(scope.nodes.map((n) => n.id));
  for (const node of scope.nodes.filter((n) => !n.parentNodeId || !nodeIds.has(n.parentNodeId))) {
    lines.push(...nodeXml(node, scope, deployments, 'packagedElement', '  '));
  }
  for (const artifact of scope.artifacts) lines.push(...artifactXml(artifact, scope));
  for (const component of scope.components) {
    lines.push(`  <packagedElement xmi:type="uml:Component" xmi:id="${xmiId(component.id)}"${named(component.name)}/>`);
  }
  for (const line of scope.relations) {
    if (line.kind === 'ASSOCIATION' || line.kind === 'DEPENDENCY') lines.push(...lineXml(line));
  }

  lines.push(...xmiFooter());
  return lines.join('\n');
}

export function downloadDeploymentXmi(
  model: SemanticModel,
  diagramView: DiagramView | null,
  diagramName: string,
): void {
  downloadXml(buildDeploymentXmi(model, diagramView, diagramName), diagramName);
}
