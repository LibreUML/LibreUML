/** The properties of a state, of a transition and of the machine itself. */
import { useTranslation } from 'react-i18next';
import type { IRRelation, IRStateMachine, IRStateVertex } from '../../../../core/domain/vfs/vfs.types';
import PropsModalShell, { SelectField, TextField } from '../shared/PropsModalShell';
import { TITLE_INPUT, editorFor, useDraft, type FormProps } from '../shared/elementEditor';

function StateForm({ element, id, editing: { closeModals, getOps } }: FormProps<IRStateVertex>) {
  const { t } = useTranslation();
  const [draft, set] = useDraft(() => ({
    name: element.name, entry: element.entry ?? '', doActivity: element.doActivity ?? '', exit: element.exit ?? '',
  }));

  const save = () => {
    getOps().updateStateVertex(id, { ...draft, name: draft.name.trim() || 'State' });
    closeModals();
  };

  return (
    <PropsModalShell
      testId="state-props" kicker={t('stateMachine.state.kicker')} onClose={closeModals} onSave={save}
      title={<input className={TITLE_INPUT} aria-label={t('stateMachine.state.name')} autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} />}
    >
      <TextField label={t('stateMachine.state.entry')} placeholder={t('stateMachine.state.entryHint')} value={draft.entry} onChange={(entry) => set({ entry })} />
      <TextField label={t('stateMachine.state.do')} placeholder={t('stateMachine.state.doHint')} value={draft.doActivity} onChange={(doActivity) => set({ doActivity })} />
      <TextField label={t('stateMachine.state.exit')} placeholder={t('stateMachine.state.exitHint')} value={draft.exit} onChange={(exit) => set({ exit })} />
    </PropsModalShell>
  );
}

function TransitionForm({ element, id, editing: { closeModals, getOps } }: FormProps<IRRelation>) {
  const { t } = useTranslation();
  const [draft, set] = useDraft(() => ({
    trigger: element.trigger ?? '', guard: element.guard ?? '', effect: element.effect ?? '',
  }));

  const save = () => {
    getOps().updateRelation(id, {
      trigger: draft.trigger.trim() || undefined,
      // The brackets are the notation's, not part of the condition.
      guard: draft.guard.trim().replace(/^\[(.*)\]$/, '$1').trim() || undefined,
      effect: draft.effect.trim() || undefined,
    });
    closeModals();
  };

  return (
    <PropsModalShell
      testId="transition-props" kicker={t('stateMachine.transition.kicker')} onClose={closeModals} onSave={save}
      title={<h2 className="text-base font-semibold text-[#e2e8f0]">{t('stateMachine.transition.title')}</h2>}
    >
      <TextField label={t('stateMachine.transition.trigger')} placeholder={t('stateMachine.transition.triggerHint')} autoFocus value={draft.trigger} onChange={(trigger) => set({ trigger })} />
      <TextField label={t('stateMachine.transition.guard')} placeholder={t('stateMachine.transition.guardHint')} value={draft.guard} onChange={(guard) => set({ guard })} />
      <TextField label={t('stateMachine.transition.effect')} placeholder={t('stateMachine.transition.effectHint')} value={draft.effect} onChange={(effect) => set({ effect })} />
    </PropsModalShell>
  );
}

function StateMachineForm({ element, id, editing: { closeModals, getOps, getModel } }: FormProps<IRStateMachine>) {
  const { t } = useTranslation();
  const [draft, set] = useDraft(() => ({
    name: element.name, contextClassifierId: element.contextClassifierId ?? '',
  }));
  const classes = Object.values(getModel()?.classes ?? {}).sort((a, b) => a.name.localeCompare(b.name));

  const save = () => {
    getOps().updateStateMachine(id, {
      name: draft.name.trim() || 'State Machine',
      contextClassifierId: draft.contextClassifierId || undefined,
    });
    closeModals();
  };

  return (
    <PropsModalShell
      testId="state-machine-props" kicker={t('stateMachine.machine.kicker')} onClose={closeModals} onSave={save}
      title={<input className={TITLE_INPUT} aria-label={t('stateMachine.machine.name')} autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} />}
    >
      <SelectField
        label={t('stateMachine.machine.context')}
        value={draft.contextClassifierId}
        onChange={(contextClassifierId) => set({ contextClassifierId })}
        options={[{ value: '', label: t('stateMachine.machine.noContext') }, ...classes.map((c) => ({ value: c.id, label: c.name }))]}
      />
    </PropsModalShell>
  );
}

const StatePropsModal = editorFor<IRStateVertex>('state-props', (m, id) => m?.stateVertices?.[id] ?? null, StateForm);
const TransitionPropsModal = editorFor<IRRelation>('transition-props', (m, id) => m?.relations?.[id] ?? null, TransitionForm);
const StateMachinePropsModal = editorFor<IRStateMachine>('state-machine-props', (m, id) => m?.stateMachines?.[id] ?? null, StateMachineForm);

export default function StateMachineModals() {
  return (
    <>
      <StatePropsModal />
      <TransitionPropsModal />
      <StateMachinePropsModal />
    </>
  );
}
