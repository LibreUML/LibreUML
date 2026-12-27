/** How big an object is drawn. */
import { measureTextWidth } from '../shapes/measureText';

export const OB_FONT = 13;
export const OB_SLOT_FONT = 12;
export const OB_FONT_FAMILY = 'Inter, ui-sans-serif, system-ui, sans-serif';
export const OB_PAD_X = 14;
export const OB_HEADER_H = 32;
export const OB_LINE_H = 17;
const MIN_W = 130;
const MAX_W = 340;

interface ObjectText {
  label: string;
  classifierName?: string;
  slots: { name: string; value: string }[];
  fontSizeOverride?: number;
  fontFamilyOverride?: string;
}

/** «name : Class», «: Class» for an anonymous object, «name» for an untyped one. */
export function objectHeading(vm: Pick<ObjectText, 'label' | 'classifierName'>): string {
  return vm.classifierName ? `${vm.label} : ${vm.classifierName}`.trim() : vm.label;
}

export const slotLine = (slot: { name: string; value: string }) => `${slot.name} = ${slot.value}`;

export function objectSize(vm: ObjectText): { width: number; height: number } {
  const family = vm.fontFamilyOverride ?? OB_FONT_FAMILY;
  const widest = Math.ceil(Math.max(
    measureTextWidth(objectHeading(vm), `bold ${vm.fontSizeOverride ?? OB_FONT}px ${family}`),
    ...vm.slots.map((s) => measureTextWidth(slotLine(s), `${OB_SLOT_FONT}px ${family}`)),
  ));
  return {
    width: Math.min(MAX_W, Math.max(MIN_W, widest + OB_PAD_X * 2)),
    height: OB_HEADER_H + (vm.slots.length > 0 ? vm.slots.length * OB_LINE_H + 8 : 0),
  };
}
