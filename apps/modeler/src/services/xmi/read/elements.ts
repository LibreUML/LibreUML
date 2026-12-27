/** What a file has in its packages: classifiers, cases, components, nodes and objects. */
import { cleanPath, joinPath } from '../../../core/domain/vfs/packages';
import type { DeploymentNodeKind } from '../../../core/domain/vfs/vfs.types';
import { CLASSIFIERS, readClassifier } from './classifiers';
import { named, type Reading } from './reading';

const NODES: Record<string, DeploymentNodeKind> = { Node: 'NODE', Device: 'DEVICE', ExecutionEnvironment: 'EXECUTION_ENVIRONMENT' };
const FOLDERS = new Set(['Package', 'Model', 'Collaboration']);

/** Where in the file something is: what it is inside of, by kind. */
interface Place { path: string; component?: string; node?: string; subject?: string }

/**
 * The classes of a domain model are its concepts, except those in the package
 * the exporter puts beside them for the classes that implement them.
 */
const isDesign = (id: string) => id.includes('design_');

export function readElements(reading: Reading): void {
  const { file, model, drawnIn } = reading;
  const everything = file.roots.flatMap((root) => file.within(root));
  const cases = everything.filter((el) => file.typeOf(el) === 'UseCase');
  const domain = file.diagramType === 'DOMAIN_MODEL_DIAGRAM';

  // What a use case is about is the system around it.
  const subjects = new Set(cases.flatMap((el) => file.refs(el, 'subject')));
  for (const el of everything) if (file.refs(el, 'useCase').length > 0) subjects.add(file.idOf(el));
  const isSystem = (el: Element) => file.typeOf(el) === 'Component' && subjects.has(file.idOf(el));

  /** Packages of cases are modules; a single one around them all only names the file. */
  const isParticipant = (el: Element) => ['UseCase', 'Actor'].includes(file.typeOf(el)) || isSystem(el);
  const holding = everything.filter((el) => file.typeOf(el) === 'Package' && file.children(el).some(isParticipant));
  const isModule = (el: Element) => holding.includes(el) && (holding.length > 1 || !!file.ownVersion);
  const oldBoundary = (el: Element) => file.ownVersion === '1.0' && file.typeOf(el) === 'Package' && cases.length > 0 && file.children(el).length === 0;

  const visit = (el: Element, at: Place): void => {
    const type = file.typeOf(el);
    const inside = (next: Partial<Place>) => file.children(el).forEach((child) => visit(child, { ...at, ...next }));
    if (el.localName === 'ownedParameteredElement') return;

    if (oldBoundary(el) || isSystem(el)) {
      const system = named(reading, el);
      (model.systemBoundaries ??= {})[system.id] = { ...system, kind: 'SYSTEM_BOUNDARY' };
      for (const id of file.refs(el, 'useCase')) drawnIn.set(id, system.id);
      if (at.subject) drawnIn.set(system.id, at.subject);
      inside({ subject: system.id });
    } else if (isModule(el)) {
      const module = named(reading, el);
      (model.ucModules ??= {})[module.id] = { ...module, kind: 'UC_MODULE' };
      if (at.subject) drawnIn.set(module.id, at.subject);
      inside({ subject: module.id });
    } else if (FOLDERS.has(type)) {
      // A library of types that comes with the file is not a part of the system.
      const held = file.within(el);
      if (type === 'Package' && held.length > 0 && held.every((e) => ['PrimitiveType', 'Package'].includes(file.typeOf(e)))
        && held.some((e) => file.typeOf(e) === 'PrimitiveType')) {
        [el, ...held].forEach((e) => file.take(e));
        return;
      }
      if (type !== 'Package' || (domain && isDesign(file.idOf(el)))) { file.take(el); inside({}); return; }
      const folder = named(reading, el);
      const path = joinPath(at.path, cleanPath(folder.name) || 'package');
      model.packages[folder.id] = { ...folder, kind: 'PACKAGE', name: path };
      inside({ path });
    } else if (type === 'Class' && domain && !isDesign(file.idOf(el.parentElement!))) {
      const attributeIds = file.children(el, 'ownedAttribute').filter((a) => file.refs(a, 'association').length === 0).map((a) => {
        const attribute = named(reading, a);
        const type = file.typeName(a);
        (model.domainAttributes ??= {})[attribute.id] = {
          id: attribute.id, name: attribute.name, kind: 'DOMAIN_ATTRIBUTE',
          ...(type ? { type: `${type.name}${/\*$/.test(file.multiplicity(a) ?? '') ? '[]' : ''}` } : {}),
          ...(type?.id && file.typeOf(file.get(type.id)!) === 'Class' ? { typeRefs: { [type.name]: type.id } } : {}),
        };
        return attribute.id;
      });
      const concept = named(reading, el);
      (model.domainEntities ??= {})[concept.id] = { ...concept, kind: 'DOMAIN_ENTITY', attributeIds };
    } else if (CLASSIFIERS.has(type)) {
      readClassifier(reading, el, at.path);
      inside({ subject: subjects.has(file.idOf(el)) ? at.subject : undefined });
    } else if (type === 'Actor') {
      const actor = named(reading, el);
      model.actors[actor.id] = { ...actor, kind: 'ACTOR', ...(file.flag(el, 'isAbstract') ? { isAbstract: true } : {}) };
      if (at.subject) drawnIn.set(actor.id, at.subject);
    } else if (type === 'UseCase') {
      const useCase = named(reading, el);
      const points = file.children(el, 'extensionPoint').map((p) => file.take(p).getAttribute('name') ?? '').filter(Boolean);
      model.useCases[useCase.id] = {
        ...useCase, kind: 'USECASE', ...(file.flag(el, 'isAbstract') ? { isAbstract: true } : {}),
        ...(points.length > 0 ? { extensionPoints: points } : {}),
      };
      const system = file.refs(el, 'subject').find((id) => file.get(id) && isSystem(file.get(id)!));
      if (system ?? at.subject) drawnIn.set(useCase.id, (system ?? at.subject)!);
      inside({});
    } else if (type === 'Component') {
      const component = named(reading, el);
      model.components[component.id] = {
        ...component, kind: 'COMPONENT', providedInterfaces: [], requiredInterfaces: [],
        ...(at.component ? { parentComponentId: at.component } : {}),
      };
      inside({ component: component.id });
    } else if (NODES[type]) {
      const node = named(reading, el);
      model.nodes[node.id] = {
        ...node, kind: 'NODE', nodeType: NODES[type], deployedComponents: [], ...(at.node ? { parentNodeId: at.node } : {}),
      };
      inside({ node: node.id });
    } else if (type === 'Artifact') {
      const fileName = el.getAttribute('fileName')?.trim();
      const artifact = named(reading, el);
      model.artifacts[artifact.id] = { ...artifact, kind: 'ARTIFACT', ...(fileName ? { fileName } : {}) };
      inside({});
    } else if (type === 'InstanceSpecification') {
      const classifier = file.get(file.ref(el, 'classifier'));
      // An instance of an association is a link, read when both of its objects are.
      if (file.typeOf(classifier) === 'Association') return;
      const object = named(reading, el);
      model.objectInstances[object.id] = {
        ...object, kind: 'OBJECT_INSTANCE', slots: {}, ...(classifier ? { classifierId: file.idOf(classifier) } : {}),
      };
    } else if (!type || el.localName === 'packagedElement') {
      if (!type) inside({});
    }
  };
  file.roots.forEach((root) => file.children(root).forEach((el) => visit(el, { path: '' })));
}

