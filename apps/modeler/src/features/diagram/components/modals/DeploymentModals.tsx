/** The properties of a node, artifact or component, and of the lines between them. */
import { useTranslation } from 'react-i18next';
import type { DeploymentNodeKind, IRArtifact, IRComponent, IRNode, IRRelation } from '../../../../core/domain/vfs/vfs.types';
import { deploymentElement, type DeploymentElement } from '../../../../store/deploymentModelOps';
import PropsModalShell, { SelectField, TextField } from '../shared/PropsModalShell';
import { TITLE_INPUT, editorFor, useDraft, type FormProps } from '../shared/elementEditor';

const NODE_KINDS: readonly DeploymentNodeKind[] = ['NODE', 'DEVICE', 'EXECUTION_ENVIRONMENT'];

function NodeForm({ element, id, editing: { closeModals, getOps } }: FormProps<IRNode>) {
  const { t } = useTranslation();
  const [draft, set] = useDraft(() => ({ name: element.name, nodeType: element.nodeType ?? 'NODE' }));

  const save = () => {
    getOps().updateDeploymentNode(id, { name: draft.name.trim() || element.name, nodeType: draft.nodeType });
    closeModals();
  };

  return (
    <PropsModalShell
      testId="deployment-props" kicker={t('deployment.node.kicker')} onClose={closeModals} onSave={save}
      title={<input className={TITLE_INPUT} aria-label={t('deployment.node.name')} autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} />}
    >
      <SelectField
        label={t('deployment.node.type')}
        value={draft.nodeType}
        onChange={(nodeType) => set({ nodeType: nodeType as DeploymentNodeKind })}
        options={NODE_KINDS.map((value) => ({ value, label: t(`deployment.node.types.${value}`) }))}
      />
    </PropsModalShell>
  );
}

function ArtifactForm({ element, id, editing: { closeModals, getOps } }: FormProps<IRArtifact>) {
  const { t } = useTranslation();
  const [draft, set] = useDraft(() => ({ name: element.name, fileName: element.fileName ?? '' }));

  const save = () => {
    getOps().updateArtifact(id, { name: draft.name.trim() || element.name, fileName: draft.fileName.trim() });
    closeModals();
  };

  return (
    <PropsModalShell
      testId="deployment-props" kicker={t('deployment.artifact.kicker')} onClose={closeModals} onSave={save}
      title={<input className={TITLE_INPUT} aria-label={t('deployment.artifact.name')} autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} />}
    >
      <TextField label={t('deployment.artifact.fileName')} placeholder={t('deployment.artifact.fileNameHint')} value={draft.fileName} onChange={(fileName) => set({ fileName })} />
    </PropsModalShell>
  );
}

function ComponentForm({ element, id, editing: { closeModals, getOps } }: FormProps<IRComponent>) {
  const { t } = useTranslation();
  const [draft, set] = useDraft(() => ({ name: element.name }));

  const save = () => {
    getOps().updateComponent(id, { name: draft.name.trim() || element.name });
    closeModals();
  };

  return (
    <PropsModalShell
      testId="deployment-props" kicker={t('deployment.component.kicker')} onClose={closeModals} onSave={save}
      title={<input className={TITLE_INPUT} aria-label={t('deployment.component.name')} autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} />}
    >
      <p className="text-xs text-[#64748b]">{t('deployment.component.hint')}</p>
    </PropsModalShell>
  );
}

function LineForm({ element, id, editing: { closeModals, getOps } }: FormProps<IRRelation>) {
  const { t } = useTranslation();
  const [draft, set] = useDraft(() => ({ name: element.name ?? '' }));

  const save = () => {
    getOps().updateRelation(id, { name: draft.name.trim() || undefined });
    closeModals();
  };

  return (
    <PropsModalShell
      testId="deployment-line-props" kicker={t('deployment.line.kicker')} onClose={closeModals} onSave={save}
      title={<h2 className="text-base font-semibold text-[#e2e8f0]">{t(`deployment.line.kinds.${element.kind}`)}</h2>}
    >
      <TextField label={t('deployment.line.name')} placeholder={t('deployment.line.nameHint')} autoFocus value={draft.name} onChange={(name) => set({ name })} />
    </PropsModalShell>
  );
}

function ElementForm(props: FormProps<DeploymentElement>) {
  const { element } = props;
  if (element.kind === 'NODE') return <NodeForm {...props} element={element} />;
  if (element.kind === 'ARTIFACT') return <ArtifactForm {...props} element={element} />;
  return <ComponentForm {...props} element={element} />;
}

const ElementPropsModal = editorFor<DeploymentElement>('deployment-props', (m, id) => (m && deploymentElement(m, id)) || null, ElementForm);
const LinePropsModal = editorFor<IRRelation>('deployment-line-props', (m, id) => m?.relations?.[id] ?? null, LineForm);

export default function DeploymentModals() {
  return (
    <>
      <ElementPropsModal />
      <LinePropsModal />
    </>
  );
}
