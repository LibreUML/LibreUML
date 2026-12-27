/**
 * ER → SQL DDL (plan F15). Pure: model in, script out.
 *
 * Dialect: standard SQL that PostgreSQL accepts. Every table is created first
 * and the foreign keys are added at the end, so declaration order and cycles
 * never matter.
 *
 * Cardinality is read "look-here" (plan C6): the (min,max) next to an entity
 * says in how many relationship instances each of its occurrences takes part.
 * So the entity with max = 1 is the one that can hold the foreign key.
 */
import type {
  IRErAttribute,
  IRErEntity,
  IRErRelationship,
  IRRelation,
  SemanticModel,
} from '../core/domain/vfs/vfs.types';
import { renameIn } from '../core/domain/vfs/typeReferences';

interface Column {
  name: string;
  type: string;
  notNull: boolean;
}

interface ForeignKey {
  columns: string[];
  refTable: Table;
  refColumns: string[];
  cascade: boolean;
}

interface Table {
  name: string;
  columns: Column[];
  primaryKey: string[];
  uniques: string[][];
  foreignKeys: ForeignKey[];
  comments: string[];
}

const RESERVED = new Set([
  'all', 'and', 'any', 'as', 'asc', 'between', 'by', 'case', 'check', 'column', 'constraint', 'create',
  'default', 'desc', 'distinct', 'else', 'end', 'foreign', 'from', 'grant', 'group', 'having', 'in',
  'into', 'is', 'join', 'key', 'limit', 'not', 'null', 'offset', 'on', 'or', 'order', 'primary',
  'references', 'role', 'select', 'session', 'table', 'then', 'to', 'union', 'unique', 'user',
  'using', 'when', 'where', 'window', 'with',
  'analyse', 'analyze', 'array', 'asymmetric', 'authorization', 'binary', 'both', 'cast', 'collate',
  'collation', 'concurrently', 'cross', 'current_catalog', 'current_date', 'current_role',
  'current_schema', 'current_time', 'current_timestamp', 'current_user', 'deferrable', 'do', 'except',
  'false', 'fetch', 'for', 'freeze', 'full', 'ilike', 'initially', 'inner', 'intersect', 'isnull',
  'lateral', 'leading', 'left', 'like', 'localtime', 'localtimestamp', 'natural', 'notnull', 'only',
  'outer', 'overlaps', 'placing', 'returning', 'right', 'session_user', 'similar', 'some', 'symmetric',
  'system_user', 'tablesample', 'trailing', 'true', 'variadic', 'verbose',
]);

/** "Fecha de Alta" → fecha_de_alta. */
export function sqlIdentifier(raw: string, fallback = 'unnamed'): string {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const base = clean || fallback;
  return /^\d/.test(base) ? `t_${base}` : base;
}

const quote = (id: string) => (RESERVED.has(id) ? `"${id}"` : id);
const list = (ids: readonly string[]) => ids.map(quote).join(', ');

