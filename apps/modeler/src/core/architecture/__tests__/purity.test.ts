import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * ADR-0021: the architecture and decision cores must run without the interface, so a CLI or
 * a skill can use it. This fails the day someone imports a UI library, a store
 * or anything from the canvas or the features into it.
 */
const CORE = resolve(__dirname, '../..');
const ROOTS = ['architecture', 'decisions'].map((name) => join(CORE, name));
const FORBIDDEN = [
  /from\s+['"]react['"]/,
  /from\s+['"]react-dom/,
  /from\s+['"]konva/,
  /from\s+['"]react-konva/,
  /from\s+['"]zustand/,
  /from\s+['"](\.\.\/)+(store|canvas|features|components|hooks|services)\b/,
  /from\s+['"]@\//,
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === '__tests__' ? [] : sources(full);
    return full.endsWith('.ts') ? [full] : [];
  });
}

describe('the modelling cores stay independent of the interface', () => {
  const files = ROOTS.flatMap(sources);

  it('finds the sources it is meant to guard', () => {
    expect(files.length).toBeGreaterThanOrEqual(14);
  });

  it.each(files.map((f) => [f.slice(CORE.length + 1), f]))('%s imports no UI, store or canvas code', (_name, file) => {
    const text = readFileSync(file, 'utf8');
    for (const rule of FORBIDDEN) expect(text, `${file} matches ${rule}`).not.toMatch(rule);
  });
});
