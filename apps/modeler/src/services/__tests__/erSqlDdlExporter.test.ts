import { describe, it, expect } from 'vitest';
import { generateErSql, sqlIdentifier } from '../erSqlDdlExporter';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

type A = { name: string; isKey?: boolean; isPartialKey?: boolean; isMultivalued?: boolean; isDerived?: boolean; dataType?: string; attributeIds?: string[] };
type E = { name: string; attrs?: string[]; isWeak?: boolean };
type R = { name: string; attrs?: string[]; isIdentifying?: boolean; parts: [string, number, number | null, string?][] };

function model(entities: Record<string, E>, attrs: Record<string, A> = {}, rels: Record<string, R> = {}): SemanticModel {
  const relations: Record<string, unknown> = {};
  for (const [id, r] of Object.entries(rels)) {
    r.parts.forEach(([entity, min, max, role], i) => {
      relations[`${id}-${i}`] = {
        id: `${id}-${i}`, kind: 'ER_PARTICIPATION', sourceId: id, targetId: entity,
        erParticipation: { min, max, ...(role ? { role } : {}) },
      };
    });
  }
  return {
    erEntities: Object.fromEntries(Object.entries(entities).map(([id, e]) => [id, { id, kind: 'ER_ENTITY', name: e.name, isWeak: e.isWeak, attributeIds: e.attrs ?? [] }])),
    erAttributes: Object.fromEntries(Object.entries(attrs).map(([id, a]) => [id, { id, kind: 'ER_ATTRIBUTE', ...a }])),
    erRelationships: Object.fromEntries(Object.entries(rels).map(([id, r]) => [id, { id, kind: 'ER_RELATIONSHIP', name: r.name, isIdentifying: r.isIdentifying, attributeIds: r.attrs ?? [] }])),
    erSpecializations: {},
    relations,
  } as unknown as SemanticModel;
}

const keys = { sid: { name: 'id', isKey: true }, cid: { name: 'code', isKey: true, dataType: 'VARCHAR(10)' } };
const two = { S: { name: 'Student', attrs: ['sid'] }, C: { name: 'Course', attrs: ['cid'] } };

describe('sqlIdentifier', () => {
  it('strips accents, snake-cases and protects a leading digit', () => {
    expect(sqlIdentifier('Fecha de Inscripción')).toBe('fecha_de_inscripcion');
    expect(sqlIdentifier('OrderItem')).toBe('order_item');
    expect(sqlIdentifier('3D')).toBe('t_3_d');
    expect(sqlIdentifier('***')).toBe('unnamed');
  });
});

describe('a column typed with an enumeration of the project', () => {
  const withEnum = (entity: string, dataType: string) => {
    const m = model({ S: { name: entity, attrs: ['sid', 'st'] } }, { ...keys, st: { name: 'state', dataType } });
    m.enums = { e: { id: 'e', kind: 'ENUM', name: 'OrderState', literals: [{ name: 'OPEN' }, { name: "CAN'T" }] } } as never;
    m.erAttributes!.st.typeRefs = { OrderState: 'e' };
    return generateErSql(m);
  };

  it('creates the type before the tables, once', () => {
    const sql = withEnum('Order', 'OrderState');
    expect(sql).toContain("CREATE TYPE order_state AS ENUM ('OPEN', 'CAN''T');");
    expect(sql).toContain('  state order_state');
    expect(sql.indexOf('CREATE TYPE')).toBeLessThan(sql.indexOf('CREATE TABLE'));
    expect(withEnum('Order', 'OrderState[]')).toContain('  state order_state[]');
  });

  it('does not take the name of a table', () => {
    const sql = withEnum('Order State', 'OrderState');
    expect(sql).toContain('CREATE TYPE order_state_type AS ENUM');
    expect(sql).toContain('CREATE TABLE order_state (');
    expect(sql).toContain('  state order_state_type');
  });

  it('writes nothing for enumerations no column uses', () => {
    const m = model(two, keys);
    m.enums = { e: { id: 'e', kind: 'ENUM', name: 'OrderState', literals: [] } } as never;
    expect(generateErSql(m)).not.toContain('CREATE TYPE');
  });
});

