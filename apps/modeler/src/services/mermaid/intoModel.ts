/**
 * Puts a diagram read from Mermaid into a model. What the model already has is
 * the same element here: a class of that name is used, not copied, and it only
 * gains the members and relations it did not have (ADR-0038).
 */
import type { DiagramView, IRClass, IREnum, IRInterface, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { mergeElementsInto } from '../../store/model.store';
import { applyLifelineSubject } from '../../store/modelOps/lifelineSubject';
import { unlinkedCalls } from '../../store/modelOps/operationLink';
import type { MermaidDiagram } from './source';

export interface Placed {
  view: DiagramView;
  /** Classifiers and participants the diagram brought. */
  added: number;
  /** Those that were already in the model. */
  matched: number;
}

type Classifier = IRClass | IRInterface | IREnum;

const classifiers = (model: SemanticModel): Classifier[] =>
  [...Object.values(model.classes), ...Object.values(model.interfaces), ...Object.values(model.enums)];

const members = (c: Classifier): number => (c.kind === 'ENUM' ? c.literals.length : (c.attributeIds?.length ?? 0) + c.operationIds.length);

/** The one classifier of the model this one is, if there is no doubt about it. */
function sameClassifier(existing: Classifier[], incoming: Classifier): Classifier | undefined {
  const found = existing.filter((c) => c.name === incoming.name
    && (!c.packageName || !incoming.packageName || c.packageName === incoming.packageName)
    // An enum cannot take the members of a class, nor the other way round.
    && ((c.kind === 'ENUM') === (incoming.kind === 'ENUM') || members(incoming) === 0));
  const exact = found.filter((c) => c.packageName === incoming.packageName);
  if (found.length === 1) return found[0];
  return exact.length === 1 ? exact[0] : undefined;
}

function addMissingMembers(target: SemanticModel, own: Classifier, from: SemanticModel, incoming: Classifier): void {
  if (own.kind === 'ENUM') {
    if (incoming.kind !== 'ENUM') return;
    const names = new Set(own.literals.map((l) => l.name));
    own.literals.push(...incoming.literals.filter((l) => !names.has(l.name)));
    return;
  }
  if (incoming.kind === 'ENUM') return;
  const attributes = new Set((own.attributeIds ??= []).map((id) => target.attributes[id]?.name));
  for (const id of incoming.attributeIds ?? []) {
    if (attributes.has(from.attributes[id].name)) continue;
    target.attributes[id] = from.attributes[id];
    own.attributeIds.push(id);
  }
  const signature = (model: SemanticModel, id: string) => {
    const operation = model.operations[id];
    return operation && `${operation.name}/${operation.parameters.length}`;
  };
  const operations = new Set(own.operationIds.map((id) => signature(target, id)));
  for (const id of incoming.operationIds) {
    if (operations.has(signature(from, id))) continue;
    target.operations[id] = from.operations[id];
    own.operationIds.push(id);
  }
}

function placeClasses(target: SemanticModel, { model, view }: MermaidDiagram): Placed {
  const existing = classifiers(target);
  /** Element or relation of the diagram → the one of the model that it is. */
  const same = new Map<string, string>();
  let added = 0;
  for (const incoming of classifiers(model)) {
    const own = sameClassifier(existing, incoming);
    if (own) {
      same.set(incoming.id, own.id);
      addMissingMembers(target, own, model, incoming);
      continue;
    }
    added += 1;
    const pick = <T,>(ids: string[], from: Record<string, T>) => Object.fromEntries(ids.map((id) => [id, from[id]]));
    const collection = incoming.kind === 'CLASS' ? 'classes' : incoming.kind === 'INTERFACE' ? 'interfaces' : 'enums';
    mergeElementsInto(target, {
      [collection]: { [incoming.id]: incoming },
      ...(incoming.kind === 'ENUM' ? {} : {
        attributes: pick(incoming.attributeIds ?? [], model.attributes), operations: pick(incoming.operationIds, model.operations),
      }),
    }, incoming.packageName ? [incoming.packageName] : []);
  }

  const idOf = (id: string) => same.get(id) ?? id;
  const drawn = new Set<string>();
  for (const relation of Object.values(model.relations)) {
    const [sourceId, targetId] = [idOf(relation.sourceId), idOf(relation.targetId)];
    const own = Object.values(target.relations).find((r) => !drawn.has(r.id) && r.kind === relation.kind
      && r.sourceId === sourceId && r.targetId === targetId && (r.name ?? '') === (relation.name ?? ''));
    if (own) same.set(relation.id, own.id);
    else {
      target.relations[relation.id] = {
        ...relation, sourceId, targetId,
        ...(relation.sourceEnd ? { sourceEnd: { ...relation.sourceEnd, elementId: sourceId } } : {}),
        ...(relation.targetEnd ? { targetEnd: { ...relation.targetEnd, elementId: targetId } } : {}),
      };
    }
    // Two equal lines in the text stay two lines.
    drawn.add(own?.id ?? relation.id);
  }
  return {
    added, matched: classifiers(model).length - added,
    view: {
      ...view,
      nodes: view.nodes.map((n) => ({ ...n, elementId: idOf(n.elementId) })),
      edges: view.edges.map((e) => ({ ...e, relationId: idOf(e.relationId) })),
    },
  };
}

/** The class, interface, actor or object a participant is called after, if only one is. */
function subjectNamed(model: SemanticModel, name: string, actor: boolean): string | undefined {
  const named = (elements: Record<string, { id: string; name: string }> | undefined) =>
    Object.values(elements ?? {}).filter((e) => e.name === name).map((e) => e.id);
  const pools = actor
    ? [named(model.actors)]
    : [[...named(model.classes), ...named(model.interfaces)], named(model.objectInstances), named(model.actors)];
  const found = pools.find((ids) => ids.length > 0);
  return found?.length === 1 ? found[0] : undefined;
}

function placeSequence(target: SemanticModel, { model, view }: MermaidDiagram): Placed {
  const { lifelines, messages, activations, interactionFragments } = model;
  mergeElementsInto(target, { lifelines, messages, activations, interactionFragments });
  let matched = 0;
  for (const { id, name, participantKind } of Object.values(lifelines ?? {})) {
    const subject = subjectNamed(target, name, participantKind === 'ACTOR');
    if (subject) {
      applyLifelineSubject(target, id, subject);
      matched += 1;
    } else if (participantKind === 'ACTOR') {
      // An actor is somebody of the project, not just a name on this drawing.
      const actorId = crypto.randomUUID();
      target.actors[actorId] = { id: actorId, kind: 'ACTOR', name };
      applyLifelineSubject(target, id, actorId);
    }
  }
  for (const { messageId, operationId } of unlinkedCalls(target, view)) target.messages![messageId].operationId = operationId;
  return { view, matched, added: Object.keys(lifelines ?? {}).length - matched };
}

/** Call inside one commit; the model is changed in place. */
export function placeInModel(target: SemanticModel, diagram: MermaidDiagram): Placed {
  return diagram.type === 'CLASS_DIAGRAM' ? placeClasses(target, diagram) : placeSequence(target, diagram);
}
