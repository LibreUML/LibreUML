/** The state machines of a file. */
import type { IRStateVertex, StateVertexKind } from '../../../core/domain/vfs/vfs.types';
import { named, relate, type Reading } from './reading';

const PSEUDOSTATES: Record<string, StateVertexKind> = {
  initial: 'INITIAL', choice: 'CHOICE', junction: 'JUNCTION', fork: 'FORK', join: 'JOIN',
  shallowHistory: 'SHALLOW_HISTORY', deepHistory: 'DEEP_HISTORY', terminate: 'TERMINATE',
};

const behaviour = ({ file }: Reading, el: Element, tag: string) => file.text(file.take(file.children(el, tag)[0]));

/** What a trigger waits for, by the name of the event or of what the event carries. */
function triggerOf({ file }: Reading, trigger: Element): string {
  file.take(trigger);
  const event = file.get(file.ref(trigger, 'event'));
  const carried = event && file.get(file.ref(event, 'signal') ?? file.ref(event, 'operation'));
  if (carried && file.typeOf(carried) === 'Signal') file.take(carried);
  return trigger.getAttribute('name') || carried?.getAttribute('name') || event?.getAttribute('name') || '';
}

function readTransition(reading: Reading, el: Element): void {
  const { file } = reading;
  const guard = file.children(el, 'guard')[0] ?? file.get(file.ref(el, 'guard'));
  relate(reading, el, 'TRANSITION', file.ref(el, 'source'), file.ref(el, 'target'), {
    trigger: file.children(el, 'trigger').map((t) => triggerOf(reading, t)).filter(Boolean).join(', '),
    guard: guard && file.text(file.children(guard, 'specification')[0]),
    effect: behaviour(reading, el, 'effect'),
  });
}

export function readStateMachines(reading: Reading): void {
  const { file, model } = reading;
  for (const el of file.roots.flatMap((root) => file.within(root)).filter((e) => file.typeOf(e) === 'StateMachine')) {
    const machine = named(reading, el);
    const context = file.idOf(el.parentElement!);
    const vertices: Record<string, IRStateVertex> = {};
    const visit = (owner: Element, parentStateId?: string) => {
      for (const vertex of file.children(owner, 'region').flatMap((region) => file.children(region, 'subvertex'))) {
        const type = file.typeOf(vertex);
        // The kind that is not said is the default one.
        const vertexType: StateVertexKind | undefined = type === 'State' ? 'STATE' : type === 'FinalState' ? 'FINAL'
          : PSEUDOSTATES[vertex.getAttribute('kind') ?? 'initial'];
        if (!vertexType) continue;
        const base = named(reading, vertex);
        const [entry, doActivity, exit] = ['entry', 'doActivity', 'exit'].map((tag) => behaviour(reading, vertex, tag));
        vertices[base.id] = {
          ...base, kind: 'STATE_VERTEX', vertexType, stateMachineId: machine.id, ...(parentStateId ? { parentStateId } : {}),
          ...(entry ? { entry } : {}), ...(doActivity ? { doActivity } : {}), ...(exit ? { exit } : {}),
        };
        visit(vertex, base.id);
      }
    };
    visit(el);
    if (Object.keys(vertices).length === 0) continue;
    (model.stateMachines ??= {})[machine.id] = {
      ...machine, kind: 'STATE_MACHINE', ...(model.classes[context] ? { contextClassifierId: context } : {}),
    };
    model.stateVertices = { ...model.stateVertices, ...vertices };
    file.within(el).filter((e) => e.localName === 'transition').forEach((t) => readTransition(reading, t));
  }
}
