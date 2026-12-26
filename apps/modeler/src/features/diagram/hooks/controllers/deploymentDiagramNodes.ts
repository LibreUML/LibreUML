import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import type { ViewNode } from '../../../../core/domain/vfs/vfs.types';
import type { ArtifactViewModel, ComponentViewModel, DeploymentNodeViewModel } from '../../../../adapters/view-models/node.view-model';
import { deploymentElement } from '../../../../store/deploymentModelOps';
import { getAbsolutePosition, makeNoteNode, type NodeBuilderContext } from './sharedNodeBuilders';
import { nestedBoxesOf } from './nesting';
import { deploymentNestingRules } from './deploymentNesting';

export function buildDeploymentDiagramNodes(ctx: NodeBuilderContext) {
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

  const boxes = nestedBoxesOf(diagramView.nodes, deploymentNestingRules(model));
  // What holds comes before what it holds, so that it is drawn behind.
  const outsideIn = [...diagramView.nodes].sort((a, b) => (boxes.get(a.id)?.depth ?? 0) - (boxes.get(b.id)?.depth ?? 0));

  return outsideIn.flatMap((vn): unknown[] => {
    if (!vn.elementId) return [makeNoteNode(vn, handleNoteUpdate, diagramView.nodes)];
    // Anything else is dropped: the Problems panel reports orphan elements.
    const element = deploymentElement(model, vn.elementId);
    if (!element) return [];

    const shared = {
      id: vn.id,
      domainId: vn.elementId,
      label: element.name,
      colorOverride: vn.color,
      borderWidthOverride: vn.borderWidth,
      borderStyleOverride: vn.borderStyle,
      fontFamilyOverride: vn.fontFamily,
      fontSizeOverride: vn.fontSize,
      onOpenProps: () => useUiStore.getState().openDeploymentProps(vn.elementId),
    };

    if (element.kind === 'COMPONENT') {
      const component: ComponentViewModel = {
        ...shared,
        __brand: 'component',
        onRename: (name) => ops().updateComponent(vn.elementId, { name }),
      };
      return [nodeOf(vn, 'umlComponent', component)];
    }

    if (element.kind === 'ARTIFACT') {
      const artifact: ArtifactViewModel = {
        ...shared,
        __brand: 'artifact',
        fileName: element.fileName,
        onRename: (name) => ops().updateArtifact(vn.elementId, { name }),
      };
      return [nodeOf(vn, 'umlArtifact', artifact)];
    }

    const box = boxes.get(vn.id)!;
    const node: DeploymentNodeViewModel = {
      ...shared,
      __brand: 'deploymentNode',
      nodeType: element.nodeType ?? 'NODE',
      manualWidth: box.width,
      manualHeight: box.height,
      minWidth: box.minWidth,
      minHeight: box.minHeight,
      composite: box.holds,
      onRename: (name) => ops().updateDeploymentNode(vn.elementId, { name }),
    };
    return [nodeOf(vn, 'umlDeploymentNode', node)];
  });
}
