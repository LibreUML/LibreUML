import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { XMI_SAMPLES } from './xmiSamples';

/** Attributes that hold text or numbers; all others hold ids. */
const VALUES = new Set([
  'xmi:id', 'xmi:type', 'name', 'value', 'key', 'visibility', 'direction', 'aggregation', 'kind', 'mode', 'messageSort',
  'interactionOperator', 'fileName', 'exporter', 'exporterVersion',
]);

describe.each(Object.entries(XMI_SAMPLES))('the XMI of a full %s diagram', (name, build) => {
  const xmi = build();
  const doc = new DOMParser().parseFromString(xmi, 'application/xml');
  const model = doc.getElementsByTagName('uml:Model')[0];
  const all = [...(model?.getElementsByTagName('*') ?? [])];

  it('is well formed', () => {
    // How the files for scripts/xmi-check are made.
    if (process.env.XMI_OUT) {
      mkdirSync(process.env.XMI_OUT, { recursive: true });
      writeFileSync(join(process.env.XMI_OUT, `${name}.uml`), xmi);
    }
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(all.length).toBeGreaterThan(5);
  });

  it('has every id once, and refers to nothing that is not in it', () => {
    const ids = all.flatMap((e) => e.getAttribute('xmi:id') ?? []);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);

    const known = new Set(ids);
    const lost = all.filter((e) => e.tagName !== 'eAnnotations').flatMap((e) => [...e.attributes]
      .filter((a) => !VALUES.has(a.name) && a.value !== 'true')
      .flatMap((a) => a.value.split(' ').filter((id) => !known.has(id)).map((id) => `${e.getAttribute('xmi:id')} ${a.name}=${id}`)));
    expect(lost).toEqual([]);
  });
});

describe('the XMI of a use case diagram', () => {
  const doc = new DOMParser().parseFromString(XMI_SAMPLES.useCase(), 'application/xml');
  const get = (id: string, attribute: string) => [...doc.getElementsByTagName('*')].find((e) => e.getAttribute('xmi:id') === id)!.getAttribute(attribute);

  it('makes the system the subject of the cases drawn in it', () => {
    expect([get('buy', 'subject'), get('system', 'useCase')]).toEqual(['system', 'buy signIn coupon buyFast']);
  });

  it('extends at a point of the case being extended, made up when it lists none', () => {
    expect(get('buy_ep0', 'name')).toBe('at payment');
    expect([get('uCoupon', 'extensionLocation'), get('uBare', 'extensionLocation')]).toEqual(['buy_ep0', 'signIn_ep0']);
  });
});