function uniqueName(base: string, taken: Set<string>): string {
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}_${n}`;
  taken.add(name);
  return name;
}

/** A user-typed type is copied verbatim, minus anything that could end the statement. */
function verbatimType(dataType: string | undefined, isKey: boolean): string {
  const t = (dataType ?? '').replace(/[;\r\n]|--|\/\*/g, ' ').trim();
  if (t) return t;
  return isKey ? 'INTEGER' : 'VARCHAR(255)';
}

interface LeafAttribute {
  /** Composite path flattened: ['address', 'street']. */
  path: string[];
  attr: IRErAttribute;
  isKey: boolean;
  isPartialKey: boolean;
}

/** Splits an owner's attributes into columns, multivalued ones and derived names. */
function collectAttributes(model: SemanticModel, ids: readonly string[] | undefined) {
  const single: LeafAttribute[] = [];
  const multi: LeafAttribute[] = [];
  const derived: string[] = [];
  const seen = new Set<string>();
  const walk = (list_: readonly string[] | undefined, path: string[], isKey: boolean, isPartial: boolean) => {
    for (const id of list_ ?? []) {
      const attr = model.erAttributes?.[id];
      if (!attr || seen.has(id)) continue;
      seen.add(id);
      const here = [...path, attr.name];
      const key = isKey || !!attr.isKey;
      const partial = isPartial || !!attr.isPartialKey;
      if (attr.isDerived) derived.push(here.join('.'));
      else if (attr.isMultivalued) multi.push({ path: here, attr, isKey: false, isPartialKey: false });
      else if (attr.attributeIds?.length) walk(attr.attributeIds, here, key, partial);
      else single.push({ path: here, attr, isKey: key, isPartialKey: partial });
    }
  };
  walk(ids, [], false, false);
  return { single, multi, derived };
}

export interface ErSqlOptions {
  /** Element ids on the diagram; omitted = every ER element of the model. */
  elementIds?: ReadonlySet<string>;
  title?: string;
}

export function generateErSql(model: SemanticModel, options: ErSqlOptions = {}): string {
  const included = (id: string) => !options.elementIds || options.elementIds.has(id);
  const entities = Object.values(model.erEntities ?? {}).filter((e) => included(e.id));
  const relationships = Object.values(model.erRelationships ?? {}).filter((r) => included(r.id));
  const entityIds = new Set(entities.map((e) => e.id));

  const participationsOf = (relationshipId: string): IRRelation[] =>
    Object.values(model.relations ?? {}).filter(
      (r) =>
        r.kind === 'ER_PARTICIPATION' && r.sourceId === relationshipId && entityIds.has(r.targetId) && !!r.erParticipation,
    );

  const tableNames = new Set<string>();
  const tables: Table[] = [];
  const warnings: string[] = [];
  const entityTables = new Map<string, Table>();

  const newTable = (rawName: string): Table => {
    const table: Table = {
      name: uniqueName(sqlIdentifier(rawName, 'table'), tableNames),
      columns: [], primaryKey: [], uniques: [], foreignKeys: [], comments: [],
    };
    tables.push(table);
    return table;
  };

  /** The enumerations of the model that columns use, by the type they become. */
  const enumTypes = new Map<string, string>();
  const drawnNames = new Set([...entities, ...relationships].map((e) => sqlIdentifier(e.name, 'table')));
  const sqlType = (attribute: IRErAttribute, isKey: boolean): string => {
    const names = new Map(Object.entries(attribute.typeRefs ?? {}).flatMap(([name, id]) => {
      if (!model.enums?.[id]) return [];
      if (!enumTypes.has(id)) {
        // A table is a type too, so they cannot share a name.
        const base = sqlIdentifier(name, 'enum');
        enumTypes.set(id, uniqueName(drawnNames.has(base) ? `${base}_type` : base, tableNames));
      }
      return [[name, quote(enumTypes.get(id)!)] as const];
    }));
    const type = verbatimType(attribute.dataType, isKey);
    return names.size > 0 ? renameIn(type, names) : type;
  };

  const addColumn = (table: Table, rawName: string, type: string, notNull: boolean): string => {
    const taken = new Set(table.columns.map((c) => c.name));
    const name = uniqueName(sqlIdentifier(rawName, 'column'), taken);
    table.columns.push({ name, type, notNull });
    return name;
  };

  /** Copies the referenced primary key into `table` and records the constraint. */
  const addReference = (
    table: Table,
    target: Table,
    prefix: string,
    { notNull, cascade }: { notNull: boolean; cascade: boolean },
  ): string[] => {
    const columns = target.primaryKey.map((pk) => {
      const source = target.columns.find((c) => c.name === pk)!;
      const base = pk.startsWith(`${sqlIdentifier(prefix)}_`) ? pk : `${prefix}_${pk}`;
      return addColumn(table, base, source.type, notNull);
    });
    table.foreignKeys.push({ columns, refTable: target, refColumns: [...target.primaryKey], cascade });
    return columns;
  };

  const addPlainColumns = (table: Table, attrs: LeafAttribute[], forceNotNull: boolean) =>
    attrs.map((leaf) => {
      const nullable = leaf.attr.isNullable ?? !(leaf.isKey || leaf.isPartialKey);
      return addColumn(table, leaf.path.join('_'), sqlType(leaf.attr, leaf.isKey), forceNotNull || !nullable);
    });

  /** A weak entity is identified through these relationships. */
  const identifying = relationships.filter((r) => r.isIdentifying && participationsOf(r.id).length >= 2);
  const usedAsIdentifying = new Set<string>();

  /**
   * The entities a relationship identifies: the weak participants with exactly
   * one, mandatory occurrence (same test as the validator). If none reads like
   * that but only one participant is weak, it is the dependent one.
   */
  const dependentsOf = (parts: IRRelation[]): string[] => {
    const weak = parts.filter((p) => model.erEntities?.[p.targetId]?.isWeak);
    const strict = weak.filter((p) => p.erParticipation!.max === 1 && p.erParticipation!.min >= 1);
    if (strict.length > 0) return strict.map((p) => p.targetId);
    return weak.length === 1 ? [weak[0].targetId] : [];
  };
  const building = new Set<string>();
  /** Multivalued attributes of identifying relationships, by weak entity. */
  const identifyingMulti = new Map<string, LeafAttribute[]>();

  /** Supertypes of a subtype: one per inheritance it takes part in as subtype. */
  const supertypesOf = (entityId: string): IRErEntity[] => {
    const links = Object.values(model.relations ?? {});
    const out: IRErEntity[] = [];
    for (const sub of links) {
      if (sub.kind !== 'ER_ISA_SUB' || sub.targetId !== entityId || !included(sub.sourceId)) continue;
      for (const sup of links) {
        if (sup.kind !== 'ER_ISA_SUPER' || sup.sourceId !== sub.sourceId || !entityIds.has(sup.targetId)) continue;
        const parent = model.erEntities?.[sup.targetId];
        if (parent && !out.includes(parent)) out.push(parent);
      }
    }
    return out;
  };

  const entityTable = (entity: IRErEntity): Table => {
    const done = entityTables.get(entity.id);
    if (done) return done;
    building.add(entity.id);

    const table = newTable(entity.name);
    entityTables.set(entity.id, table);
    const { single, derived } = collectAttributes(model, entity.attributeIds);
    for (const name of derived) table.comments.push(`derived attribute "${name}" is not stored`);

    const ownerPk: string[] = [];
    const identifyingColumns: LeafAttribute[] = [];
    if (entity.isWeak) {
      for (const rel of identifying) {
        const parts = participationsOf(rel.id);
        if (!dependentsOf(parts).includes(entity.id)) continue;
        for (const p of parts) {
          const owner = model.erEntities?.[p.targetId];
          if (!owner || owner.id === entity.id) continue;
          if (building.has(owner.id)) {
            warnings.push(`weak entities "${entity.name}" and "${owner.name}" identify each other`);
            continue;
          }
          const target = entityTable(owner);
          ownerPk.push(...addReference(table, target, target.name, { notNull: true, cascade: true }));
          usedAsIdentifying.add(rel.id);
        }
        if (!usedAsIdentifying.has(rel.id)) continue; // no owner found: it stays a table of its own
        // The relationship folds into this table, and its attributes with it.
        const own = collectAttributes(model, rel.attributeIds);
        identifyingColumns.push(...own.single);
        identifyingMulti.set(entity.id, [...(identifyingMulti.get(entity.id) ?? []), ...own.multi]);
        for (const name of own.derived) table.comments.push(`derived attribute "${name}" is not stored`);
      }
    }

    // Inheritance (one table per subtype): the key is the supertype's key.
    let inheritedPk: string[] | null = null;
    for (const parent of supertypesOf(entity.id)) {
      if (building.has(parent.id)) continue; // cycles are rejected when drawing
      const target = entityTable(parent);
      const columns = addReference(table, target, target.name, { notNull: true, cascade: true });
      table.comments.push(`subtype of "${parent.name}"`);
      if (inheritedPk) table.uniques.push(columns);
      else inheritedPk = columns;
    }

    const names = addPlainColumns(table, single, false);
    const keys = names.filter((_, i) => single[i].isKey || (entity.isWeak && single[i].isPartialKey));
    for (const column of table.columns) if (keys.includes(column.name)) column.notNull = true;

    addPlainColumns(table, identifyingColumns, false);

    if (inheritedPk) {
      // Own keys of a subtype stay unique, the inherited one identifies the row.
      if (keys.length) table.uniques.push(keys);
      table.primaryKey = inheritedPk;
    } else {
      table.primaryKey = [...ownerPk, ...keys];
    }
    if (table.primaryKey.length === 0) {
      const id = addColumn(table, `${table.name}_id`, 'INTEGER', true);
      table.primaryKey = [id];
      table.comments.push('no key in the diagram: a surrogate key was added');
    }
    if (entity.isWeak && ownerPk.length === 0) {
      warnings.push(`weak entity "${entity.name}" has no identifying relationship`);
    }
    building.delete(entity.id);
    return table;
  };

  for (const entity of entities) entityTable(entity);

  const prefixFor = (p: IRRelation, table: Table, repeated: boolean): string =>
    sqlIdentifier(p.erParticipation?.role || (repeated ? `related_${table.name}` : table.name));

  for (const rel of relationships as IRErRelationship[]) {
    if (usedAsIdentifying.has(rel.id)) continue;
    const parts = participationsOf(rel.id);
    if (parts.length < 2) {
      warnings.push(`relationship "${rel.name}" has fewer than two participants and was skipped`);
      continue;
    }
    const { single, multi, derived } = collectAttributes(model, rel.attributeIds);
    const isOne = (p: IRRelation) => p.erParticipation!.max === 1;
    const total = (p: IRRelation) => p.erParticipation!.min >= 1;

    // 1:N and 1:1 without attributes fold into a foreign key.
    if (parts.length === 2 && single.length === 0 && multi.length === 0 && parts.some(isOne)) {
      const [a, b] = parts;
      let holder = a;
      let other = b;
      const oneToOne = isOne(a) && isOne(b);
      if (oneToOne ? !(total(a) && !total(b)) : !isOne(a)) {
        holder = b;
        other = a;
      }
      const table = entityTables.get(holder.targetId)!;
      const target = entityTables.get(other.targetId)!;
      const prefix = prefixFor(other, target, table === target);
      const columns = addReference(table, target, prefix, { notNull: total(holder), cascade: false });
      if (oneToOne) table.uniques.push(columns);
      table.comments.push(`${columns.join(', ')}: relationship "${rel.name}"`);
      continue;
    }

    // Everything else (M:N, n-ary, or with attributes) gets its own table.
    const bridge = newTable(rel.name);
    for (const name of derived) bridge.comments.push(`derived attribute "${name}" is not stored`);
    const seenEntity = new Set<string>();
    const refs = parts.map((p) => {
      const target = entityTables.get(p.targetId)!;
      const repeated = seenEntity.has(p.targetId);
      seenEntity.add(p.targetId);
      return { p, columns: addReference(bridge, target, prefixFor(p, target, repeated), { notNull: true, cascade: true }) };
    });
    const ones = refs.filter((r) => isOne(r.p));
    bridge.primaryKey = ones.length > 0 ? ones[0].columns : refs.flatMap((r) => r.columns);
    for (const extra of ones.slice(1)) bridge.uniques.push(extra.columns);
    addPlainColumns(bridge, single, false);
    multiTables(bridge, rel.name, multi);
  }

  /** One table per multivalued attribute: owner key + the value. */
  function multiTables(owner: Table, ownerName: string, attrs: LeafAttribute[]) {
    for (const leaf of attrs) {
      const table = newTable(`${ownerName}_${leaf.path.join('_')}`);
      const ownerColumns = addReference(table, owner, owner.name, { notNull: true, cascade: true });
      const children = leaf.attr.attributeIds?.length
        ? collectAttributes(model, leaf.attr.attributeIds).single
        : [{ path: [leaf.path[leaf.path.length - 1]], attr: leaf.attr, isKey: false, isPartialKey: false }];
      const values = addPlainColumns(table, children, true);
      table.primaryKey = [...ownerColumns, ...values];
    }
  }

  for (const entity of entities) {
    multiTables(entityTables.get(entity.id)!, entity.name, [
      ...collectAttributes(model, entity.attributeIds).multi,
      ...(identifyingMulti.get(entity.id) ?? []),
    ]);
  }

  const enums = [...enumTypes].map(([id, name]) => {
    const values = model.enums[id].literals.map((l) => `'${l.name.replace(/'/g, "''")}'`);
    return `CREATE TYPE ${quote(name)} AS ENUM (${values.join(', ')});`;
  });
  return render(tables, enums, warnings, options.title);
}

