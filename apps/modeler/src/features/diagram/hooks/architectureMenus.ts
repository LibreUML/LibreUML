/**
 * Context menus of an architecture diagram. Its nodes and lines draw elements
 * of the repository, so none of the class-diagram entries apply to them.
 */
import i18n from 'i18next';
import type { TFunction } from 'i18next';
import { listLinkTargets } from '../../decisions/linkTargets';
import { useUiStore } from '../../../store/uiStore';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { getNextVFSName } from '../../../canvas/hooks/dropConfig';
import { getDiagramRegistry } from '../../../core/registry/diagram-registry';
import { notationLanguageOf } from '../../../core/architecture';
import { standaloneModelOps } from '../../../store/standaloneModelOps';
import type { DiagramView, VFSFile } from '../../../core/domain/vfs/vfs.types';
import {
  archDefaultName,
  archFocusOf,
  archLevelsOpenedBy,
  archToolIdsFor,
  canHoldCopies,
  canShowPart,
  holdersFor,
  moveArchElementTo,
  openArchDefinition,
  createArchElement,
  hiddenElementIds,
  isOrphanArchView,
  missingAround,
  openArchitectureLevel,
  openPartOfView,
  relatedOnLevel,
  widenView,
  showHiddenElements,
} from './controllers/architectureDiagram';
import { canShowCode, openComponentCode } from './controllers/architectureCode';

/** Each language named as its speakers name it. */
const LANGUAGE_NAMES = { en: 'English', es: 'español' } as const;

export interface ArchMenuOption {
  label: string;
  onClick: () => void;
  danger?: boolean;
}

export interface ArchMenuContext {
  t: TFunction;
  fileId: string;
  /** Where the menu was opened, in canvas coordinates. */
  position: { x: number; y: number };
  onRemoveNode: (viewNodeId: string) => void;
  onDeleteNodeFromModel: (viewNodeId: string) => void;
  onDeleteEdge: (viewEdgeId: string) => void;
  onReverseEdge: (viewEdgeId: string) => void;
}

export function architectureMenuOptions(
  menu: { type: string; id?: string },
  ctx: ArchMenuContext,
): ArchMenuOption[] {
  const { t, fileId } = ctx;
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  const view = file?.content as DiagramView | undefined;
  if (!file || !view?.nodes) return [];
  const model = file.standalone ? file.localModel : useModelStore.getState().model;

  if (menu.type === 'pane') {
    // A diagram whose subject is gone can hold nothing.
    if (isOrphanArchView(view, model)) return [];
    const offered = archToolIdsFor(view);
    const options: ArchMenuOption[] = getDiagramRegistry('ARCHITECTURE_DIAGRAM').tools.nodes
      .filter((tool) => offered.has(tool.id))
      .map((tool) => ({
        label: t('architecture.menu.add', { type: t(tool.translationKey ?? tool.label) }),
        onClick: () => {
          const names = Object.values(model?.archElements ?? {}).map((e) => e.name);
          createArchElement(fileId, tool.id, getNextVFSName(names, archDefaultName(tool.id, model)), ctx.position);
        },
      }));
    const hidden = hiddenElementIds(view, model).length;
    if (hidden > 0) {
      options.push({ label: t('architecture.menu.showHidden', { count: hidden }), onClick: () => showHiddenElements(fileId) });
    }
    const other = notationLanguageOf(model, i18n.language) === 'es' ? 'en' : 'es';
    options.push({
      label: t('architecture.menu.language', { language: LANGUAGE_NAMES[other] }),
      onClick: () => (file.standalone ? standaloneModelOps(fileId) : useModelStore.getState()).setArchLanguage(other),
    });
    return options;
  }

  if (menu.type === 'node' && menu.id) {
    const nodeId = menu.id;
    const elementId = view.nodes.find((n) => n.id === nodeId)?.elementId;
    const element = elementId ? model?.archElements?.[elementId] : undefined;
    if (!elementId || !element) return [];
    // A copy is described, and opened, through its original.
    const original = element.instanceOf ? model?.archElements?.[element.instanceOf] : undefined;
    const described = original ?? element;
    const options: ArchMenuOption[] = [
      { label: t('architecture.menu.properties'), onClick: () => useUiStore.getState().openArchElementProps(described.id) },
    ];
    if (original) {
      options.push({ label: t('architecture.menu.definition'), onClick: () => openArchDefinition(original.id) });
    }
    if (canHoldCopies(element)) {
      options.push({ label: t('architecture.menu.addInstance'), onClick: () => useUiStore.getState().openArchElementProps(elementId) });
    }
    for (const holder of original ? holdersFor(fileId, elementId) : []) {
      options.push({ label: t('architecture.menu.moveTo', { name: holder.name }), onClick: () => moveArchElementTo(fileId, elementId, holder.id) });
    }
    if (canShowCode(described)) {
      options.push({ label: t('architecture.menu.viewCode'), onClick: () => openComponentCode(described.id) });
    }
    for (const level of archLevelsOpenedBy(described)) {
      // The diagram already in front of the user is not offered.
      if (view.archScopeId === described.id && view.archLevel === level && !view.archOnly) continue;
      options.push({ label: t(`architecture.open.${level}`), onClick: () => openArchitectureLevel(described.id, level) });
    }
    const missing = missingAround(fileId, elementId);
    if (missing.length > 0) {
      options.push({ label: t('architecture.menu.widen', { count: missing.length }), onClick: () => widenView(fileId, missing) });
    }
    if (canShowPart(fileId) && archFocusOf(view) !== elementId) {
      options.push({
        label: t('architecture.menu.part', { name: element.name || described.name }),
        onClick: () => openPartOfView(fileId, [elementId, ...relatedOnLevel(fileId, elementId)]),
      });
    }
    if (!file.standalone && model && listLinkTargets(model, undefined).some((x) => x.id === elementId)) {
      options.push({ label: t('selectionToolbar.decisions'), onClick: () => useUiStore.getState().openDecisionsAbout(elementId) });
    }
    if (archFocusOf(view) !== elementId) {
      options.push({ label: t('contextMenu.node.removeFromDiagram'), onClick: () => ctx.onRemoveNode(nodeId) });
    }
    options.push(
      { label: t('contextMenu.node.deleteFromModel'), onClick: () => ctx.onDeleteNodeFromModel(nodeId), danger: true },
    );
    return options;
  }

  if (menu.type === 'edge' && menu.id) {
    const edgeId = menu.id;
    const key = view.edges.find((e) => e.id === edgeId)?.relationId;
    if (!key) return [];
    const options: ArchMenuOption[] = [
      { label: t('architecture.menu.properties'), onClick: () => useUiStore.getState().openArchRelationProps(key) },
    ];
    // A line that summarises inner relationships is not one of them.
    if (key.startsWith('rel:')) {
      options.push(
        { label: t('contextMenu.edge.reverse'), onClick: () => ctx.onReverseEdge(edgeId) },
        { label: t('architecture.modal.delete'), onClick: () => ctx.onDeleteEdge(edgeId), danger: true },
      );
    }
    return options;
  }

  return [];
}
