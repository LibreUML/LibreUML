import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import { slotAttributes } from '../../../../store/objectModelOps';
import type { ObjectInstanceViewModel } from '../../../../adapters/view-models/node.view-model';
import { getAbsolutePosition, makeNoteNode, type NodeBuilderContext } from './sharedNodeBuilders';

export function buildObjectDiagramNodes(ctx: NodeBuilderContext) {
  const { diagramView, model, isStandalone, activeTabId, handleNoteUpdate } = ctx;
  const ops = () =>
    isStandalone && activeTabId ? standaloneModelOps(activeTabId) : useModelStore.getState();

  return diagramView.nodes.flatMap((vn): unknown[] => {
    if (!vn.elementId) return [makeNoteNode(vn, handleNoteUpdate, diagramView.nodes)];
    // Anything else is dropped: the Problems panel reports orphan elements.
    const object = model.objectInstances?.[vn.elementId];
    if (!object) return [];

    const data: ObjectInstanceViewModel = {
      __brand: 'objectInstance',
      id: vn.id,
      domainId: vn.elementId,
      label: object.name,
      classifierName: object.classifierId ? model.classes[object.classifierId]?.name : undefined,
      slots: slotAttributes(model, object.classifierId)
        .filter((a) => object.slots[a.id])
        .map((a) => ({ name: a.name, value: object.slots[a.id] })),
      colorOverride: vn.color,
      borderWidthOverride: vn.borderWidth,
      borderStyleOverride: vn.borderStyle,
      fontFamilyOverride: vn.fontFamily,
      fontSizeOverride: vn.fontSize,
      onRename: (name) => ops().updateObject(vn.elementId, { name }),
      onOpenProps: () => useUiStore.getState().openObjectProps(vn.elementId),
    };
    return [{
      id: vn.id,
      type: 'umlObject',
      position: getAbsolutePosition(vn, diagramView.nodes),
      data,
      domainId: vn.elementId,
    }];
  });
}
