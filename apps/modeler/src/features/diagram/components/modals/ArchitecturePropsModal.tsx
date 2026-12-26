import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useUiStore } from '../../../../store/uiStore';
import { useActiveSemanticModelOps } from '../../../../store/useActiveSemanticModelOps';
import ArchitectureImpact from './ArchitectureImpact';
import ArchitectureDeploymentFields from './ArchitectureDeploymentFields';
import { getViewpoint } from '../../../../core/architecture';
import ArchitectureTraces from './ArchitectureTraces';
import { traceTargets } from '../../../../store/archTraceOps';
import { DecisionsAbout } from '../../../decisions/components/DecisionsAbout';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import type { VFSFile } from '../../../../core/domain/vfs/vfs.types';
import type { ArchLifecycle } from '../../../../core/architecture';

const FIELD =
  'w-full px-2.5 py-1.5 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-sm focus:outline-none focus:border-[#7C83FF]';
const LABEL = 'block text-xs font-semibold uppercase tracking-wide text-[#94a3b8] mb-1.5';

/**
 * One properties dialog for architecture elements, relationships and scenarios.
 *
 * Kept deliberately small (ease rule: nothing to fill in that is not needed):
 * the first field is focused, Enter saves, Escape leaves it as it was. A
 * relationship drawn without a verb opens here so naming it is the next key.
 */
export default function ArchitecturePropsModal() {
  const activeModal = useUiStore((s) => s.activeModal);
  const editingId = useUiStore((s) => s.editingId);
  const closeModals = useUiStore((s) => s.closeModals);
  const forElement = activeModal === 'arch-element-props';
  const forRelation = activeModal === 'arch-relation-props';
  const forScenario = activeModal === 'arch-scenario-props';
  if (!editingId || (!forElement && !forRelation && !forScenario)) return null;
  if (forScenario) return <ScenarioForm id={editingId} onClose={closeModals} />;
  return forElement
    ? <ElementForm id={editingId} onClose={closeModals} />
    : <RelationForm id={editingId} onClose={closeModals} />;
}

