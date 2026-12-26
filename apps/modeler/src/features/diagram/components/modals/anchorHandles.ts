import type { LockedHandle } from '../../../../canvas/edges/geometry';

const VALID_HANDLES = new Set<string>(['T', 'B', 'L', 'R', 'TL', 'TR', 'BL', 'BR']);

/** A stored handle may be missing or from an older file. */
export function toSafeHandle(h: unknown, fallback: LockedHandle): LockedHandle {
  return typeof h === 'string' && VALID_HANDLES.has(h) ? (h as LockedHandle) : fallback;
}
