import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useActiveSemanticModelOps } from '../../../../store/useActiveSemanticModelOps';
import { useToastStore } from '../../../../store/toast.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { canBeCopied, canHoldCopies, holdersFor, moveArchElementTo } from '../../hooks/controllers/architectureDiagram';

const FIELD =
  'w-full px-2.5 py-1.5 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-sm focus:outline-none focus:border-[#7C83FF]';
const LABEL = 'block text-xs font-semibold uppercase tracking-wide text-[#94a3b8] mb-1.5';
const BUTTON = 'shrink-0 px-3 py-1.5 text-sm text-white bg-[#4f46e5] hover:bg-[#4338ca] disabled:opacity-50 rounded';

/**
 * What dragging does on a deployment diagram, for the keyboard: it takes effect
 * at once, as the gesture would.
 */
export default function ArchitectureDeploymentFields({ elementId }: { elementId: string }) {
  const { t } = useTranslation();
  const fileId = useWorkspaceStore((s) => s.activeTabId);
  const [holder, setHolder] = useState('');
  const { getModel } = useActiveSemanticModelOps();
  const element = getModel()?.archElements?.[elementId];
  const holders = fileId ? holdersFor(fileId, elementId) : [];
  if (!element) return null;

  const move = () => {
    const name = holders.find((e) => e.id === holder)?.name ?? '';
    if (!fileId || !moveArchElementTo(fileId, elementId, holder)) return;
    useToastStore.getState().show(t('architecture.toast.moved', { name: element.name, node: name }));
    setHolder('');
  };

  return (
    <>
      {holders.length > 0 && (
        <div>
          <label className={LABEL} htmlFor="arch-holder">{t('architecture.modal.moveTo')}</label>
          <div className="flex gap-2">
            <select id="arch-holder" className={FIELD} value={holder} onChange={(e) => setHolder(e.target.value)}>
              <option value="">{t('architecture.modal.chooseHolder')}</option>
              {holders.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <button type="button" onClick={move} disabled={!holder} className={BUTTON}>{t('architecture.modal.move')}</button>
          </div>
        </div>
      )}
      {canHoldCopies(element) && <RunHere nodeId={elementId} />}
    </>
  );
}

/** Runs a container or system on a deployment node. */
function RunHere({ nodeId }: { nodeId: string }) {
  const { t } = useTranslation();
  const { getModel, getOps } = useActiveSemanticModelOps();
  const [chosen, setChosen] = useState('');
  const elements = Object.values(getModel()?.archElements ?? {});
  const node = getModel()?.archElements?.[nodeId];
  const originals = elements.filter(canBeCopied).sort((a, b) => a.name.localeCompare(b.name));
  const running = elements.filter((e) => e.parentId === nodeId && e.instanceOf !== undefined).map((e) => e.name);
  if (!node) return null;

  const add = () => {
    const result = getOps().addArchElement({ viewpoint: node.viewpoint, type: 'INSTANCE', name: '', parentId: nodeId, instanceOf: chosen });
    if (!result.ok) return;
    const name = originals.find((e) => e.id === chosen)?.name ?? '';
    useToastStore.getState().show(t('architecture.toast.instanceAdded', { name, node: node.name }));
    setChosen('');
  };

  return (
    <div>
      <label className={LABEL} htmlFor="arch-instance">{t('architecture.modal.addInstance')}</label>
      {originals.length === 0 ? (
        <p className="text-sm text-[#94a3b8]">{t('architecture.modal.nothingToRun')}</p>
      ) : (
        <div className="flex gap-2">
          <select id="arch-instance" className={FIELD} value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">{t('architecture.modal.chooseElement')}</option>
            {originals.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <button type="button" onClick={add} disabled={!chosen} className={BUTTON}>
            {t('architecture.modal.add')}
          </button>
        </div>
      )}
      {running.length > 0 && <p className="mt-1.5 text-xs text-[#94a3b8]">{t('architecture.modal.running', { names: running.join(', ') })}</p>}
    </div>
  );
}
