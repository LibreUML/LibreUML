/** Everything a UML file says that this model can hold, and which diagrams that makes. */
import type { DiagramType, SemanticModel } from '../../../core/domain/vfs/vfs.types';
import { emptyModel } from '../../../store/emptyModel';
import { readActivities } from './activities';
import { readMembers } from './classifiers';
import { XmiFile } from './document';
import { readDeployments, readElements, readObjects } from './elements';
import { interactionKey, readInteractions } from './interactions';
import { readLines } from './lines';
import type { Reading } from './reading';
import { readStateMachines } from './stateMachines';

/** One diagram to make: a file has no drawing, only what is in it. */
export interface ReadDiagram {
  type: DiagramType;
  name: string;
  elementIds: string[];
  notes: { text: string; about: string[] }[];
  /** For a sequence, how other diagrams of the file refer to it. */
  key?: string;
}

export interface XmiContents {
  name: string;
  model: SemanticModel;
  diagrams: ReadDiagram[];
  /** What each use case, actor and module is drawn in. */
  drawnIn: Map<string, string>;
  /** Kinds of element that were left out, with how many. */
  unread: Map<string, number>;
}

const keys = (all: Record<string, unknown> | undefined) => Object.keys(all ?? {});

function diagramsOf({ file, model }: Reading): ReadDiagram[] {
  const found: ReadDiagram[] = [];
  const add = (type: DiagramType, name: string, elementIds: string[], key?: string) => {
    if (elementIds.length > 0) found.push({ type, name, elementIds, notes: [], ...(key ? { key } : {}) });
  };
  const nameOf = (id: string) => file.get(id)?.getAttribute('name') ?? '';

  for (const el of file.roots.flatMap((root) => file.within(root)).filter((e) => file.typeOf(e) === 'Interaction')) {
    const lifelines = file.children(el, 'lifeline').map((l) => file.idOf(l));
    add('SEQUENCE_DIAGRAM', nameOf(file.idOf(el)), lifelines, interactionKey(file.idOf(el)));
  }
  for (const id of keys(model.stateMachines)) {
    add('STATE_MACHINE_DIAGRAM', nameOf(id), Object.values(model.stateVertices ?? {}).filter((v) => v.stateMachineId === id).map((v) => v.id));
  }
  for (const id of keys(model.activities)) {
    add('ACTIVITY_DIAGRAM', nameOf(id), [
      ...Object.values(model.activityPartitions ?? {}).filter((p) => p.activityId === id).map((p) => p.id),
      ...Object.values(model.activityNodes).filter((n) => n.activityId === id).map((n) => n.id),
    ]);
  }
  add('USE_CASE_DIAGRAM', '', [...keys(model.systemBoundaries), ...keys(model.ucModules), ...keys(model.actors), ...keys(model.useCases)]);
  add('DOMAIN_MODEL_DIAGRAM', '', keys(model.domainEntities));

  const lines = Object.values(model.relations);
  if (keys(model.nodes).length + keys(model.artifacts).length > 0) {
    const deployed = new Set(lines.filter((r) => model.artifacts[r.sourceId] || model.nodes[r.sourceId]).map((r) => r.targetId));
    add('DEPLOYMENT_DIAGRAM', '', [...keys(model.nodes), ...keys(model.artifacts), ...keys(model.components).filter((id) => file.ownVersion || deployed.has(id))]);
  }
  if (keys(model.components).length > 0) {
    const joined = new Set(lines.filter((r) => model.components[r.sourceId]).map((r) => r.targetId));
    add('COMPONENT_DIAGRAM', '', [...keys(model.components), ...keys(model.interfaces).filter((id) => file.ownVersion || joined.has(id))]);
  }
  add('OBJECT_DIAGRAM', '', keys(model.objectInstances));

  const classifiers = [...keys(model.classes), ...keys(model.interfaces), ...keys(model.enums)];
  /** A package is drawn if it has lines or if nothing else would show it is there. */
  const paths = [...Object.values(model.classes), ...Object.values(model.interfaces), ...Object.values(model.enums)].map((c) => c.packageName ?? '');
  const packages = Object.values(model.packages).filter((p) => classifiers.length === 0 || lines.some((r) => r.sourceId === p.id || r.targetId === p.id)
    || ![...paths, ...Object.values(model.packages).filter((o) => o !== p).map((o) => o.name)].some((path) => path === p.name || path.startsWith(`${p.name}.`)));
  if (classifiers.length === 0) add('PACKAGE_DIAGRAM', '', packages.map((p) => p.id));
  else add('CLASS_DIAGRAM', '', [...packages.map((p) => p.id), ...classifiers]);
  return found;
}

/** The comments that are not the documentation of something, each on the diagram that draws what it is about. */
function placeNotes({ file }: Reading, diagrams: ReadDiagram[]): void {
  for (const el of file.roots.flatMap((root) => file.within(root)).filter((e) => e.localName === 'ownedComment')) {
    const about = file.refs(el, 'annotatedElement');
    const parent = el.parentElement!;
    const text = file.text(el);
    if (!text || about.includes(file.idOf(parent)) || file.typeOf(parent).endsWith('Fragment')) continue;
    const home = diagrams.find((d) => about.some((id) => d.elementIds.includes(id))) ?? diagrams[0];
    home?.notes.push({ text, about: about.filter((id) => home.elementIds.includes(id)) });
  }
}

export function readXmi(text: string, prefix?: string): XmiContents {
  const file = new XmiFile(text, prefix);
  const reading: Reading = { file, model: emptyModel('xmi'), drawnIn: new Map() };
  // Each step points at what the ones before it have read.
  readElements(reading);
  readMembers(reading);
  readDeployments(reading);
  readObjects(reading);
  readStateMachines(reading);
  readActivities(reading);
  readInteractions(reading);
  readLines(reading);

  const all = diagramsOf(reading);
  // LibreUML writes one diagram to a file; the rest is what that diagram points at.
  const diagrams = file.ownVersion ? all.filter((d) => !file.diagramType || d.type === file.diagramType).slice(0, 1) : all;
  placeNotes(reading, diagrams);
  return { name: file.name, model: reading.model, diagrams, drawnIn: reading.drawnIn, unread: file.unread() };
}
