/**
 * Nodes inside nodes (UML 2.5 §19.4): what `nesting` needs to know about the
 * elements of a deployment diagram. The model records the holder as `parentNodeId`.
 */
import { artifactSize, deploymentNodeSize, nodeHeaderHeight } from '../../../../canvas/engine/deploymentSizes';
import { deployedElement } from '../../../../store/deploymentModelOps';
import type { NestingRules } from './nesting';
import type { SemanticModel, ViewNode } from '../../../../core/domain/vfs/vfs.types';

export function deploymentNestingRules(model: SemanticModel): NestingRules {
  // Components stay out: they reach a node through the artifact that manifests them.
  const of = (vn: ViewNode) => deployedElement(model, vn.elementId);
  return {
    has: (vn) => !!of(vn),
    canHold: (vn) => of(vn)?.kind === 'NODE',
    groupOf: () => '',
    sizeOf: (vn, inside) => {
      const element = of(vn)!;
      const text = { label: element.name, fontSizeOverride: vn.fontSize, fontFamilyOverride: vn.fontFamily };
      if (element.kind === 'ARTIFACT') {
        const size = artifactSize({ ...text, fileName: element.fileName });
        return { ...size, minWidth: size.width, minHeight: size.height };
      }
      const least = deploymentNodeSize({
        ...text, nodeType: element.nodeType ?? 'NODE', manualWidth: inside.width, manualHeight: inside.height,
      });
      return {
        width: Math.max(least.width, vn.width ?? 0),
        height: Math.max(least.height, vn.height ?? 0),
        minWidth: least.width,
        minHeight: least.height,
      };
    },
    headerOf: (vn) => {
      const element = of(vn);
      return nodeHeaderHeight((element?.kind === 'NODE' && element.nodeType) || 'NODE');
    },
  };
}
