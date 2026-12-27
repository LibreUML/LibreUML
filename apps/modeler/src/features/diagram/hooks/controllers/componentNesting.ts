/**
 * Components inside components (UML 2.5 §11.6): what `nesting` needs to know
 * about them. The model records the holder as `parentComponentId`.
 */
import { COMPONENT_HEADER_HEIGHT, componentSize } from '../../../../canvas/engine/deploymentSizes';
import type { NestingRules } from './nesting';
import type { SemanticModel, ViewNode } from '../../../../core/domain/vfs/vfs.types';

export function componentNestingRules(model: SemanticModel): NestingRules {
  const of = (vn: ViewNode) => model.components?.[vn.elementId];
  return {
    has: (vn) => !!of(vn),
    canHold: (vn) => !!of(vn),
    groupOf: () => '',
    sizeOf: (vn, inside) => {
      const least = componentSize({
        label: of(vn)!.name, fontSizeOverride: vn.fontSize, fontFamilyOverride: vn.fontFamily,
        manualWidth: inside.width, manualHeight: inside.height,
      });
      return {
        width: Math.max(least.width, vn.width ?? 0),
        height: Math.max(least.height, vn.height ?? 0),
        minWidth: least.width,
        minHeight: least.height,
      };
    },
    headerOf: () => COMPONENT_HEADER_HEIGHT,
  };
}
