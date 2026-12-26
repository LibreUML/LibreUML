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
import { stateBehaviourLines, stateBoxes } from './stateNesting';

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

  const boxes = stateBoxes(diagramView.nodes, model);
  // What holds comes before what it holds, so that it is drawn behind.
  const outsideIn = [...diagramView.nodes].sort((a, b) => (boxes.get(a.id)?.depth ?? 0) - (boxes.get(b.id)?.depth ?? 0));

  return outsideIn.flatMap((vn): unknown[] => {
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
      manualWidth: boxes.get(vn.id)!.width,
      manualHeight: boxes.get(vn.id)!.height,
      minWidth: boxes.get(vn.id)!.minWidth,
      minHeight: boxes.get(vn.id)!.minHeight,
      composite: boxes.get(vn.id)!.holds,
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
