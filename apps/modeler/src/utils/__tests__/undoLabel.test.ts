/** The undo history speaks the language of the interface, whatever step is recorded. */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import i18n from '../../i18n/config';
import es from '../../i18n/locales/es.json';
import { undoLabel } from '../undoLabel';

const SRC = resolve(__dirname, '../..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return /^(__tests?__|e2e|registry|i18n)$/.test(name) ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The name of a step, where one is recorded: as an argument or as a `label`. */
const RECORDED = /(?:\bcommit\(\s*|\bwithUndo\(\s*'(?:model|vfs)',\s*|\blabel(?::|\s*=)\s*)(['"`])([A-Z][a-z]+(?:[- ][^\n]*?)?)\1/g;
const { verb, noun, phrase } = es.undoStep as Record<'verb' | 'noun' | 'phrase', Record<string, string>>;

describe('undo step names', () => {
  beforeAll(async () => { await i18n.changeLanguage('es'); });

  it('reads as verb, kind and name', () => {
    expect(undoLabel('Create Class: Persona', i18n.t)).toBe('Crear clase: Persona');
    expect(undoLabel('Delete Use Case: Pagar: con tarjeta', i18n.t)).toBe('Eliminar caso de uso: Pagar: con tarjeta');
    expect(undoLabel('Remove from Diagram', i18n.t)).toBe('Quitar del diagrama');
    expect(undoLabel('Resize: ventas', i18n.t)).toBe('Redimensionar: ventas');
  });

  it("leaves the user's own words alone", () => {
    expect(undoLabel('Delete Pasarela v2.1', i18n.t)).toBe('Eliminar Pasarela v2.1');
    expect(undoLabel('Move A & B to Package: core.api', i18n.t)).toBe('Mover A & B al paquete: core.api');
    expect(undoLabel('Attach diagram to Usar una cola', i18n.t)).toBe('Adjuntar diagrama a Usar una cola');
    expect(undoLabel('Remove diagram from Usar una cola', i18n.t)).toBe('Quitar diagrama de Usar una cola');
    expect(undoLabel('Something else', i18n.t)).toBe('Something else');
  });

  it('knows every step the code records', () => {
    const unknown = new Set<string>();
    let seen = 0;
    for (const path of sources(SRC)) {
      const text = readFileSync(path, 'utf8');
      if (!/withUndo|undoTransaction|commit\(/.test(text)) continue;
      for (const [, , label] of text.matchAll(RECORDED)) {
        seen += 1;
        const head = label.split(': ')[0];
        const [first, ...others] = head.split(' ');
        const rest = others.join(' ');
        if (phrase[head] || (verb[first] && (!rest || rest.includes('${') || noun[rest]))) continue;
        unknown.add(`${head} (${path.slice(SRC.length + 1)})`);
      }
    }
    expect(seen).toBeGreaterThan(100);
    expect([...unknown]).toEqual([]);
  });
});
