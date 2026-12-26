import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, GripVertical, Settings2, Trash2 } from 'lucide-react';
import { useUiStore } from '../../../../store/uiStore';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useModelStore } from '../../../../store/model.store';
import { archModelOf } from '../../../../store/architectureModelOps';
import { isSubstantiated } from '../../../../core/architecture';
import type { ArchStep } from '../../../../core/architecture';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import {
  addScenarioStep,
  createStepRelation,
  editScenarioStep,
  moveScenarioStep,
  removeScenarioStep,
} from '../../hooks/controllers/architectureScenarios';
import { useResetOn } from '../../../../hooks/useResetOn';

const FIELD =
  'w-full min-w-0 px-2 py-1 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-xs focus:outline-none focus:border-[#7C83FF]';
const ICON = 'p-1 rounded text-[#64748b] hover:text-[#e2e8f0] hover:bg-[#1e2738] disabled:opacity-30 disabled:hover:bg-transparent';

/**
 * The messages of the scenario a dynamic diagram tells, in order. Every drag has
 * a button and a key: a step moves with its arrows or with Alt+↑ and Alt+↓.
 */
export default function ArchScenarioPanel() {
  const tabId = useWorkspaceStore((s) => s.activeTabId);
  const file = useVFSStore((s) => (tabId ? (s.project?.nodes[tabId] as VFSFile | undefined) : undefined));
  const projectModel = useModelStore((s) => s.model);
  if (!tabId || file?.type !== 'FILE' || file.diagramType !== 'ARCHITECTURE_DIAGRAM') return null;
  const model = file.standalone ? file.localModel : projectModel;
  const scenarioId = (file.content as DiagramView | null)?.archScenarioId;
  if (!model || !scenarioId || !model.archScenarios?.[scenarioId]) return null;
  return <Panel key={`${tabId}:${scenarioId}`} fileId={tabId} model={model} scenarioId={scenarioId} />;
}

