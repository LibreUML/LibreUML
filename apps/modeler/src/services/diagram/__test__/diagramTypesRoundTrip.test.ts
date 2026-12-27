/**
 * A diagram exported on its own and imported again is the same diagram, for
 * every type, from a project file and from a standalone one, by either export.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportDiagram } from '../../projectIO.service';
import { getDiagramIOService } from '..';
import { openLumlFile } from '../../openFileService';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { extractDiagramModel } from '../../../utils/extractDiagramModel';
import { mergeStandaloneModel } from '../../../utils/mergeStandaloneModel';
import type { DiagramType, DiagramView, SemanticModel, VFSFile } from '../../../core/domain/vfs/vfs.types';

type Collections = Record<string, Record<string, Record<string, unknown>>>;

const empty = () => ({
  id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
  attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
  components: {}, nodes: {}, artifacts: {}, relations: {}, createdAt: 1, updatedAt: 1,
});

const node = (elementId: string, x = 0) => ({ id: `vn-${elementId}`, elementId, x, y: -40 });
const edge = (relationId: string) => ({ id: `ve-${relationId}`, relationId, waypoints: [] });

interface Case {
  type: DiagramType;
  model: Record<string, Record<string, object>>;
  /** Language of the architecture diagrams, when the repository says one. */
  language?: 'es';
  view: Partial<DiagramView>;
  /** Collections that must arrive, and how many of each. */
  expected: Record<string, number>;
}

