import { describe, it, expect } from 'vitest';
import { buildDeploymentXmi } from '../deploymentXmiExporter';
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';

const node = (id: string, extra: object = {}) => ({ id, kind: 'NODE', name: id, deployedComponents: [], ...extra });
const artifact = (id: string, extra: object = {}) => ({ id, kind: 'ARTIFACT', name: id, ...extra });
const component = (id: string) => ({ id, kind: 'COMPONENT', name: id, providedInterfaces: [], requiredInterfaces: [] });
const line = (id: string, kind: string, sourceId: string, targetId: string, extra: object = {}) =>
  ({ id, kind, sourceId, targetId, ...extra });

const model = () => ({
  id: 'model',
  nodes: {
    server: node('server', { nodeType: 'DEVICE' }),
    jvm: node('jvm', { nodeType: 'EXECUTION_ENVIRONMENT', parentNodeId: 'server' }),
    db: node('db'),
  },
  artifacts: {
    war: artifact('war', { parentNodeId: 'jvm', fileName: 'shop.war' }),
    sql: artifact('sql'),
    // Inside a node and no line: nesting alone deploys it.
    cfg: artifact('cfg', { parentNodeId: 'server' }),
  },
  components: { orders: component('orders') },
  relations: {
    path: line('path', 'ASSOCIATION', 'server', 'db', { name: 'JDBC' }),
    // Said twice: inside the node, and by the line.
    again: line('again', 'DEPLOYMENT', 'war', 'jvm'),
    deploy: line('deploy', 'DEPLOYMENT', 'sql', 'db'),
    builds: line('builds', 'MANIFESTATION', 'war', 'orders'),
    needs: line('needs', 'DEPENDENCY', 'war', 'sql'),
  },
}) as unknown as SemanticModel;

const view = (...ids: string[]) =>
  ({ nodes: ids.map((elementId) => ({ id: `vn-${elementId}`, elementId })) }) as unknown as DiagramView;

const parse = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  const all = Array.from(doc.getElementsByTagName('*'));
  const byId = (id: string) => all.find((el) => el.getAttribute('xmi:id') === id)!;
  const ofType = (type: string) => all.filter((el) => el.getAttribute('xmi:type') === type);
  return { doc, all, byId, ofType };
};

/** Every attribute that names another element names one that was written. */
function dangling(xml: string): string[] {
  const { all } = parse(xml);
  const ids = new Set(all.map((el) => el.getAttribute('xmi:id')));
  const refs = ['client', 'supplier', 'utilizedElement', 'deployedArtifact', 'location', 'type', 'memberEnd', 'association'];
  return all.flatMap((el) => refs.flatMap((ref) => (el.getAttribute(ref) ?? '').split(' ')
    .filter((id) => id && !ids.has(id))));
}

describe('deployment XMI', () => {
  it('writes each sort of node, nested as drawn', () => {
    const { byId } = parse(buildDeploymentXmi(model(), null, 'Shop'));

    expect(byId('server').getAttribute('xmi:type')).toBe('uml:Device');
    expect(byId('db').getAttribute('xmi:type')).toBe('uml:Node');
    expect(byId('jvm').getAttribute('xmi:type')).toBe('uml:ExecutionEnvironment');
    expect(byId('jvm').tagName).toBe('nestedNode');
    expect(byId('jvm').parentElement!.getAttribute('xmi:id')).toBe('server');
  });

  it('says once that an artifact is deployed, whether drawn inside or by «deploy»', () => {
    const { ofType } = parse(buildDeploymentXmi(model(), null, 'Shop'));

    expect(ofType('uml:Deployment').map((d) => [d.getAttribute('client'), d.getAttribute('deployedArtifact')]))
      .toEqual([['server', 'cfg'], ['jvm', 'war'], ['db', 'sql']]);
  });

  it('writes the artifact file, the manifestation, the path ends and the dependency', () => {
    const { byId, ofType } = parse(buildDeploymentXmi(model(), null, 'Shop'));

    expect(byId('war').getAttribute('fileName')).toBe('shop.war');
    expect(byId('builds').parentElement!.getAttribute('xmi:id')).toBe('war');
    expect(byId('builds').getAttribute('utilizedElement')).toBe('orders');
    expect(byId('path').getAttribute('name')).toBe('JDBC');
    expect([byId('path_endSource'), byId('path_endTarget')].map((e) => e.getAttribute('type'))).toEqual(['server', 'db']);
    expect(ofType('uml:Dependency').map((d) => d.getAttribute('client'))).toEqual(['war']);
  });

  it('takes what a drawn node holds, and refers to nothing it did not write', () => {
    const xml = buildDeploymentXmi(model(), view('server'), 'Shop');
    const { byId } = parse(xml);

    expect(byId('war')).toBeDefined();
    for (const left of ['db', 'sql', 'orders', 'path', 'builds', 'needs']) expect(byId(left)).toBeUndefined();
    expect(dangling(xml)).toEqual([]);
    expect(dangling(buildDeploymentXmi(model(), null, 'Shop'))).toEqual([]);
  });

  it('brings along what holds a drawn element', () => {
    const { byId } = parse(buildDeploymentXmi(model(), view('war'), 'Shop'));

    expect(byId('jvm').parentElement!.getAttribute('xmi:id')).toBe('server');
    expect(byId('db')).toBeUndefined();
  });

  it('escapes what was typed', () => {
    const odd = model();
    odd.artifacts!.war.name = 'a<b>&"c"';
    const { byId } = parse(buildDeploymentXmi(odd, null, 'Shop'));

    expect(byId('war').getAttribute('name')).toBe('a<b>&"c"');
  });
});
