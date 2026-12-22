/**
 * Decision register core (ADR-0023). Pure TypeScript: no React, Konva or Zustand.
 */
export * from './types';
export * from './register';
export * from './validate';
export { computeSeal, isSealIntact } from './seal';
