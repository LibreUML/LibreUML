/** How big nodes and artifacts are drawn. Shared by the shapes and by the layout of nested nodes. */
import { measureTextWidth } from '../shapes/measureText';
import type { DeploymentNodeKind } from '../../core/domain/vfs/vfs.types';

export const DP_FONT = 13;
export const DP_SMALL_FONT = 11;
export const DP_FONT_FAMILY = 'Inter, ui-sans-serif, system-ui, sans-serif';
export const DP_PAD_X = 14;
export const DP_LINE_H = 15;
export const DP_PAD_Y = 8;
const NODE_MIN_W = 160;
const NODE_MIN_H = 80;
const ARTIFACT_MIN_W = 140;
const ARTIFACT_MIN_H = 48;
const MAX_W = 320;
/** Room for the document mark in an artifact's corner. */
export const ARTIFACT_ICON_W = 16;

/** The keyword of each kind of node (UML 2.5 §19.4); a generic one has none. */
export const NODE_KEYWORD: Record<DeploymentNodeKind, string> = {
  NODE: '',
  DEVICE: '«device»',
  EXECUTION_ENVIRONMENT: '«executionEnvironment»',
};

interface TextInput {
  label: string;
  fontSizeOverride?: number;
  fontFamilyOverride?: string;
  manualWidth?: number;
  manualHeight?: number;
}

function widest(vm: TextInput, extras: readonly string[]): number {
  const fontFamily = vm.fontFamilyOverride ?? DP_FONT_FAMILY;
  return Math.ceil(Math.max(
    measureTextWidth(vm.label, `bold ${vm.fontSizeOverride ?? DP_FONT}px ${fontFamily}`),
    ...extras.map((line) => measureTextWidth(line, `${DP_SMALL_FONT}px ${fontFamily}`)),
  ));
}

/** Where a node's keyword and name end, which is where its insides begin. */
export function nodeHeaderHeight(nodeType: DeploymentNodeKind): number {
  return DP_PAD_Y * 2 + DP_LINE_H * (NODE_KEYWORD[nodeType] ? 2 : 1);
}

export function deploymentNodeSize(vm: TextInput & { nodeType: DeploymentNodeKind }): { width: number; height: number } {
  const width = Math.min(MAX_W, Math.max(NODE_MIN_W, widest(vm, [NODE_KEYWORD[vm.nodeType]]) + DP_PAD_X * 2));
  return {
    width: Math.max(width, vm.manualWidth ?? 0),
    height: Math.max(NODE_MIN_H, vm.manualHeight ?? 0),
  };
}

export function artifactSize(vm: TextInput & { fileName?: string }): { width: number; height: number } {
  const lines = ['«artifact»', ...(vm.fileName ? [vm.fileName] : [])];
  return {
    width: Math.min(MAX_W, Math.max(ARTIFACT_MIN_W, widest(vm, lines) + DP_PAD_X * 2 + ARTIFACT_ICON_W)),
    height: Math.max(ARTIFACT_MIN_H, DP_PAD_Y * 2 + DP_LINE_H * (lines.length + 1)),
  };
}

/** A component is sized like an artifact with nothing under its name, or larger when pulled. */
export function componentSize(vm: TextInput): { width: number; height: number } {
  const least = artifactSize({ ...vm, fileName: undefined });
  return {
    width: Math.max(least.width, vm.manualWidth ?? 0),
    height: Math.max(least.height, vm.manualHeight ?? 0),
  };
}

/** Where a component's keyword and name end, which is where its parts begin. */
export const COMPONENT_HEADER_HEIGHT = DP_PAD_Y * 2 + DP_LINE_H * 2;

/** The ball of an interface; its name hangs under it. */
export const BALL_SIZE = 24;