/** The elements a step can join, named so two of a kind can be told apart. */
function participants(model: SemanticModel, viewpoint: string): { id: string; label: string }[] {
  const all = model.archElements ?? {};
  return Object.values(all)
    .filter((e) => e.viewpoint === viewpoint)
    .map((e) => {
      const parent = e.parentId ? all[e.parentId]?.name : undefined;
      return { id: e.id, label: parent ? `${e.name} (${parent})` : e.name };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

function Panel({ fileId, model, scenarioId }: { fileId: string; model: SemanticModel; scenarioId: string }) {
  const { t } = useTranslation();
  const scenario = model.archScenarios![scenarioId];
  const focused = useUiStore((s) => s.archStepFocus);
  const setFocus = useUiStore((s) => s.setArchStepFocus);
  const askedLine = useUiStore((s) => s.archStepLine);
  const clearLine = useUiStore((s) => s.clearArchStepLine);
  const [open, setOpen] = useState(true);
  const dragged = useRef<string | null>(null);
  const list = useRef<HTMLOListElement>(null);

  // What was asked of this panel goes when it does. The focused step stays: it
  // only ever matches its own scenario, and it may have just been set for the next one.
  useEffect(() => () => {
    useUiStore.getState().setArchStepPrompt(null);
    useUiStore.getState().clearArchStepLine();
  }, []);

  // A line double-clicked on the canvas opens the panel on its first step.
  const stepOfLine = scenario.steps.find((s) => `step:${s.sourceId}>${s.targetId}` === askedLine);
  useResetOn([askedLine], () => {
    if (stepOfLine) setOpen(true);
  });

  useEffect(() => {
    if (!askedLine) return;
    const step = stepOfLine;
    clearLine();
    if (!step) return;
    setFocus(step.id);
    requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>(`[data-step="${step.id}"] input`)?.focus());
  }, [askedLine, stepOfLine, clearLine, setFocus]);

  const arch = archModelOf(model);
  const elements = participants(model, scenario.viewpoint);
  const nameOf = (id: string) => model.archElements?.[id]?.name ?? '?';

  const move = (stepId: string, to: number) => {
    if (!moveScenarioStep(fileId, stepId, to)) return;
    setFocus(stepId);
  };

  return (
    <aside
      data-testid="arch-steps"
      aria-label={t('architecture.scenario.steps')}
      className="absolute top-3 right-3 z-20 w-72 max-h-[calc(100%-5rem)] flex flex-col rounded-lg border border-[#2a3358] bg-[#161d2f]/95 shadow-2xl text-[#e2e8f0]"
      // The canvas underneath has its own drop, keys and menu; none of them is meant here.
      onDragOver={(e) => e.stopPropagation()}
      onDrop={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); }}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1 px-3 py-2 border-b border-[#2a3358]">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">
            {t('architecture.scenario.steps')} · {scenario.steps.length}
          </p>
          <p className="truncate text-sm font-medium">{scenario.name}</p>
        </div>
        <button type="button" className={ICON} title={t('architecture.scenario.edit')} aria-label={t('architecture.scenario.edit')}
          onClick={() => useUiStore.getState().openArchScenarioProps(scenario.id)}>
          <Settings2 className="w-4 h-4" />
        </button>
        <button type="button" className={ICON} aria-expanded={open}
          title={t(open ? 'architecture.scenario.collapse' : 'architecture.scenario.expand')}
          aria-label={t(open ? 'architecture.scenario.collapse' : 'architecture.scenario.expand')}
          onClick={() => setOpen((v) => !v)}>
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {open && (
        <>
          {scenario.steps.length === 0 && <p className="px-3 py-3 text-xs text-[#94a3b8]">{t('architecture.scenario.empty')}</p>}
          <ol ref={list} className="overflow-y-auto">
            {scenario.steps.map((step, index) => (
              <StepRow
                key={step.id}
                step={step}
                number={index + 1}
                last={index === scenario.steps.length - 1}
                focused={focused === step.id}
                from={nameOf(step.sourceId)}
                to={nameOf(step.targetId)}
                backed={isSubstantiated(arch, step)}
                onFocus={() => setFocus(step.id)}
                onEdit={(patch) => editScenarioStep(fileId, step.id, patch)}
                onMove={(by) => move(step.id, index + by)}
                onRemove={() => removeScenarioStep(fileId, step.id)}
                onRelate={() => createStepRelation(fileId, step.id)}
                onDragStart={() => { dragged.current = step.id; }}
                onDropHere={() => { if (dragged.current) move(dragged.current, index); dragged.current = null; }}
              />
            ))}
          </ol>
          <AddStep fileId={fileId} elements={elements} />
        </>
      )}
    </aside>
  );
}

function StepRow({
  step, number, last, focused, from, to, backed, onFocus, onEdit, onMove, onRemove, onRelate, onDragStart, onDropHere,
}: {
  step: ArchStep; number: number; last: boolean; focused: boolean; from: string; to: string; backed: boolean;
  onFocus: () => void;
  onEdit: (patch: { label?: string; technology?: string }) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onRelate: () => void;
  onDragStart: () => void;
  onDropHere: () => void;
}) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (focused) row.current?.scrollIntoView?.({ block: 'nearest' }); }, [focused]);
  return (
    <li
      ref={row}
      data-step={step.id}
      data-testid={`arch-step-${number}`}
      aria-current={focused ? 'step' : undefined}
      className={`border-b border-[#2a3358]/60 px-2 py-1.5 ${focused ? 'bg-[#f59e0b]/10' : ''}`}
      // Only the grip starts a drag, so text in the fields can still be selected.
      draggable={dragging}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', step.id); onDragStart(); }}
      onDragEnd={() => setDragging(false)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDropHere(); }}
      onFocusCapture={onFocus}
      onClick={onFocus}
      onKeyDown={(e) => {
        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        onMove(e.key === 'ArrowUp' ? -1 : 1);
      }}
    >
      <div className="flex items-center gap-1">
        <span
          className="cursor-grab text-[#64748b]"
          title={t('architecture.scenario.drag')}
          onMouseDown={() => setDragging(true)}
          onMouseUp={() => setDragging(false)}
        >
          <GripVertical className="w-3.5 h-3.5" />
        </span>
        <span className="w-5 text-right text-xs font-semibold tabular-nums">{number}.</span>
        <span className="flex-1 truncate text-[11px] text-[#94a3b8]" title={`${from} → ${to}`}>{from} → {to}</span>
        <button type="button" className={ICON} disabled={number === 1} aria-label={t('architecture.scenario.up', { number })} onClick={() => onMove(-1)}>
          <ArrowUp className="w-3 h-3" />
        </button>
        <button type="button" className={ICON} disabled={last} aria-label={t('architecture.scenario.down', { number })} onClick={() => onMove(1)}>
          <ArrowDown className="w-3 h-3" />
        </button>
        <button type="button" className={`${ICON} hover:!text-red-400`} aria-label={t('architecture.scenario.delete', { number })} onClick={onRemove}>
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
      <div className="mt-1 space-y-1">
        {/* A row never changes height on focus: a button that moved under the pointer would lose its click. */}
        <div className="flex gap-1">
          <CommitInput value={step.label} label={t('architecture.scenario.prompt', { number })} placeholder={t('architecture.scenario.text')}
            onCommit={(label) => onEdit({ label })} />
          <CommitInput className="!w-20 shrink-0" value={step.technology ?? ''} label={t('architecture.scenario.technologyOf', { number })} placeholder={t('architecture.scenario.technology')}
            onCommit={(technology) => onEdit({ technology: technology || undefined })} />
        </div>
        {!backed && (
          <p className="flex items-center justify-between gap-2 text-[11px] text-amber-300">
            <span>{t('architecture.scenario.noRelation')}</span>
            <button type="button" className="shrink-0 underline hover:text-amber-100" onClick={onRelate}>
              {t('architecture.scenario.createRelation')}
            </button>
          </p>
        )}
      </div>
    </li>
  );
}

