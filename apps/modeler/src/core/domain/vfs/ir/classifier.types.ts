/** Packages, classifiers and their members; domain-model entities. */
import type { IRElement } from './base.types';

export interface IRPackage extends IRElement {
  kind: 'PACKAGE';
  packageIds: string[];
  classIds: string[];
  interfaceIds: string[];
  enumIds: string[];
  dataTypeIds: string[];
}

export interface IRAttribute extends IRElement {
  kind: 'ATTRIBUTE';
  type: string;
  /** The classifiers the type names, by name: what keeps the text true after a rename. */
  typeRefs?: Record<string, string>;
  multiplicity?: string;
  defaultValue?: string;
  isDerived?: boolean;
  isReadOnly?: boolean;
}

export interface IRParameter {
  name: string;
  type: string;
  direction?: 'in' | 'out' | 'inout' | 'return';
  defaultValue?: string;
  isArray?: boolean;
}

export interface IROperation extends IRElement {
  kind: 'OPERATION';
  returnType?: string;
  /** As on attributes, for the return type and the parameter types together. */
  typeRefs?: Record<string, string>;
  parameters: IRParameter[];
  isReturnArray?: boolean;
  isQuery?: boolean;
  exceptions?: string[];
}

export interface IRClass extends IRElement {
  kind: 'CLASS';
  packageId?: string;
  packageName?: string;
  attributeIds: string[];
  operationIds: string[];
  isFinal?: boolean;
  isActive?: boolean;
  isExternal?: boolean;
  /** Generic type parameters, stored with angle brackets (e.g. "<T>"). */
  generics?: string;
}

export interface IRInterface extends IRElement {
  kind: 'INTERFACE';
  packageId?: string;
  packageName?: string;
  /** UML 2.5.1 §10.4: interfaces may own attributes as well as operations. Defaults to [] when absent (backward compat). */
  attributeIds?: string[];
  operationIds: string[];
  isExternal?: boolean;
  /** Generic type parameters, stored with angle brackets (e.g. "<T>"). */
  generics?: string;
}

export interface IREnumLiteral {
  name: string;
  value?: string;
}

export interface IREnum extends IRElement {
  kind: 'ENUM';
  packageId?: string;
  packageName?: string;
  literals: IREnumLiteral[];
  isExternal?: boolean;
}

export interface IRDataType extends IRElement {
  kind: 'DATATYPE';
  packageId?: string;
  isPrimitive?: boolean;
}

export interface IRDomainAttribute extends Pick<IRElement, 'id' | 'name' | 'documentation'> {
  kind: 'DOMAIN_ATTRIBUTE';
}

export interface IRDomainEntity extends IRElement {
  kind: 'DOMAIN_ENTITY';
  attributeIds: string[];
  /** The class that implements this concept. */
  classId?: string;
  /** The class that shares its name is a different thing; do not ask again. */
  notTheNamesake?: boolean;
}