const CASES: Case[] = [
  {
    type: 'ARCHITECTURE_DIAGRAM',
    model: {
      archElements: {
        user: { id: 'user', viewpoint: 'C4', type: 'PERSON', name: 'User' },
        shop: { id: 'shop', viewpoint: 'C4', type: 'SYSTEM', name: 'Shop' },
        web: { id: 'web', viewpoint: 'C4', type: 'CONTAINER', name: 'Web', parentId: 'shop' },
        other: { id: 'other', viewpoint: 'C4', type: 'SYSTEM', name: 'Unrelated' },
      },
      // The line between the two boxes stands for this relation into the shop.
      archRelations: { r1: { id: 'r1', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'web', label: 'Buys' } },
    },
    view: { archViewpoint: 'C4', archLevel: 'CONTEXT', nodes: [node('user'), node('shop', 300)], edges: [edge('agg:user>shop')] },
    expected: { archElements: 3, archRelations: 1 },
  },
  {
    // The context of one system: the subject travels even with nothing else named.
    type: 'ARCHITECTURE_DIAGRAM',
    language: 'es',
    model: {
      archElements: {
        user: { id: 'user', viewpoint: 'C4', type: 'PERSON', name: 'User' },
        shop: { id: 'shop', viewpoint: 'C4', type: 'SYSTEM', name: 'Shop' },
      },
      archRelations: { r1: { id: 'r1', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'shop', label: 'Buys' } },
    },
    view: { archViewpoint: 'C4', archLevel: 'SYSTEM_CONTEXT', archScopeId: 'shop', nodes: [node('user'), node('shop', 300)], edges: [edge('rel:r1')] },
    expected: { archElements: 2, archRelations: 1 },
  },
  {
    // Part of a level: what it is for travels, even while it is not drawn.
    type: 'ARCHITECTURE_DIAGRAM',
    model: {
      archElements: {
        shop: { id: 'shop', viewpoint: 'C4', type: 'SYSTEM', name: 'Shop' },
        web: { id: 'web', viewpoint: 'C4', type: 'CONTAINER', name: 'Web', parentId: 'shop' },
        api: { id: 'api', viewpoint: 'C4', type: 'CONTAINER', name: 'Api', parentId: 'shop' },
        mail: { id: 'mail', viewpoint: 'C4', type: 'CONTAINER', name: 'Mail', parentId: 'shop' },
      },
    },
    view: { archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'shop', archOnly: ['web', 'api'], nodes: [node('web')], edges: [] },
    expected: { archElements: 3 },
  },
  {
    // A story: the scenario, who takes part and what contains them all travel.
    type: 'ARCHITECTURE_DIAGRAM',
    model: {
      useCases: { u: { id: 'u', name: 'Buy' } },
      archElements: {
        user: { id: 'user', viewpoint: 'C4', type: 'PERSON', name: 'User' },
        shop: { id: 'shop', viewpoint: 'C4', type: 'SYSTEM', name: 'Shop' },
        web: { id: 'web', viewpoint: 'C4', type: 'CONTAINER', name: 'Web', parentId: 'shop' },
        other: { id: 'other', viewpoint: 'C4', type: 'SYSTEM', name: 'Unrelated' },
      },
      archScenarios: {
        sc: { id: 'sc', viewpoint: 'C4', name: 'Buying', traces: ['u'], steps: [{ id: 's1', sourceId: 'user', targetId: 'web', label: 'Orders' }] },
        untold: { id: 'untold', viewpoint: 'C4', name: 'Another story', steps: [] },
      },
    },
    view: { archViewpoint: 'C4', archLevel: 'DYNAMIC', archScenarioId: 'sc', nodes: [node('user'), node('web', 300)], edges: [edge('step:user>web')] },
    expected: { archElements: 3, archScenarios: 1, useCases: 1 },
  },
  {
    // Where it runs: the environment, its node, the copies and what they are copies of.
    type: 'ARCHITECTURE_DIAGRAM',
    model: {
      archElements: {
        shop: { id: 'shop', viewpoint: 'C4', type: 'SYSTEM', name: 'Shop' },
        web: { id: 'web', viewpoint: 'C4', type: 'CONTAINER', name: 'Web', parentId: 'shop' },
        api: { id: 'api', viewpoint: 'C4', type: 'CONTAINER', name: 'Api', parentId: 'shop' },
        prod: { id: 'prod', viewpoint: 'C4', type: 'ENVIRONMENT', name: 'Production' },
        host: { id: 'host', viewpoint: 'C4', type: 'DEPLOYMENT_NODE', name: 'Host', parentId: 'prod', replicas: 3 },
        iweb: { id: 'iweb', viewpoint: 'C4', type: 'INSTANCE', name: 'Web', parentId: 'host', instanceOf: 'web' },
        iapi: { id: 'iapi', viewpoint: 'C4', type: 'INSTANCE', name: 'Api', parentId: 'host', instanceOf: 'api' },
        qa: { id: 'qa', viewpoint: 'C4', type: 'ENVIRONMENT', name: 'Unrelated' },
      },
      archRelations: { r1: { id: 'r1', viewpoint: 'C4', type: 'USES', sourceId: 'web', targetId: 'api', label: 'Calls' } },
    },
    view: { archViewpoint: 'C4', archLevel: 'DEPLOYMENT', archScopeId: 'prod', nodes: [node('host'), node('iweb', 300), node('iapi', 600)], edges: [edge('agg:iweb>iapi')] },
    expected: { archElements: 7, archRelations: 1 },
  },
  {
    type: 'USE_CASE_DIAGRAM',
    model: {
      actors: { a: { id: 'a', kind: 'ACTOR', name: 'Buyer' } },
      useCases: { u: { id: 'u', kind: 'USE_CASE', name: 'Pay' }, spare: { id: 'spare', kind: 'USE_CASE', name: 'Spare' } },
      relations: { r: { id: 'r', kind: 'ASSOCIATION', sourceId: 'a', targetId: 'u' } },
    },
    view: { nodes: [node('a'), node('u', 200)], edges: [edge('r')] },
    expected: { actors: 1, useCases: 1, relations: 1 },
  },
  {
    type: 'ACTIVITY_DIAGRAM',
    model: {
      activities: { act: { id: 'act', name: 'Checkout' } },
      activityNodes: {
        n1: { id: 'n1', activityId: 'act', activityType: 'ACTION', name: 'Pay' },
        n2: { id: 'n2', activityId: 'act', activityType: 'ACTION', name: 'Ship' },
      },
      activityPartitions: { lane: { id: 'lane', activityId: 'act', name: 'Shop' } },
      relations: { f: { id: 'f', kind: 'CONTROL_FLOW', sourceId: 'n1', targetId: 'n2' } },
    },
    view: { nodes: [node('n1'), node('n2', 200)], edges: [edge('f')] },
    expected: { activities: 1, activityNodes: 2, activityPartitions: 1, relations: 1 },
  },
  {
    // The machine travels with its states, the one inside another included.
    type: 'STATE_MACHINE_DIAGRAM',
    model: {
      classes: { order: { id: 'order', kind: 'CLASS', name: 'Order', attributeIds: [], operationIds: [] } },
      stateMachines: { m1: { id: 'm1', kind: 'STATE_MACHINE', name: 'Order', contextClassifierId: 'order' } },
      stateVertices: {
        start: { id: 'start', kind: 'STATE_VERTEX', vertexType: 'INITIAL', stateMachineId: 'm1', name: '' },
        open: { id: 'open', kind: 'STATE_VERTEX', vertexType: 'STATE', stateMachineId: 'm1', name: 'Open', entry: 'lock()' },
        // Nested and not drawn: it is part of the state that is.
        inner: { id: 'inner', kind: 'STATE_VERTEX', vertexType: 'STATE', stateMachineId: 'm1', name: 'Editing', parentStateId: 'open' },
      },
      relations: { t: { id: 't', kind: 'TRANSITION', sourceId: 'start', targetId: 'open', effect: 'log()' } },
    },
    view: { nodes: [node('start'), node('open', 200)], edges: [edge('t')] },
    expected: { stateMachines: 1, stateVertices: 3, relations: 1 },
  },
  {
    // What a node holds travels with it, drawn or not.
    type: 'DEPLOYMENT_DIAGRAM',
    model: {
      nodes: {
        server: { id: 'server', kind: 'NODE', nodeType: 'DEVICE', name: 'Server', deployedComponents: [] },
        jvm: { id: 'jvm', kind: 'NODE', nodeType: 'EXECUTION_ENVIRONMENT', name: 'JVM', parentNodeId: 'server', deployedComponents: [] },
      },
      artifacts: { war: { id: 'war', kind: 'ARTIFACT', name: 'shop', fileName: 'shop.war' } },
      relations: { d: { id: 'd', kind: 'DEPLOYMENT', sourceId: 'war', targetId: 'server' } },
    },
    view: { nodes: [node('server'), node('war', 200)], edges: [edge('d')] },
    expected: { nodes: 2, artifacts: 1, relations: 1 },
  },
  {
    // A component's parts travel with it, drawn or not, with the interfaces its lines reach.
    type: 'COMPONENT_DIAGRAM',
    model: {
      components: {
        shop: { id: 'shop', kind: 'COMPONENT', name: 'Shop', providedInterfaces: [], requiredInterfaces: [] },
        cart: { id: 'cart', kind: 'COMPONENT', name: 'Cart', parentComponentId: 'shop', providedInterfaces: [], requiredInterfaces: [] },
      },
      interfaces: { pay: { id: 'pay', kind: 'INTERFACE', name: 'Payments', operationIds: [] } },
      relations: { u: { id: 'u', kind: 'USAGE', sourceId: 'shop', targetId: 'pay' } },
    },
    view: { nodes: [node('shop'), node('pay', 300)], edges: [edge('u')] },
    expected: { components: 2, interfaces: 1, relations: 1 },
  },
  {
    // An object keeps its class and the values it inherits attributes for.
    type: 'OBJECT_DIAGRAM',
    model: {
      classes: {
        person: { id: 'person', kind: 'CLASS', name: 'Person', attributeIds: ['born'], operationIds: [] },
        client: { id: 'client', kind: 'CLASS', name: 'Client', attributeIds: [], operationIds: [] },
      },
      attributes: { born: { id: 'born', kind: 'ATTRIBUTE', name: 'born', type: 'int', visibility: 'private' } },
      objectInstances: {
        ana: { id: 'ana', kind: 'OBJECT_INSTANCE', name: 'ana', classifierId: 'client', slots: { born: '1990' } },
        bob: { id: 'bob', kind: 'OBJECT_INSTANCE', name: 'bob', slots: {} },
      },
      relations: {
        g: { id: 'g', kind: 'GENERALIZATION', sourceId: 'client', targetId: 'person' },
        l: { id: 'l', kind: 'ASSOCIATION', sourceId: 'ana', targetId: 'bob' },
      },
    },
    view: { nodes: [node('ana'), node('bob', 300)], edges: [edge('l')] },
    expected: { objectInstances: 2, classes: 2, attributes: 1, relations: 2 },
  },
  {
    type: 'SEQUENCE_DIAGRAM',
    model: {
      lifelines: { l1: { id: 'l1', name: 'a' }, l2: { id: 'l2', name: 'b' } },
      messages: { msg: { id: 'msg', name: 'hello', sourceLifelineId: 'l1', targetLifelineId: 'l2', order: 1 } },
      activations: { bar: { id: 'bar', lifelineId: 'l2', startMessageId: 'msg' } },
    },
    view: { nodes: [node('l1'), node('l2', 200)], edges: [] },
    expected: { lifelines: 2, messages: 1, activations: 1 },
  },
  {
    type: 'ER_DIAGRAM',
    model: {
      erEntities: { e: { id: 'e', kind: 'ER_ENTITY', name: 'Order', attributeIds: ['k'] } },
      erAttributes: { k: { id: 'k', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true } },
    },
    view: { nodes: [node('e')], edges: [] },
    expected: { erEntities: 1, erAttributes: 1 },
  },
];