/** Values and links of the objects. Call it when the classes have their members. */
export function readObjects({ file, model }: Reading): void {
  const instances = file.roots.flatMap((root) => file.within(root)).filter((el) => file.typeOf(el) === 'InstanceSpecification');
  for (const el of instances) {
    const slots = file.children(el, 'slot').map((slot) => ({
      feature: file.ref(file.take(slot), 'definingFeature'), value: file.children(slot, 'value')[0],
    }));
    const object = model.objectInstances[file.idOf(el)];
    if (object) {
      if (object.classifierId && !model.classes[object.classifierId]) delete object.classifierId;
      for (const { feature, value } of slots) if (feature && model.attributes[feature]) object.slots[feature] = file.text(value);
      continue;
    }
    const [sourceId, targetId] = slots.map(({ value }) => (value ? file.ref(value, 'instance') : undefined));
    if (!sourceId || !targetId || !model.objectInstances[sourceId] || !model.objectInstances[targetId]) continue;
    const id = file.idOf(file.take(el));
    const name = el.getAttribute('name');
    model.relations[id] = { id, kind: 'ASSOCIATION', sourceId, targetId, ...(name ? { name } : {}) };
  }
}

/** An artifact runs on the first node that says so, and is joined by a line to any other. */
export function readDeployments({ file, model }: Reading): void {
  for (const el of file.roots.flatMap((root) => file.within(root)).filter((e) => file.typeOf(e) === 'Deployment')) {
    const nodeId = [file.ref(el, 'location'), file.idOf(el.parentElement!), ...file.refs(el, 'client')].find((id) => id && model.nodes[id]);
    const artifactIds = [...file.refs(el, 'deployedArtifact'), ...file.refs(el, 'supplier')].filter((id) => model.artifacts[id]);
    if (!nodeId || artifactIds.length === 0) continue;
    file.take(el);
    for (const artifactId of new Set(artifactIds)) {
      const artifact = model.artifacts[artifactId];
      if (!artifact.parentNodeId) { artifact.parentNodeId = nodeId; continue; }
      const id = `${file.idOf(el)}_line_${Object.keys(model.relations).length}`;
      model.relations[id] = { id, kind: 'DEPLOYMENT', sourceId: artifactId, targetId: nodeId };
    }
  }
}
