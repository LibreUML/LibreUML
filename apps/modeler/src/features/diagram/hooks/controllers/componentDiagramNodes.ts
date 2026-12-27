import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import type { ViewNode } from '../../../../core/domain/vfs/vfs.types';
import type { ComponentViewModel, InterfaceBallViewModel } from '../../../../adapters/view-models/node.view-model';
import { getAbsolutePosition, makeNoteNode, type NodeBuilderContext } from './sharedNodeBuilders';
import { nestedBoxesOf } from './nesting';
import { componentNestingRules } from './componentNesting';

export function buildComponentDiagramNodes(ctx: NodeBuilderContext) {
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

  const boxes = nestedBoxesOf(diagramView.nodes, componentNestingRules(model));
  // What holds comes before what it holds, so that it is drawn behind.
  const outsideIn = [...diagramView.nodes].sort((a, b) => (boxes.get(a.id)?.depth ?? 0) - (boxes.get(b.id)?.depth ?? 0));

  return outsideIn.flatMap((vn): unknown[] => {
    if (!vn.elementId) return [makeNoteNode(vn, handleNoteUpdate, diagramView.nodes)];
    const shared = {
      id: vn.id,
      domainId: vn.elementId,
      colorOverride: vn.color,
      borderWidthOverride: vn.borderWidth,
      borderStyleOverride: vn.borderStyle,
      fontFamilyOverride: vn.fontFamily,
      fontSizeOverride: vn.fontSize,
    };

    const component = model.components?.[vn.elementId];
    if (component) {
      const box = boxes.get(vn.id)!;
      const data: ComponentViewModel = {
        ...shared,
        __brand: 'component',
        label: component.name,
        manualWidth: box.width,
        manualHeight: box.height,
        minWidth: box.minWidth,
        minHeight: box.minHeight,
        composite: box.holds,
        onRename: (name) => ops().updateComponent(vn.elementId, { name }),
        onOpenProps: () => useUiStore.getState().openDeploymentProps(vn.elementId),
      };
      return [nodeOf(vn, 'umlComponent', data)];
    }

    // The same interfaces class diagrams draw as boxes.
    const contract = model.interfaces[vn.elementId];
    // Anything else is dropped: the Problems panel reports orphan elements.
    if (!contract) return [];
    const data: InterfaceBallViewModel = {
      ...shared,
      __brand: 'interfaceBall',
      label: contract.name,
      onRename: (name) => ops().updateInterface(vn.elementId, { name }),
    };
    return [nodeOf(vn, 'umlInterfaceBall', data)];
  });
}
