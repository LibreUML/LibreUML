import { describe, it, expect } from 'vitest';
import i18n from '../../../i18n/config';
import { stateMachineDiagramValidator as validator } from '../state-machine-diagram.validator';
import { formatTransitionLabel } from '../../../canvas/edges/transitionLabel';
import { stateBehaviourLines } from '../../../features/diagram/hooks/controllers/stateMachineDiagramNodes';
import type { IRStateVertex, SemanticModel, StateVertexKind } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';

/** A machine from `id: kind` pairs and `[from, to, trigger?, guard?]` transitions. */
function machine(
  vertices: Record<string, StateVertexKind | [StateVertexKind, string]>,
  transitions: Array<[string, string, string?, string?]>,
) {
  const model = {
    stateVertices: Object.fromEntries(Object.entries(vertices).map(([id, spec]) => {
      const [vertexType, parentStateId] = Array.isArray(spec) ? spec : [spec, undefined];
      const name = vertexType === 'STATE' ? id : '';
      return [id, { id, name, kind: 'STATE_VERTEX', vertexType, stateMachineId: 'm', parentStateId }];
    })),
    relations: Object.fromEntries(transitions.map(([sourceId, targetId, trigger, guard], i) =>
      [`t${i}`, { id: `t${i}`, kind: 'TRANSITION', sourceId, targetId, trigger, guard }])),
  } as unknown as SemanticModel;
  return validator.validateMachine('m', model);
}

const sorted = (result: ReturnType<typeof machine>) => ({
  errors: [...(result.errors ?? [])].sort(),
  warnings: [...(result.warnings ?? [])].sort(),
});
/** The wording of a rule, checked to exist. */
const key = (k: string, values?: Record<string, unknown>) => {
  const full = `stateMachine.validation.${k}`;
  expect(i18n.exists(full)).toBe(true);
  return i18n.t(full, values) as string;
};

describe('state machine rules', () => {
  it('has nothing to say about a sound machine', () => {
    expect(sorted(machine(
      { start: 'INITIAL', open: 'STATE', paid: 'STATE', end: 'FINAL' },
      [['start', 'open'], ['open', 'paid', 'pay'], ['paid', 'end']],
    ))).toEqual({ errors: [], warnings: [] });
  });

  it('asks for a start, and refuses two or one that branches', () => {
    expect(machine({ a: 'STATE' }, []).warnings).toContain(key('noInitial'));
    expect(machine({ i: 'INITIAL', j: 'INITIAL', a: 'STATE' }, [['i', 'a'], ['j', 'a']]).errors).toContain(key('severalInitials'));
    expect(machine({ i: 'INITIAL', a: 'STATE', b: 'STATE' }, [['i', 'a'], ['i', 'b']]).errors).toContain(key('initialBranches'));
    expect(machine({ i: 'INITIAL' }, []).warnings).toContain(key('initialUnconnected'));
    expect(machine({ i: 'INITIAL', a: 'STATE' }, [['i', 'a', 'go']]).warnings).toContain(key('initialConditioned'));
  });

  it('allows one initial in each composite state', () => {
    const result = machine(
      { i: 'INITIAL', outer: 'STATE', j: ['INITIAL', 'outer'], inner: ['STATE', 'outer'] },
      [['i', 'outer'], ['j', 'inner']],
    );
    expect(sorted(result)).toEqual({ errors: [], warnings: [] });
  });

  it('warns about a choice with one way out and a fork or join of the wrong shape', () => {
    const shape = (kind: StateVertexKind) =>
      machine({ i: 'INITIAL', a: 'STATE', x: kind, b: 'STATE' }, [['i', 'a'], ['a', 'x'], ['x', 'b']]).warnings;
    expect(shape('CHOICE')).toContain(key('oneWayBranch', { name: i18n.t('stateMachine.validation.kind.CHOICE') }));
    expect(shape('FORK')).toContain(key('forkShape'));
    expect(shape('JOIN')).toContain(key('joinShape'));
  });

  it('warns when two unguarded ways out wait for the same event', () => {
    const out = (guard?: string) => machine(
      { i: 'INITIAL', a: 'STATE', b: 'STATE', c: 'STATE' },
      [['i', 'a'], ['a', 'b', 'pay'], ['a', 'c', 'pay', guard]],
    ).warnings;
    expect(out()).toContain(key('ambiguousTrigger', { name: 'a' }));
    expect(out('late')).not.toContain(key('ambiguousTrigger', { name: 'a' }));
  });

  it('warns about a state nothing leads to, counting the ways through composite states', () => {
    expect(machine({ i: 'INITIAL', a: 'STATE', island: 'STATE' }, [['i', 'a']]).warnings).toEqual([key('unreachable', { name: 'island' })]);
    // Entering the inside of a composite enters it, and its own way out then applies.
    expect(machine(
      { i: 'INITIAL', outer: 'STATE', inner: ['STATE', 'outer'], next: 'STATE' },
      [['i', 'inner'], ['outer', 'next']],
    ).warnings).toEqual([]);
  });

  it('says a history outside a composite state means nothing', () => {
    expect(machine({ h: 'SHALLOW_HISTORY' }, []).warnings).toContain(key('historyOutside'));
  });

  it('refuses a transition out of the end or into the start', () => {
    const node = (type: string) => ({ type, name: 'x' }) as unknown as DomainNode;
    expect(validator.validateConnection(node('SM_STATE'), node('SM_FINAL'), 'TRANSITION').isValid).toBe(true);
    expect(validator.validateConnection(node('SM_FINAL'), node('SM_STATE'), 'TRANSITION').errors).toEqual([key('leavesEnd')]);
    expect(validator.validateConnection(node('SM_STATE'), node('SM_INITIAL'), 'TRANSITION').errors).toEqual([key('entersStart')]);
    expect(validator.validateConnection(node('CLASS'), node('SM_STATE'), 'TRANSITION').isValid).toBe(false);
  });
});

describe('what is written on the diagram', () => {
  it('reads trigger [guard] / effect, with whatever there is', () => {
    expect(formatTransitionLabel('pay', 'total > 0', 'log()')).toBe('pay [total > 0] / log()');
    expect(formatTransitionLabel(undefined, 'ok', undefined)).toBe('[ok]');
    expect(formatTransitionLabel(' ', undefined, 'log()')).toBe('/ log()');
    expect(formatTransitionLabel(undefined, undefined, undefined)).toBeUndefined();
  });

  it('lists a state\'s behaviours in the order they run', () => {
    expect(stateBehaviourLines({ exit: 'c()', entry: 'a()', doActivity: 'b()' } as IRStateVertex))
      .toEqual(['entry / a()', 'do / b()', 'exit / c()']);
  });
});
