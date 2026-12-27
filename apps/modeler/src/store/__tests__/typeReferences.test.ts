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
import { domainAttributeText } from '../../core/domain/vfs/typeReferences';
import type { IRAttribute, IRClass, IROperation, SemanticModel } from '../../core/domain/vfs/vfs.types';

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

  it('follows the exceptions of an operation and the limits of a generic class, not its parameters', () => {
    const failure = newClass('Fallo');
    const base = newClass('Base');
    newClass('K');
    const list = ops().createClass({ name: 'Lista', generics: '<T extends Base & Comparable<Base>, K>', attributeIds: [], operationIds: [] });
    ops().setElementMembers(list, [], [{ ...operation('get', 'void'), exceptions: ['Fallo', 'IOException'] }]);
    const generic = () => (model().classes[list] as IRClass).generics;

    ops().updateClass(failure, { name: 'Error' });
    ops().updateClass(base, { name: 'Raiz' });
    expect(model().operations.get.exceptions).toEqual(['Error', 'IOException']);
    expect(generic()).toBe('<T extends Raiz & Comparable<Raiz>, K>');
    expect((model().classes[list] as IRClass).typeRefs).toEqual({ Raiz: base });
    undoManager.undo(scope);
    expect(generic()).toBe('<T extends Base & Comparable<Base>, K>');
  });

  describe('attributes of a concept', () => {
    const concept = (name: string) => ops().createDomainEntity({ name, attributeIds: [] });
    const write = (entity: string, ...texts: string[]) =>
      ops().setDomainEntityAttributes(entity, texts.map((name, i) => ({ id: `a${i}`, kind: 'DOMAIN_ATTRIBUTE', name })));
    const texts = () => Object.values(model().domainAttributes!).map(domainAttributeText);

    it('are a name and a type, written as one text', () => {
      write(concept('Venta'), 'fecha', 'total : Dinero', 'hora: 10:30', 'lineas: Linea[]');
      expect(Object.values(model().domainAttributes!).map(({ name, type }) => [name, type])).toEqual([
        ['fecha', undefined], ['total', 'Dinero'], ['hora: 10:30', undefined], ['lineas', 'Linea[]'],
      ]);
    });

    it('mean another concept before the class of the same name', () => {
      const cls = newClass('Linea');
      const line = concept('Linea');
      write(concept('Venta'), 'lineas: Linea[]', 'otra: Dinero');
      expect(model().domainAttributes!.a0.typeRefs).toEqual({ Linea: line });
      ops().updateClass(cls, { name: 'Fila' });
      expect(texts()).toEqual(['lineas: Linea[]', 'otra: Dinero']);
      ops().updateDomainEntity(line, { name: 'Renglon' });
      expect(texts()).toEqual(['lineas: Renglon[]', 'otra: Dinero']);
      undoManager.undo(scope);
      expect(texts()).toEqual(['lineas: Linea[]', 'otra: Dinero']);
    });

    it('mean a class or an enumeration when no concept has the name', () => {
      const state = ops().createEnum({ name: 'Estado', literals: [] });
      write(concept('Venta'), 'estado: Estado');
      ops().updateEnum(state, { name: 'Fase' });
      expect(texts()).toEqual(['estado: Fase']);
    });

    it('go with their type into the class that is made from the concept', () => {
      const line = concept('Linea');
      const row = newClass('Fila');
      ops().updateDomainEntity(line, { classId: row });
      const sale = concept('Venta');
      write(sale, 'fecha', 'lineas: Linea[]', 'total: Dinero');
      const made = ops().createClassFor(sale)!;
      expect(model().classes[made].attributeIds.map((id) => [model().attributes[id].name, typeOf(id)])).toEqual([
        ['fecha', 'String'], ['lineas', 'Fila[]'], ['total', 'Dinero'],
      ]);
    });
  });

  it('a column follows an enumeration, and never a class that happens to share its name', () => {
    const state = ops().createEnum({ name: 'Estado', literals: [] });
    const cls = newClass('INT');
    const entity = ops().createErEntity({ name: 'Venta' });
    const column = ops().addErAttribute(entity, { name: 'estado', dataType: 'Estado' });
    const plain = ops().addErAttribute(entity, { name: 'n', dataType: 'INT' });
    ops().updateEnum(state, { name: 'Fase' });
    ops().updateClass(cls, { name: 'Entero' });
    expect(model().erAttributes![column].dataType).toBe('Fase');
    expect(model().erAttributes![plain].dataType).toBe('INT');
    undoManager.undo(scope);
    undoManager.undo(scope);
    expect(model().erAttributes![column].dataType).toBe('Estado');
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
