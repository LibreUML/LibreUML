import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * ADR-0021: the architecture core must run without the interface, so a CLI or
 * a skill can use it. This fails the day someone imports a UI library, a store
 * or anything from the canvas or the features into it.
 */
const ROOT = resolve(__dirname, '..');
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

describe('the architecture core stays independent of the interface', () => {
  const files = sources(ROOT);

  it('finds the sources it is meant to guard', () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });

  it.each(files.map((f) => [f.slice(ROOT.length + 1), f]))('%s imports no UI, store or canvas code', (_name, file) => {
    const text = readFileSync(file, 'utf8');
    for (const rule of FORBIDDEN) expect(text, `${file} matches ${rule}`).not.toMatch(rule);
  });
});