/** A field that writes when left or confirmed, so typing is one undo step, not one per key. */
function CommitInput({ value, label, placeholder, onCommit, className = '' }: {
  value: string; label: string; placeholder: string; onCommit: (v: string) => void; className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [from, setFrom] = useState(value);
  const cancelled = useRef(false);
  if (value !== from) { setFrom(value); setDraft(value); }
  return (
    <input
      className={`${FIELD} ${className}`}
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (cancelled.current) { cancelled.current = false; return; }
        if (draft.trim() !== value) onCommit(draft.trim());
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { cancelled.current = true; setDraft(value); e.currentTarget.blur(); }
      }}
    />
  );
}

/** Adds a step without drawing: the way in by keyboard, and to elements not yet on the diagram. */
function AddStep({ fileId, elements }: { fileId: string; elements: { id: string; label: string }[] }) {
  const { t } = useTranslation();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [text, setText] = useState('');
  const textRef = useRef<HTMLInputElement>(null);
  const has = (id: string) => elements.some((e) => e.id === id);
  const ready = has(from) && has(to) && from !== to;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || !addScenarioStep(fileId, { sourceId: from, targetId: to, label: text.trim() })) return;
    // The next message usually comes back from where this one went.
    setFrom(to);
    setTo(from);
    setText('');
    textRef.current?.focus();
  };

  return (
    <form onSubmit={add} className="p-2 space-y-1 border-t border-[#2a3358]">
      <div className="flex gap-1">
        {([['from', from, setFrom], ['to', to, setTo]] as const).map(([key, value, set]) => (
          <select key={key} className={FIELD} aria-label={t(`architecture.scenario.${key}`)} value={value} onChange={(e) => set(e.target.value)}>
            <option value="">{t(`architecture.scenario.${key}`)}</option>
            {elements.map((el) => <option key={el.id} value={el.id}>{el.label}</option>)}
          </select>
        ))}
      </div>
      <div className="flex gap-1">
        <input ref={textRef} className={FIELD} aria-label={t('architecture.scenario.text')} placeholder={t('architecture.scenario.text')}
          value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={!ready} className="shrink-0 px-2 py-1 text-xs text-white bg-[#4f46e5] hover:bg-[#4338ca] disabled:opacity-50 rounded">
          {t('architecture.scenario.add')}
        </button>
      </div>
    </form>
  );
}