describe('generateErSql', () => {
  it('1:N puts the foreign key on the side that takes part once', () => {
    const sql = generateErSql(model(two, keys, {
      R: { name: 'belongs', parts: [['S', 1, 1], ['C', 0, null]] },
    }));
    expect(sql).toContain('CREATE TABLE student (\n  id INTEGER NOT NULL,\n  course_code VARCHAR(10) NOT NULL,\n  PRIMARY KEY (id)\n);');
    expect(sql).toContain('FOREIGN KEY (course_code) REFERENCES course (code);');
    expect(sql.match(/CREATE TABLE/g)).toHaveLength(2);
  });

  it('1:1 makes the foreign key unique on the mandatory side', () => {
    const sql = generateErSql(model(two, keys, {
      R: { name: 'leads', parts: [['S', 0, 1], ['C', 1, 1]] },
    }));
    expect(sql).toContain('CREATE TABLE course (\n  code VARCHAR(10) NOT NULL,\n  student_id INTEGER NOT NULL,\n  PRIMARY KEY (code),\n  UNIQUE (student_id)\n);');
  });

  it('M:N with attributes becomes a bridge table keyed by both sides', () => {
    const sql = generateErSql(model(two, { ...keys, g: { name: 'grade', dataType: 'INT' } }, {
      R: { name: 'enrolls', attrs: ['g'], parts: [['S', 0, null], ['C', 1, null]] },
    }));
    expect(sql).toContain('CREATE TABLE enrolls (\n  student_id INTEGER NOT NULL,\n  course_code VARCHAR(10) NOT NULL,\n  grade INT,\n  PRIMARY KEY (student_id, course_code)\n);');
    expect(sql.match(/ON DELETE CASCADE/g)).toHaveLength(2);
  });

  it('weak entity: owner key plus partial key, cascade, no extra table', () => {
    const sql = generateErSql(model(
      { O: { name: 'Order', attrs: ['oid'] }, L: { name: 'Line', attrs: ['num'], isWeak: true } },
      { oid: { name: 'id', isKey: true }, num: { name: 'number', isPartialKey: true, dataType: 'INT' } },
      { R: { name: 'has', isIdentifying: true, parts: [['O', 1, null], ['L', 1, 1]] } },
    ));
    expect(sql).toContain('CREATE TABLE "order" (');
    expect(sql).toContain('CREATE TABLE line (\n  order_id INTEGER NOT NULL,\n  number INT NOT NULL,\n  PRIMARY KEY (order_id, number)\n);');
    expect(sql).toContain('REFERENCES "order" (id) ON DELETE CASCADE;');
    expect(sql.match(/CREATE TABLE/g)).toHaveLength(2);
  });

  it('flattens composites, gives multivalued attributes a table and skips derived ones', () => {
    const sql = generateErSql(model(
      { P: { name: 'Person', attrs: ['pid', 'addr', 'phone', 'age'] } },
      {
        pid: { name: 'id', isKey: true },
        addr: { name: 'address', attributeIds: ['street'] },
        street: { name: 'street' },
        phone: { name: 'phone', isMultivalued: true },
        age: { name: 'age', isDerived: true },
      },
    ));
    expect(sql).toContain('address_street VARCHAR(255)');
    expect(sql).toContain('-- derived attribute "age" is not stored');
    expect(sql).toContain('CREATE TABLE person_phone (\n  person_id INTEGER NOT NULL,\n  phone VARCHAR(255) NOT NULL,\n  PRIMARY KEY (person_id, phone)\n);');
    expect(sql).not.toContain('  age ');
  });

  it('recursive relationships use the role as column prefix', () => {
    const sql = generateErSql(model(
      { E: { name: 'Employee', attrs: ['eid'] } },
      { eid: { name: 'id', isKey: true } },
      { R: { name: 'supervises', parts: [['E', 0, null, 'boss'], ['E', 0, 1, 'subordinate']] } },
    ));
    expect(sql).toContain('boss_id INTEGER,');
    expect(sql).toContain('FOREIGN KEY (boss_id) REFERENCES employee (id);');
  });

  it('defers a mandatory reference to its own table so the first row can be inserted', () => {
    const sql = generateErSql(model(
      { E: { name: 'Employee', attrs: ['eid'] } },
      { eid: { name: 'id', isKey: true } },
      { R: { name: 'supervises', parts: [['E', 1, 1, 'boss'], ['E', 0, null, 'subordinate']] } },
    ));
    expect(sql).toContain('subordinate_id INTEGER NOT NULL');
    expect(sql).toContain('REFERENCES employee (id) DEFERRABLE INITIALLY DEFERRED;');
  });

  it('adds a surrogate key, warns about lone relationships and honors the diagram filter', () => {
    const m = model({ A: { name: 'Thing' }, B: { name: 'Hidden' } }, {}, { R: { name: 'alone', parts: [['A', 0, null]] } });
    const sql = generateErSql(m, { elementIds: new Set(['A', 'R']) });
    expect(sql).toContain('thing_id INTEGER NOT NULL');
    expect(sql).toContain('-- WARNING: relationship "alone" has fewer than two participants');
    expect(sql).not.toContain('hidden');
  });

  it('does not let a data type end the statement', () => {
    const sql = generateErSql(model({ A: { name: 'A', attrs: ['x'] } }, { x: { name: 'x', isKey: true, dataType: 'INT); DROP TABLE y; --' } }));
    expect(sql).not.toContain('; DROP');
    expect(sql).not.toContain('; --');
  });
});

