/**
 * The seal is an alarm, not a lock: it tells that an accepted record was changed
 * from outside (a hand edit of the file, a bad merge). Anyone who can edit the
 * file can also recompute it, so it is a plain 53-bit digest (cyrb53), with no
 * claim of being cryptographic.
 */

import type { Decision } from './types';

/** Everything an accepted decision may no longer change, in a fixed order. */
function sealedContent(d: Decision): string {
  return JSON.stringify([
    d.number ?? null,
    d.decidedAt ?? null,
    d.title,
    d.context,
    d.decision,
    d.alternatives,
    d.consequences,
    d.supersedes ?? null,
    d.links.map((l) => [l.kind, l.id, l.label]),
    d.snapshots.map((s) => [s.diagramId, s.name, s.svg, s.takenAt]),
  ]);
}

function cyrb53(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export function computeSeal(d: Decision): string {
  return cyrb53(sealedContent(d));
}

export function isSealIntact(d: Decision): boolean {
  return d.seal === computeSeal(d);
}
