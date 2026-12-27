/** The corner tab of a combined fragment: what it says and how wide it is. */
export const TAB_PAD_X = 6;
export const TAB_PAD_Y = 3;
export const TAB_FONT = 11;

/** IGNORE/CONSIDER carry their message set, written UML-style as `ignore {m1, m2}`. */
export function fragmentTabText(kind: string, messageSet?: string[]): string {
  const operator = kind.toLowerCase();
  return (kind === 'IGNORE' || kind === 'CONSIDER') && messageSet?.length
    ? `${operator} {${messageSet.join(', ')}}`
    : operator;
}

// Konva cannot measure text cheaply before drawing it, so it goes by its length.
export const fragmentTabWidth = (text: string): number => text.length * 7 + TAB_PAD_X * 2;