function Shell({
  title, onClose, onSave, saveDisabled, children, footerLeft, testId,
}: {
  title: string; onClose: () => void; onSave: () => void; saveDisabled?: boolean;
  children: React.ReactNode; footerLeft?: React.ReactNode; testId: string;
}) {
  const { t } = useTranslation();
  return createPortal(
    <div data-testid={testId} className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <form
        className="bg-[#161d2f] border border-[#2a3358] shadow-2xl rounded-lg w-full max-w-md flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onSubmit={(e) => { e.preventDefault(); if (!saveDisabled) onSave(); }}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-[#2a3358]">
          <span className="text-[#e2e8f0] text-base font-semibold truncate">{title}</span>
          <button type="button" onClick={onClose} aria-label={t('ui.close')} className="p-1 hover:bg-[#1e2738] rounded text-[#64748b] hover:text-[#e2e8f0]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-4 space-y-4 overflow-y-auto">{children}</div>
        <div className="flex items-center justify-between gap-3 px-4 pb-4">
          <div>{footerLeft}</div>
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-[#94a3b8] bg-[#1e2738] hover:bg-[#2a3358] rounded-lg">
              {t('architecture.modal.cancel')}
            </button>
            <button type="submit" disabled={saveDisabled} className="px-3 py-1.5 text-sm text-white bg-[#4f46e5] hover:bg-[#4338ca] disabled:opacity-50 rounded-lg">
              {t('architecture.modal.save')}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}

function ElementForm({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { getModel, getOps } = useActiveSemanticModelOps();
  const element = getModel()?.archElements?.[id];
  const [name, setName] = useState(element?.name ?? '');
  const [description, setDescription] = useState(element?.description ?? '');
  const [technology, setTechnology] = useState(element?.technology ?? '');
  const [replicas, setReplicas] = useState(String(element?.replicas ?? 1));
  const [lifecycle, setLifecycle] = useState<ArchLifecycle | ''>(element?.lifecycle ?? '');
  const [traces, setTraces] = useState<string[]>(element?.traces ?? []);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.select(); }, []);
  // Decisions belong to the project: a standalone file has none (ADR-0023).
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const standalone = useVFSStore((s) => !!(activeTabId && (s.project?.nodes[activeTabId] as VFSFile | undefined)?.standalone));
  if (!element) return null;
  const traits = getViewpoint(element.viewpoint)?.elementTypes[element.type];
  const count = Number(replicas);
  const countIsValid = !traits?.canReplicate || (Number.isInteger(count) && count >= 1);

  const save = () => {
    const result = getOps().updateArchElement(id, {
      ...(traits?.canReplicate ? { replicas: count > 1 ? count : undefined } : {}),
      name: name.trim() || element.name,
      description: description.trim() || undefined,
      technology: technology.trim() || undefined,
      lifecycle: lifecycle || undefined,
      traces: traces.length > 0 ? traces : undefined,
    });
    if (result.ok) onClose();
  };

  return (
    <Shell testId="arch-element-props" title={t('architecture.modal.element')} onClose={onClose} onSave={save} saveDisabled={!name.trim() || !countIsValid}>
      <div>
        <label className={LABEL} htmlFor="arch-name">{t('architecture.modal.name')}</label>
        <input id="arch-name" ref={first} className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label className={LABEL} htmlFor="arch-desc">{t('architecture.modal.description')}</label>
        <textarea id="arch-desc" rows={2} className={FIELD} placeholder={t('architecture.modal.descriptionHint')} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      {element.type !== 'PERSON' && element.type !== 'ENVIRONMENT' && (
        <div>
          <label className={LABEL} htmlFor="arch-tech">{t('architecture.modal.technology')}</label>
          <input id="arch-tech" className={FIELD} placeholder={t('architecture.modal.technologyHint')} value={technology} onChange={(e) => setTechnology(e.target.value)} />
        </div>
      )}
      {traits?.canReplicate && (
        <div>
          <label className={LABEL} htmlFor="arch-replicas">{t('architecture.modal.replicas')}</label>
          <input id="arch-replicas" type="number" min={1} step={1} className={FIELD} value={replicas} onChange={(e) => setReplicas(e.target.value)} />
        </div>
      )}
      {traits?.plane === 'deployment' && <ArchitectureDeploymentFields elementId={id} />}
      <div>
        <label className={LABEL} htmlFor="arch-life">{t('architecture.modal.lifecycle')}</label>
        <select id="arch-life" className={FIELD} value={lifecycle} onChange={(e) => setLifecycle(e.target.value as ArchLifecycle | '')}>
          <option value="">{t('architecture.lifecycle.unset')}</option>
          {(['PROPOSED', 'ACTIVE', 'RETIRED'] as const).map((v) => (
            <option key={v} value={v}>{t(`architecture.lifecycle.${v}`)}</option>
          ))}
        </select>
      </div>
      <ArchitectureTraces targets={traceTargets(getModel())} value={traces} onChange={setTraces} />
      <ArchitectureImpact
        model={{ elements: getModel()?.archElements ?? {}, relations: getModel()?.archRelations ?? {} }}
        elementId={id}
        targets={traceTargets(getModel())}
      />
      {!standalone && (
        <div className="border-t border-[#2a3358] pt-3">
          <DecisionsAbout target={{ kind: 'element', id, label: element.name }} />
        </div>
      )}
    </Shell>
  );
}

function ScenarioForm({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { getModel, getOps } = useActiveSemanticModelOps();
  const scenario = getModel()?.archScenarios?.[id];
  const [name, setName] = useState(scenario?.name ?? '');
  const [description, setDescription] = useState(scenario?.description ?? '');
  const [traces, setTraces] = useState<string[]>(scenario?.traces ?? []);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.select(); }, []);
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const standalone = useVFSStore((s) => !!(activeTabId && (s.project?.nodes[activeTabId] as VFSFile | undefined)?.standalone));
  if (!scenario) return null;

  const save = () => {
    const result = getOps().updateArchScenario(id, {
      name: name.trim() || scenario.name,
      description: description.trim() || undefined,
      traces: traces.length > 0 ? traces : undefined,
    });
    if (result.ok) onClose();
  };
  // Its diagrams stay, saying what happened, until undone or deleted.
  const remove = () => {
    getOps().removeArchScenario(id);
    onClose();
  };

  return (
    <Shell
      testId="arch-scenario-props" title={t('architecture.scenario.title')} onClose={onClose} onSave={save} saveDisabled={!name.trim()}
      footerLeft={<button type="button" onClick={remove} className="text-sm text-red-400 hover:text-red-300">{t('architecture.scenario.deleteScenario')}</button>}
    >
      <div>
        <label className={LABEL} htmlFor="arch-sname">{t('architecture.scenario.name')}</label>
        <input id="arch-sname" ref={first} className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label className={LABEL} htmlFor="arch-sdesc">{t('architecture.modal.description')}</label>
        <textarea id="arch-sdesc" rows={3} className={FIELD} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <ArchitectureTraces targets={traceTargets(getModel())} value={traces} onChange={setTraces} />
      {!standalone && (
        <div className="border-t border-[#2a3358] pt-3">
          <DecisionsAbout target={{ kind: 'element', id, label: scenario.name }} />
        </div>
      )}
    </Shell>
  );
}