const modelOf = (c: Case) => {
  const model = empty() as unknown as Collections;
  for (const [key, entries] of Object.entries(c.model)) model[key] = structuredClone(entries) as never;
  if (c.language) (model as unknown as SemanticModel).archLanguage = c.language;
  return model as unknown as SemanticModel;
};

const sizes = (model: SemanticModel, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, Object.keys((model as unknown as Collections)[k] ?? {}).length]));

/** Every id the view names exists in the model it now belongs to. */
function expectComplete(file: VFSFile, model: SemanticModel) {
  const view = file.content as DiagramView;
  const has = (id: string) => Object.values(model as unknown as Collections).some((c) => c && typeof c === 'object' && id in c);
  for (const n of view.nodes) expect(has(n.elementId), `element ${n.elementId}`).toBe(true);
  for (const e of view.edges) {
    if (!/^(agg|step):/.test(e.relationId)) expect(has(e.relationId.replace(/^rel:/, '')), `line ${e.relationId}`).toBe(true);
  }
}

describe.each(CASES)('$type on its own', (c) => {
  let blob: Blob | undefined;

  const load = (standalone: boolean) => {
    const file = {
      id: 'f', type: 'FILE', name: 'D.luml', parentId: null, extension: '.luml', diagramType: c.type,
      isExternal: false, standalone, createdAt: 1, updatedAt: 1,
      content: { diagramId: 'f', archAutoName: 'D.luml', ...structuredClone(c.view) },
      ...(standalone ? { localModel: modelOf(c) } : {}),
    } as unknown as VFSFile;
    const global = standalone ? (empty() as unknown as SemanticModel) : modelOf(c);
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { f: file },
      createdAt: 1, updatedAt: 1, semanticModel: global,
    });
    useModelStore.setState({ model: global });
  };

  beforeEach(() => {
    blob = undefined;
    vi.stubGlobal('URL', { createObjectURL: (b: Blob) => { blob = b; return 'blob:x'; }, revokeObjectURL: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  const exporters = {
    'the File menu': () => exportDiagram('f'),
    'the export window': () => getDiagramIOService().exportDiagram('f'),
  };

  describe.each(Object.entries(exporters))('exported from %s', (_name, run) => {
    it.each([
      ['a project file', 'project', false],
      ['a standalone file', 'standalone', true],
    ] as const)('of %s arrives whole', async (_label, mode, standalone) => {
      load(standalone);
      await run();
      await openLumlFile(new File([blob!], 'd.luml'), mode);

      const nodes = Object.values(useVFSStore.getState().project!.nodes);
      const imported = nodes.find((n) => n.type === 'FILE' && n.id !== 'f' && (n as VFSFile).extension === '.luml') as VFSFile;
      expect(imported.diagramType).toBe(c.type);
      expect((imported.content as DiagramView).nodes).toHaveLength(c.view.nodes!.length);
      expect((imported.content as DiagramView).archLevel).toBe(c.view.archLevel);
      expect((imported.content as DiagramView).archAutoName).toBe('D.luml');

      const target = mode === 'standalone' ? imported.localModel! : useModelStore.getState().model!;
      expectComplete(imported, target);
      // Lines named after their ends, and the story told, follow the new ids.
      const told = imported.content as DiagramView;
      for (const e of told.edges) {
        for (const id of e.relationId.match(/^(agg|step):(.+)>(.+)$/)?.slice(2) ?? []) expect(target.archElements![id], e.relationId).toBeDefined();
      }
      // What a partial view is for follows the new ids.
      const named = (ids: string[] = [], from: Partial<SemanticModel>) => ids.map((id) => from.archElements![id].name);
      expect(named(told.archOnly, target)).toEqual(named(c.view.archOnly, c.model as Partial<SemanticModel>));
      // Copies still name their originals, wherever both landed.
      const copies = Object.values(target.archElements ?? {}).filter((e) => e.instanceOf !== undefined);
      for (const copy of copies) expect(target.archElements![copy.instanceOf!].name).toBe(copy.name);
      expect(copies.length > 0).toBe(c.view.archLevel === 'DEPLOYMENT');
      if (c.view.archScenarioId) {
        const story = target.archScenarios![told.archScenarioId!];
        expect(target.archElements![story.steps[0].sourceId].name).toBe('User');
        expect(target.useCases![story.traces![0]].name).toBe('Buy');
      }
      // A copy of exactly what the diagram needs, next to what was there.
      const before = standalone ? 0 : 1;
      // An architecture arriving in a project that had none keeps the language it was drawn in.
      const arrivesAnew = standalone && c.type === 'ARCHITECTURE_DIAGRAM';
      expect(target.archLanguage).toBe(c.language ?? (arrivesAnew ? 'en' : undefined));
      for (const [key, count] of Object.entries(c.expected)) {
        const original = Object.keys(c.model[key] ?? {}).length;
        expect(sizes(target, [key])[key], key).toBe(count + before * original);
      }
    });
  });
});

describe('what travels with a diagram', () => {
  it('leaves behind what the diagram does not use', () => {
    const c = CASES.find((x) => x.type === 'USE_CASE_DIAGRAM')!;
    const partial = extractDiagramModel(c.view as DiagramView, modelOf(c));
    expect(Object.keys(partial.useCases)).toEqual(['u']);
  });

  it('a package brings itself, not everything it holds', () => {
    const model = empty() as unknown as Collections;
    model.packages = { pkg: { id: 'pkg', name: 'p', classIds: ['c'] } };
    model.classes = { c: { id: 'c', name: 'C', packageId: 'pkg', attributeIds: [], operationIds: [] } };
    const partial = extractDiagramModel({ nodes: [node('pkg')], edges: [] } as unknown as DiagramView, model as unknown as SemanticModel);
    expect(Object.keys(partial.packages)).toEqual(['pkg']);
    expect(Object.keys(partial.classes)).toEqual([]);
  });

  it('adding an opened standalone diagram to the project keeps what it opens, hides and draws', () => {
    const local = modelOf(CASES[0]);
    const view = {
      diagramId: 'f', archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'shop',
      archHidden: { user: node('user') }, nodes: [node('web')], edges: [edge('rel:r1')],
    } as unknown as DiagramView;
    const out = mergeStandaloneModel(local, view);
    const id = (old: string) => out.idMap.get(old)!;
    expect(out.view).toMatchObject({
      archScopeId: id('shop'),
      nodes: [{ elementId: id('web') }],
      edges: [{ relationId: `rel:${id('r1')}` }],
    });
    expect(Object.keys(out.view!.archHidden!)).toEqual([id('user')]);
    expect(out.view!.archHidden![id('user')].elementId).toBe(id('user'));
  });
});
