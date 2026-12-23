/**
 * Acceptance of the architecture diagrams in a real browser: every diagram of
 * two real systems exports to SVG with what it has to show. Set ACCEPTANCE_OUT
 * to keep the files and look at them.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from './fixtures';
import { libreuml, expenses } from '../src/core/architecture/__tests__/acceptanceModels';
import { acceptanceProject } from '../src/features/diagram/actions/__tests__/acceptanceProject';

const OUT = process.env.ACCEPTANCE_OUT;

for (const system of [expenses(), libreuml()]) {
  const { project, model } = acceptanceProject(system);

  for (const diagram of system.diagrams) {
    test(`${diagram.name} exports with all it has to show`, async ({ page }) => {
      await page.goto('/__e2e');
      await page.waitForFunction(() => !!window.__libreumlE2E);
      await page.evaluate(
        ([p, m, id]) => (window.__libreumlE2E as unknown as { loadArchitecture: (p: unknown, m: unknown, id: string) => void }).loadArchitecture(p, m, id as string),
        [project, model, diagram.id] as const,
      );
      const svg = () => page.evaluate(() => (window.__libreumlE2E as unknown as { exportSvg: () => string }).exportSvg());
      for (const text of diagram.shows) await expect.poll(svg, { message: text }).toContain(`>${text}<`);

      const out = await svg();
      expect(out).toContain('>Leyenda<');
      expect(out).not.toMatch(/>(Key|Software System|Deployment node|Relationship)</);
      if (OUT) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(`${OUT}/${diagram.id}.svg`, out, 'utf8');
      }
    });
  }
}