function render(tables: Table[], enums: string[], warnings: string[], title: string | undefined): string {
  const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ');
  const lines: string[] = [`-- ${oneLine(title ?? 'ER diagram')} — generated by LibreUML (PostgreSQL / standard SQL)`];
  for (const w of warnings) lines.push(`-- WARNING: ${oneLine(w)}`);
  if (tables.length === 0) lines.push('-- The diagram has no entities yet.');

  if (enums.length > 0) lines.push('', ...enums);

  for (const table of tables) {
    lines.push('');
    for (const c of table.comments) lines.push(`-- ${oneLine(c)}`);
    const body = table.columns.map((c) => `  ${quote(c.name)} ${c.type}${c.notNull ? ' NOT NULL' : ''}`);
    body.push(`  PRIMARY KEY (${list(table.primaryKey)})`);
    for (const u of table.uniques) body.push(`  UNIQUE (${list(u)})`);
    lines.push(`CREATE TABLE ${quote(table.name)} (\n${body.join(',\n')}\n);`);
  }

  const constraintNames = new Set<string>();
  const fks = tables.flatMap((table) => table.foreignKeys.map((fk) => ({ table, fk })));
  if (fks.length > 0) lines.push('', '-- Foreign keys');
  for (const { table, fk } of fks) {
    const name = uniqueName(`fk_${table.name}_${fk.columns[0]}`.slice(0, 60), constraintNames);
    // A mandatory reference to its own table has no first row to point at, so the
    // check waits for COMMIT: the first row can then reference itself.
    const mandatorySelf =
      fk.refTable === table && fk.columns.every((c) => table.columns.find((col) => col.name === c)?.notNull);
    if (mandatorySelf) {
      lines.push(`-- "${table.name}" must reference a row of itself: the check is deferred to COMMIT so the first row can point at itself.`);
    }
    lines.push(
      `ALTER TABLE ${quote(table.name)} ADD CONSTRAINT ${name}\n` +
      `  FOREIGN KEY (${list(fk.columns)}) REFERENCES ${quote(fk.refTable.name)} (${list(fk.refColumns)})` +
      `${fk.cascade ? ' ON DELETE CASCADE' : ''}${mandatorySelf ? ' DEFERRABLE INITIALLY DEFERRED' : ''};`,
    );
  }
  return `${lines.join('\n')}\n`;
}