describe('generateErSql — inheritance', () => {
  it('gives each subtype a table keyed by the supertype', () => {
    const m = model(
      { P: { name: 'Person', attrs: ['pid'] }, S: { name: 'Student', attrs: ['g'] } },
      { pid: { name: 'id', isKey: true }, g: { name: 'grade' } },
    );
    m.erSpecializations!.X = { id: 'X', kind: 'ER_SPECIALIZATION', name: 'ISA', isDisjoint: true, isTotal: false };
    m.relations.a = { id: 'a', kind: 'ER_ISA_SUPER', sourceId: 'X', targetId: 'P' };
    m.relations.b = { id: 'b', kind: 'ER_ISA_SUB', sourceId: 'X', targetId: 'S' };
    const sql = generateErSql(m);
    expect(sql).toContain('CREATE TABLE student (\n  person_id INTEGER NOT NULL,\n  grade VARCHAR(255),\n  PRIMARY KEY (person_id)\n);');
    expect(sql).toContain('FOREIGN KEY (person_id) REFERENCES person (id) ON DELETE CASCADE;');
    expect(sql).not.toContain('surrogate');
  });
});

describe('generateErSql — chained weak entities', () => {
  it('passes keys down the chain whatever the creation order, and keeps relationship columns', () => {
    const sql = generateErSql(model(
      { E: { name: 'Building', attrs: ['e'] }, W1: { name: 'Floor', attrs: ['a'], isWeak: true }, W2: { name: 'Room', attrs: ['b'], isWeak: true } },
      { e: { name: 'id', isKey: true }, a: { name: 'level', isPartialKey: true }, b: { name: 'door', isPartialKey: true }, s: { name: 'since' }, t: { name: 'tag', isMultivalued: true } },
      {
        R1: { name: 'has', isIdentifying: true, parts: [['E', 0, null], ['W1', 1, 1]] },
        R2: { name: 'contains', isIdentifying: true, attrs: ['s', 't'], parts: [['W1', 1, null], ['W2', 1, 1]] },
      },
    ));
    expect(sql).not.toContain('WARNING');
    expect(sql).toContain('PRIMARY KEY (building_id, level)');
    expect(sql).toContain('PRIMARY KEY (floor_building_id, floor_level, door)');
    expect(sql).toContain('since VARCHAR(255)');
    expect(sql).toContain('CREATE TABLE room_tag (');
  });
});

describe('generateErSql — weak entities that identify each other', () => {
  it('warns and writes each multivalued attribute of the relationship once', () => {
    const sql = generateErSql(model(
      { W1: { name: 'Left', attrs: ['k1'], isWeak: true }, W2: { name: 'Right', attrs: ['k2'], isWeak: true } },
      { k1: { name: 'a', isPartialKey: true }, k2: { name: 'b', isPartialKey: true }, t: { name: 'tag', isMultivalued: true } },
      { R: { name: 'binds', isIdentifying: true, attrs: ['t'], parts: [['W1', 1, 1], ['W2', 1, 1]] } },
    ));
    expect(sql).toContain('identify each other');
    expect((sql.match(/CREATE TABLE \w*tag \(/g) ?? [])).toHaveLength(1);
  });
});
