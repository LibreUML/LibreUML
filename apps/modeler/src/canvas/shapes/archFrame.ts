/**
 * The two things C4 asks a diagram to say about itself: its title, and at the
 * container and component levels, the boundary of what was opened.
 */

import type { ArchLanguage } from '../../core/architecture';
import { archNotation } from './archNotation';

export interface Box { x: number; y: number; width: number; height: number }

const PAD = 28;
/** Room under the parts for the name and kind of the boundary. */
const LABEL_H = 44;

export function archTitle(level: string | undefined, scopeName: string | undefined, language: ArchLanguage = 'en', partial = false): string {
  const words = archNotation(language);
  const titles = words.title;
  const title = (titles as Record<string, string>)[level ?? 'CONTEXT'] ?? titles.CONTEXT;
  const full = scopeName ? `${title}: ${scopeName}` : title;
  // Whoever reads it has to know that there is more.
  return partial ? `${full} (${words.partial})` : full;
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

/** Space left between the boundary and what is moved off it. */
const GAP = 16;

/** Where a box that touches the boundary goes — the shortest way out — or null if it is clear. */
export function clearOfFrame(frame: Box, box: Box): { x: number; y: number } | null {
  const apart =
    box.x >= frame.x + frame.width || box.x + box.width <= frame.x ||
    box.y >= frame.y + frame.height || box.y + box.height <= frame.y;
  if (apart) return null;
  const ways = [
    { x: frame.x - GAP - box.width, y: box.y },
    { x: frame.x + frame.width + GAP, y: box.y },
    { x: box.x, y: frame.y - GAP - box.height },
    { x: box.x, y: frame.y + frame.height + GAP },
  ];
  const distance = (p: { x: number; y: number }) => Math.abs(p.x - box.x) + Math.abs(p.y - box.y);
  return ways.reduce((best, way) => (distance(way) < distance(best) ? way : best));
}