function RelationForm({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { getModel, getOps } = useActiveSemanticModelOps();
  // A projected line may stand for several relations lifted from inside an element; only a real one is editable.
  const relationId = id.startsWith('rel:') ? id.slice(4) : id;
  const relation = getModel()?.archRelations?.[relationId];
  const [label, setLabel] = useState(relation?.label ?? '');
  const [technology, setTechnology] = useState(relation?.technology ?? '');
  const [isAsync, setIsAsync] = useState(!!relation?.async);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, []);

  if (!relation) {
    if (id.startsWith('agg:')) {
      return <Shell testId="arch-relation-props" title={t('architecture.modal.relation')} onClose={onClose} onSave={onClose}>
        <p className="text-sm text-[#94a3b8]">{t('architecture.modal.aggregated')}</p>
      </Shell>;
    }
    return null;
  }

  const save = () => {
    const result = getOps().updateArchRelation(relationId, {
      label: label.trim(),
      technology: technology.trim() || undefined,
      async: isAsync || undefined,
    });
    if (result.ok) onClose();
  };
  const remove = () => {
    getOps().removeArchRelation(relationId);
    onClose();
  };

  return (
    <Shell
      testId="arch-relation-props" title={t('architecture.modal.relation')} onClose={onClose} onSave={save}
      footerLeft={<button type="button" onClick={remove} className="text-sm text-red-400 hover:text-red-300">{t('architecture.modal.delete')}</button>}
    >
      <div>
        <label className={LABEL} htmlFor="arch-verb">{t('architecture.modal.verb')}</label>
        <input id="arch-verb" ref={first} className={FIELD} placeholder={t('architecture.modal.verbHint')} value={label} onChange={(e) => setLabel(e.target.value)} />
      </div>
      <div>
        <label className={LABEL} htmlFor="arch-rtech">{t('architecture.modal.technology')}</label>
        <input id="arch-rtech" className={FIELD} placeholder={t('architecture.modal.technologyHint')} value={technology} onChange={(e) => setTechnology(e.target.value)} />
      </div>
      <label className="flex items-center gap-2 text-sm text-[#cbd5e1]">
        <input type="checkbox" checked={isAsync} onChange={(e) => setIsAsync(e.target.checked)} />
        {t('architecture.modal.async')}
      </label>
    </Shell>
  );
}
