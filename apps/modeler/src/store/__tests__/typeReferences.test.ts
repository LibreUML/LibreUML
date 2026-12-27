/** The types of attributes and operations follow their class, on both surfaces. */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../model.store';
import { standaloneModelOps, getLocalModel, ensureLocalModel } from '../standaloneModelOps';
import { useVFSStore } from '../project-vfs.store';
import { undoManager } from '../../core/undo/instance';
import { deleteElement } from '../../features/diagram/actions/deleteElement';
import { extractDiagramModel } from '../../utils/extractDiagramModel';
import { mergeStandaloneModel } from '../../utils/mergeStandaloneModel';
import type { ModelOperations } from '../modelOps';
import type { IRAttribute, IROperation, SemanticModel } from '../../core/domain/vfs/vfs.types';

const FILE_ID = 'standalone-types-file';

const load = (nodes: Record<string, unknown>) => useVFSStore.getState().loadProject({
  id: 'proj-types', projectName: 'Test', version: '1.0.0', domainModelId: 'types-model', nodes, createdAt: 1, updatedAt: 1,
} as never);

function freshStandaloneFile() {
  load({
    [FILE_ID]: {
      id: FILE_ID, name: 'Loose.luml', type: 'FILE', parentId: null, diagramType: 'CLASS_DIAGRAM',
      extension: '.luml', isExternal: false, standalone: true,
      content: { diagramId: FILE_ID, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
    },
  });
  ensureLocalModel(FILE_ID);
}

const SURFACES: Array<{ name: string; scope: string; reset: () => void; model: () => SemanticModel; ops: () => ModelOperations }> = [
  {
    name: 'project model',
    scope: 'global',
    reset: () => {
      load({});
      useModelStore.getState().resetModel();
      useModelStore.getState().initModel('types-model');
    },
    model: () => useModelStore.getState().model as SemanticModel,
    ops: () => useModelStore.getState(),
  },
  { name: 'standalone file', scope: FILE_ID, reset: freshStandaloneFile, model: () => getLocalModel(FILE_ID) as SemanticModel, ops: () => standaloneModelOps(FILE_ID) },
];

const attribute = (id: string, type: string): IRAttribute => ({ id, kind: 'ATTRIBUTE', name: id, type, visibility: 'private' });
const operation = (id: string, returnType: string, ...params: string[]): IROperation =>
  ({ id, kind: 'OPERATION', name: id, returnType, parameters: params.map((type, i) => ({ name: `p${i}`, type })), visibility: 'public' });

describe.each(SURFACES)('type references — $name', ({ scope, reset, model, ops }) => {
  beforeEach(reset);

  const newClass = (name: string, packageName?: string) =>
    ops().createClass({ name, attributeIds: [], operationIds: [], ...(packageName ? { packageName } : {}) });
  const typeOf = (id: string) => model().attributes[id].type;
  const remove = (id: string) => deleteElement(id, scope === 'global' ? undefined : scope);

  it('renames every mention of a class, and one undo puts them all back', () => {
    const person = newClass('Persona');
    const house = newClass('Casa');
    ops().setElementMembers(house,
      [attribute('owner', 'Persona'), attribute('list', 'Map<String, Persona[]>'), attribute('other', 'Personaje')],
      [operation('who', 'Persona', 'List<? extends Persona>', 'int')]);

    ops().updateClass(person, { name: 'Cliente' });
    expect([typeOf('owner'), typeOf('list'), typeOf('other')]).toEqual(['Cliente', 'Map<String, Cliente[]>', 'Personaje']);
    expect(model().operations.who.returnType).toBe('Cliente');
    expect(model().operations.who.parameters.map((p) => p.type)).toEqual(['List<? extends Cliente>', 'int']);

    undoManager.undo(scope);
    expect(model().classes[person].name).toBe('Persona');
    expect([typeOf('owner'), typeOf('list')]).toEqual(['Persona', 'Map<String, Persona[]>']);
    undoManager.redo(scope);
    expect(typeOf('owner')).toBe('Cliente');
  });

  it('follows interfaces and enumerations too, and names with spaces', () => {
    const pay = ops().createInterface({ name: 'Pago', operationIds: [] });
    const state = ops().createEnum({ name: 'Estado 1', literals: [] });
    const house = newClass('Casa');
    ops().setElementMembers(house, [attribute('medium', 'Pago'), attribute('state', 'Estado 1')], []);
    ops().updateInterface(pay, { name: 'Cobro' });
    ops().updateEnum(state, { name: 'Fase' });
    expect([typeOf('medium'), typeOf('state')]).toEqual(['Cobro', 'Fase']);
  });

  it('keeps meaning the same class after a namesake appears', () => {
    const first = newClass('Persona');
    const house = newClass('Casa');
    ops().setElementMembers(house, [attribute('owner', 'Persona')], []);
    const second = newClass('Persona');
    // Only the stored reference says which of the two it was.
    ops().updateClass(first, { name: 'Cliente' });
    expect(typeOf('owner')).toBe('Cliente');
    ops().updateClass(second, { name: 'Otra' });
    expect(typeOf('owner')).toBe('Cliente');
  });

  it('means the class of its own package when two are named alike', () => {
    const sales = newClass('Persona', 'ventas');
    const staff = newClass('Persona', 'rrhh');
    const house = newClass('Casa', 'rrhh');
    ops().setElementMembers(house, [attribute('owner', 'Persona')], []);
    ops().updateClass(staff, { name: 'Empleado' });
    expect(typeOf('owner')).toBe('Empleado');
    ops().updateClass(sales, { name: 'Comprador' });
    expect(typeOf('owner')).toBe('Empleado');
  });

  it('follows a type written before the class existed, and a class naming itself', () => {
    const house = newClass('Casa');
    ops().setElementMembers(house, [attribute('owner', 'Persona'), attribute('next', 'Casa')], []);
    const person = newClass('Persona');
    ops().updateClass(person, { name: 'Cliente' });
    ops().updateClass(house, { name: 'Hogar' });
    expect([typeOf('owner'), typeOf('next')]).toEqual(['Cliente', 'Hogar']);
  });

  it('keeps the text, without the reference, when the class is deleted', () => {
    const person = newClass('Persona');
    const house = newClass('Casa');
    ops().setElementMembers(house, [attribute('owner', 'Persona')], []);
    remove(person);
    expect(typeOf('owner')).toBe('Persona');
    expect(model().attributes.owner.typeRefs).toBeUndefined();
    const again = newClass('Persona');
    expect(model().attributes.owner.typeRefs).toEqual({ Persona: again });
  });
});

describe('type references — a file saved before them', () => {
  it('follows the very first rename, matching by name', () => {
    load({});
    useModelStore.getState().loadModel({
      id: 'types-model', name: 'M', version: '1', createdAt: 0, updatedAt: 0, packages: {}, interfaces: {}, enums: {}, dataTypes: {},
      operations: {}, relations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {},
      classes: {
        person: { id: 'person', kind: 'CLASS', name: 'Persona', attributeIds: [], operationIds: [] },
        house: { id: 'house', kind: 'CLASS', name: 'Casa', attributeIds: ['owner'], operationIds: [] },
      },
      attributes: { owner: attribute('owner', 'Persona') },
    } as unknown as SemanticModel);
    useModelStore.getState().updateClass('person', { name: 'Cliente' });
    expect(useModelStore.getState().model!.attributes.owner.type).toBe('Cliente');
  });
});

describe('type references — a model that travels', () => {
  const model = {
    id: 'm', name: 'M', version: '1', createdAt: 0, updatedAt: 0, packages: {}, interfaces: {}, enums: {}, dataTypes: {},
    operations: {}, relations: {},
    classes: {
      person: { id: 'person', kind: 'CLASS', name: 'Persona', attributeIds: [], operationIds: [] },
      house: { id: 'house', kind: 'CLASS', name: 'Casa', attributeIds: ['owner'], operationIds: [] },
    },
    attributes: { owner: { ...attribute('owner', 'Persona'), typeRefs: { Persona: 'person' } } },
  } as unknown as SemanticModel;
  const view = (...ids: string[]) => ({ diagramId: 'd', edges: [], nodes: ids.map((id) => ({ id: `vn-${id}`, elementId: id, x: 0, y: 0 })) });

  it('exporting a diagram does not drag in the classes its types mention', () => {
    const alone = extractDiagramModel(view('house'), model);
    expect(Object.keys(alone.classes)).toEqual(['house']);
    expect(alone.attributes.owner.typeRefs).toBeUndefined();
    expect(extractDiagramModel(view('house', 'person'), model).attributes.owner.typeRefs).toEqual({ Persona: 'person' });
  });

  it('keeps pointing at the same class after the ids are renumbered', () => {
    let n = 0;
    const { elements } = mergeStandaloneModel(model, null, () => `new-${n++}`);
    const merged = Object.values(elements.attributes!)[0];
    expect(elements.classes![merged.typeRefs!.Persona].name).toBe('Persona');
  });
});
