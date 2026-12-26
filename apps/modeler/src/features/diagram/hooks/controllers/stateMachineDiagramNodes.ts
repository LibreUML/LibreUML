import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import type { IRStateVertex, ViewNode } from '../../../../core/domain/vfs/vfs.types';
import type { PseudostateViewModel, StateViewModel } from '../../../../adapters/view-models/node.view-model';
import {
  resolveSemanticElement,
  getAbsolutePosition,
  makeNoteNode,
  type NodeBuilderContext,
} from './sharedNodeBuilders';

/** The lines under a state's name (UML 2.5 §14.2.4). The keywords are part of the notation. */
export function stateBehaviourLines(vertex: IRStateVertex): string[] {
  const lines: string[] = [];
  const add = (keyword: string, behaviour: string | undefined) => {
    if (behaviour?.trim()) lines.push(`${keyword} / ${behaviour.trim()}`);
  };
  add('entry', vertex.entry);
  add('do', vertex.doActivity);
  add('exit', vertex.exit);
  return lines;
}

export function buildStateMachineDiagramNodes(ctx: NodeBuilderContext) {
  const { diagramView, model, isStandalone, activeTabId, handleNoteUpdate } = ctx;
  const ops = () =>
    isStandalone && activeTabId ? standaloneModelOps(activeTabId) : useModelStore.getState();

  const nodeOf = (vn: ViewNode, type: string, data: unknown) => ({
    id: vn.id,
    type,
    position: getAbsolutePosition(vn, diagramView.nodes),
    data,
    domainId: vn.elementId,
  });

  return diagramView.nodes.flatMap((vn): unknown[] => {
    const { element, kind } = resolveSemanticElement(model, vn.elementId);
    if (kind === 'NOTE') return [makeNoteNode(vn, handleNoteUpdate, diagramView.nodes)];
    // UNKNOWN is dropped: the Problems panel reports orphan elements.
    if (kind !== 'STATE_VERTEX') return [];

    const vertex = element as IRStateVertex;
    const openProps = () => useUiStore.getState().openStateProps(vn.elementId);

    if (vertex.vertexType !== 'STATE') {
      const viewModel: PseudostateViewModel = {
        __brand: 'pseudostate',
        id: vn.id,
        domainId: vn.elementId,
        vertexType: vertex.vertexType,
        colorOverride: vn.color,
      };
      return [nodeOf(vn, 'umlPseudostate', viewModel)];
    }

    const viewModel: StateViewModel = {
      __brand: 'state',
      id: vn.id,
      domainId: vn.elementId,
      label: vertex.name,
      behaviours: stateBehaviourLines(vertex),
      manualWidth: vn.width,
      manualHeight: vn.height,
      colorOverride: vn.color,
      borderWidthOverride: vn.borderWidth,
      borderStyleOverride: vn.borderStyle,
      fontFamilyOverride: vn.fontFamily,
      fontSizeOverride: vn.fontSize,
      onRename: (name) => ops().updateStateVertex(vn.elementId, { name }),
      onOpenProps: openProps,
    };
    return [nodeOf(vn, 'umlState', viewModel)];
  });
}
