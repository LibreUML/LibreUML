/**
 * Where the name editor goes for each kind of shape. Used both to open the
 * editor and to keep it in place while the view moves, so the two agree.
 */
import {
  isActivityActionViewModel,
  isActivityObjectNodeViewModel,
  isActivityPartitionViewModel,
  isActivityPinViewModel,
  isActivityStructuredViewModel,
  isActorViewModel,
  isLifelineViewModel,
  isMessageViewModel,
  isNoteViewModel,
  isStateViewModel,
  isDeploymentNodeViewModel,
  isArtifactViewModel,
  isInterfaceBallViewModel,
  isObjectInstanceViewModel,
  isComponentViewModel,
  isPackageViewModel,
  isSystemBoundaryViewModel,
  isUCModuleViewModel,
  isUseCaseViewModel,
  type AnyNodeViewModel,
} from '../../adapters/view-models/node.view-model';
import { BALL_SIZE, DP_LINE_H, DP_PAD_Y, NODE_KEYWORD } from './deploymentSizes';

export interface NameEditorPlacement {
  /** Top-left of the editor in canvas coordinates. */
  x: number;
  y: number;
  /** Extra vertical offset in canvas units, applied as screen pixels at the current zoom. */
  screenDy?: number;
}

/**
 * @param position the shape's top-left on the canvas
 * @param height the shape's drawn height
 */
export function nameEditorPlacement(
  vm: AnyNodeViewModel,
  position: { x: number; y: number },
  height: number,
): NameEditorPlacement {
  const { x, y } = position;
  if (isNoteViewModel(vm)) return { x: x + 8, y: y + 6 };
  // Under the feet of the stick figure.
  if (isActorViewModel(vm)) return { x, y: y + 84 };
  // Centred in the ellipse.
  if (isUseCaseViewModel(vm)) return { x: x + 16, y: y + height * 0.5 - 13 / 2 };
  if (isSystemBoundaryViewModel(vm)) return { x: x + 10, y: y + 4 };
  // On its tab.
  if (isPackageViewModel(vm)) return { x: x + 4, y: y + 2 };
  // In the tab above the module's body.
  if (isUCModuleViewModel(vm)) return { x: x + 4, y: y - 12, screenDy: -12 };
  if (isLifelineViewModel(vm)) return { x: x + 4, y: y + (vm.headHeight - 13) / 2 };
  if (isMessageViewModel(vm)) {
    // Beside a self-loop; above the arrow otherwise, whichever way it points.
    if (vm.isSelfMessage) return { x: x + 44, y: y + 6 };
    return { x: x + Math.min(vm.length, 0), y: y - 18 };
  }
  if (isActivityActionViewModel(vm) || isActivityObjectNodeViewModel(vm)) {
    return { x: x + 8, y: y + (height - (vm.fontSizeOverride ?? 13)) / 2 };
  }
  if (isActivityStructuredViewModel(vm)) return { x: x + 10, y: y + 4 };
  // On the name line: heading the behaviours, or centred when the name is all there is.
  if (isStateViewModel(vm)) {
    const fontSize = vm.fontSizeOverride ?? 13;
    const headed = vm.behaviours.length > 0 || height > 48;
    return { x: x + 8, y: y + ((headed ? 30 : height) - fontSize - 6) / 2 };
  }
  // The name line, under the keyword when there is one.
  if (isDeploymentNodeViewModel(vm)) return { x: x + 8, y: y + DP_PAD_Y + (NODE_KEYWORD[vm.nodeType] ? DP_LINE_H : 0) - 3 };
  if (isObjectInstanceViewModel(vm)) return { x: x + 8, y: y + 6 };
  if (isInterfaceBallViewModel(vm)) return { x: x - 40, y: y + BALL_SIZE };
  if (isArtifactViewModel(vm) || isComponentViewModel(vm)) return { x: x + 8, y: y + DP_PAD_Y + DP_LINE_H - 3 };
  // The caption sits below the pin square.
  if (isActivityPinViewModel(vm)) return { x, y: y + height - (vm.fontSizeOverride ?? 11) };
  if (isActivityPartitionViewModel(vm)) return { x, y };
  // Classifiers: the name line near the top.
  return { x: x + 10, y: y + height * 0.15 };
}
