/** The members of a Mermaid class: free text there, attributes and operations here. */
import type { IREnumLiteral, IRParameter, Visibility } from '../../core/domain/vfs/vfs.types';
import { plainText } from './source';

export interface ReadAttribute {
  member: 'attribute';
  name: string; type: string; visibility: Visibility; isStatic?: boolean; multiplicity?: string; defaultValue?: string;
}
export interface ReadOperation {
  member: 'operation';
  name: string; parameters: IRParameter[]; returnType: string; visibility: Visibility; isStatic?: boolean; isAbstract?: boolean;
}

/** A type nobody wrote: the same stand-in the operation stubs use. */
const UNKNOWN_TYPE = 'Object';

const VISIBILITY: Record<string, Visibility> = { '+': 'public', '-': 'private', '#': 'protected', '~': 'package' };

const COMMON_TYPES = new Set([
  'int', 'integer', 'long', 'short', 'byte', 'char', 'float', 'double', 'number', 'decimal', 'bigdecimal', 'money',
  'bool', 'boolean', 'string', 'str', 'text', 'date', 'datetime', 'localdate', 'localdatetime', 'instant', 'time',
  'timestamp', 'uuid', 'guid', 'void', 'any', 'object', 'list', 'set', 'map', 'array', 'dict', 'optional', 'collection', 'file',
]);

/** Mermaid writes `List~int~` for `List<int>`. */
export function readGenericText(text: string): string {
  return text.replace(/~/g, (_, at: number) =>
    /[\p{L}\p{N}_\]]/u.test(text[at - 1] ?? '') && /[\p{L}\p{N}_?]/u.test(text[at + 1] ?? '') ? '<' : '>');
}

type KnownType = (name: string) => boolean;

const isType = (text: string, known: KnownType): boolean => {
  const base = text.replace(/[<[(?].*$/, '');
  return COMMON_TYPES.has(base.toLowerCase()) || known(base) || /[<[]/.test(text);
};

/** Splits on commas that are not inside `<…>` or `(…)`. */
function splitList(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  [...text].forEach((c, i) => {
    if ('<([{'.includes(c)) depth += 1;
    else if ('>)]}'.includes(c)) depth -= 1;
    else if (c === ',' && depth === 0) { parts.push(text.slice(from, i)); from = i + 1; }
  });
  return [...parts, text.slice(from)].map((p) => p.trim()).filter(Boolean);
}

/** `name: Type`, `Type name` or `name Type`: whichever half is a type says which it is. */
function readTyped(text: string, known: KnownType): { name: string; type?: string } {
  const colon = /^([^:]+?)\s*:\s*(.+)$/.exec(text);
  if (colon) return { name: colon[1], type: colon[2] };
  const cut = text.lastIndexOf(' ');
  if (cut < 0) return { name: text };
  const [first, second] = [text.slice(0, cut).trim(), text.slice(cut + 1)];
  return isType(second, known) && !isType(first, known) ? { name: first, type: second } : { name: second, type: first };
}

function withDefault(text: string): [string, string | undefined] {
  const at = /^([^=]+?)\s*=\s*(.+)$/.exec(text);
  return at ? [at[1], at[2]] : [text, undefined];
}

function readParameter(text: string, known: KnownType): IRParameter {
  const [declared, defaultValue] = withDefault(text);
  const { name, type } = readTyped(declared, known);
  const extra = defaultValue !== undefined ? { defaultValue } : {};
  // `save(Order)`: a lone type, so the parameter is called after it.
  if (!type && isType(name, known)) {
    const base = name.replace(/\W.*$/, '');
    return { name: base[0].toLowerCase() + base.slice(1), type: name, ...extra };
  }
  return { name, type: type ?? UNKNOWN_TYPE, ...extra };
}

export function readMember(source: string, known: KnownType): ReadAttribute | ReadOperation | null {
  let text = source.trim();
  const visibility = VISIBILITY[text[0]] ?? 'public';
  if (text[0] in VISIBILITY) text = text.slice(1).trim();
  text = plainText(readGenericText(text));
  if (!text) return null;

  const operation = /^([^()]+)\((.*)\)([^()]*)$/.exec(text);
  if (operation) {
    let tail = operation[3].trim();
    const classifier = /^[*$]|[*$]$/.exec(tail)?.[0];
    tail = tail.replace(/^[*$]|[*$]$/, '').replace(/^\s*:\s*/, '').trim();
    // `int getAge()` puts first what Mermaid wants last.
    const words = operation[1].trim().split(/\s+/);
    const name = words.pop()!;
    return {
      member: 'operation', name, visibility,
      parameters: splitList(operation[2]).map((p) => readParameter(p, known)),
      returnType: tail || words.join(' ') || 'void',
      ...(classifier === '$' ? { isStatic: true } : {}),
      ...(classifier === '*' ? { isAbstract: true } : {}),
    };
  }

  const isStatic = text.endsWith('$');
  const [declared, defaultValue] = withDefault(text.replace(/[*$]$/, '').trim());
  const { name, type = UNKNOWN_TYPE } = readTyped(declared, known);
  const many = /^(.+)\[\]$/.exec(type);
  return {
    member: 'attribute', name, type: many ? many[1] : type, visibility,
    ...(many ? { multiplicity: '*' } : {}),
    ...(isStatic ? { isStatic } : {}),
    ...(defaultValue !== undefined ? { defaultValue } : {}),
  };
}

/** `RED`, `+RED` or `RED = 1`; null for what is not a literal. */
export function readLiteral(source: string): IREnumLiteral | null {
  const [name, value] = withDefault(plainText(source.trim().replace(/^[+\-#~]\s*/, '')).replace(/,$/, ''));
  return /^[\p{L}\p{N}_ -]+$/u.test(name) ? { name, ...(value !== undefined ? { value } : {}) } : null;
}
