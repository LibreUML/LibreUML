/**
 * The two things C4 asks a diagram to say about itself: its title, and at the
 * container and component levels, the boundary of what was opened.
 */

export interface Box { x: number; y: number; width: number; height: number }

const PAD = 28;
/** Room under the parts for the name and kind of the boundary. */
const LABEL_H = 44;

export function archTitle(level: string | undefined, scopeName: string | undefined): string {
  const kind = level === 'CONTAINER' ? 'Container' : level === 'COMPONENT' ? 'Component' : 'System Context';
  return scopeName ? `${kind} diagram: ${scopeName}` : `${kind} diagram`;
}

/** The rectangle around the parts of the opened element; none while it has no part drawn. */
export function archFrame(inside: readonly Box[]): Box | null {
  if (inside.length === 0) return null;
  const left = Math.min(...inside.map((b) => b.x));
  const top = Math.min(...inside.map((b) => b.y));
  const right = Math.max(...inside.map((b) => b.x + b.width));
  const bottom = Math.max(...inside.map((b) => b.y + b.height));
  return { x: left - PAD, y: top - PAD, width: right - left + PAD * 2, height: bottom - top + PAD + LABEL_H };
}
