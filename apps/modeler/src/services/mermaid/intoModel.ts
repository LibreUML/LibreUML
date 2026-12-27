/**
 * Puts a diagram read from Mermaid into a model. What the model already has is
 * the same element here: a class of that name is used, not copied, and it only
 * gains the members and relations it did not have (ADR-0038).
 */
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { mergeElementsInto } from '../../store/model.store';
import { applyLifelineSubject } from '../../store/modelOps/lifelineSubject';
import { unlinkedCalls } from '../../store/modelOps/operationLink';
import { remapView } from '../../utils/mergeStandaloneModel';
import { classifiersOf, placeElements } from '../placing/placeElements';
import type { MermaidDiagram } from './source';

export interface Placed {
  view: DiagramView;
  /** Classifiers and participants the diagram brought. */
  added: number;
  /** Those that were already in the model. */
  matched: number;
}

function placeClasses(target: SemanticModel, { model, view }: MermaidDiagram): Placed {
  const { ids, matched } = placeElements(target, model);
  return { matched: matched.size, added: classifiersOf(model).length - matched.size, view: remapView(view, ids) };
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
