/** What every model element has. */

export type Visibility = 'public' | 'private' | 'protected' | 'package';

export interface TaggedValue {
  key: string;
  value: string;
}

export interface Annotation {
  name: string;
  attributes?: Record<string, string>;
}

export interface SourceRef {
  filePath?: string;
  lineNumber?: number;
  columnNumber?: number;
}

export interface IRElement {
  id: string;
  name: string;
  visibility?: Visibility;
  isAbstract?: boolean;
  isStatic?: boolean;
  documentation?: string;
  stereotypes?: string[];
  taggedValues?: TaggedValue[];
  annotations?: Annotation[];
  sourceRef?: SourceRef;
}
