/** How big states and pseudostates are drawn. Shared by the shapes and by the layout of composite states. */
import { measureTextWidth } from '../shapes/measureText';
import type { StateVertexKind } from '../../core/domain/vfs/vfs.types';

export const STATE_FONT = 13;
export const STATE_FONT_FAMILY = 'Inter, ui-sans-serif, system-ui, sans-serif';
export const STATE_PAD_X = 14;
export const STATE_MIN_W = 130;
export const STATE_MIN_H = 48;
const STATE_MAX_W = 320;
export const STATE_TITLE_H = 30;
export const STATE_LINE_H = 16;
export const STATE_BODY_PAD = 6;

const DOT = 24;
const JUNCTION = 16;
const CHOICE = 32;
const BAR = { width: 80, height: 8 };

export interface StateSizeInput {
  label: string;
  behaviours: readonly string[];
  fontSizeOverride?: number;
  fontFamilyOverride?: string;
  manualWidth?: number;
  manualHeight?: number;
}

/** Where the name and behaviours end, which is where a composite state's insides begin. */
export function stateHeaderHeight(behaviourCount: number): number {
  return STATE_TITLE_H + (behaviourCount ? behaviourCount * STATE_LINE_H + STATE_BODY_PAD * 2 : 0);
}

/** A state sizes itself to its name and behaviours unless given a bigger size. */
export function stateSize(vm: StateSizeInput): { width: number; height: number } {
  const fontSize = vm.fontSizeOverride ?? STATE_FONT;
  const fontFamily = vm.fontFamilyOverride ?? STATE_FONT_FAMILY;
  const widths = [
    measureTextWidth(vm.label, `bold ${fontSize}px ${fontFamily}`),
    ...vm.behaviours.map((line) => measureTextWidth(line, `${fontSize - 1}px ${fontFamily}`)),
  ];
  const width = Math.min(STATE_MAX_W, Math.max(STATE_MIN_W, Math.ceil(Math.max(...widths)) + STATE_PAD_X * 2));
  const height = Math.max(STATE_MIN_H, stateHeaderHeight(vm.behaviours.length));
  return {
    width: Math.max(width, vm.manualWidth ?? 0),
    height: Math.max(height, vm.manualHeight ?? 0),
  };
}

export function pseudostateSize(vertexType: StateVertexKind): { width: number; height: number } {
  if (vertexType === 'FORK' || vertexType === 'JOIN') return BAR;
  const side = vertexType === 'JUNCTION' ? JUNCTION : vertexType === 'CHOICE' ? CHOICE : DOT;
  return { width: side, height: side };
}
