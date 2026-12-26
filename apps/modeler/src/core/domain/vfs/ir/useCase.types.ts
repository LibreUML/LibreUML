/** Actors, use cases and their containers. */
import type { IRElement } from './base.types';

export interface IRActor extends IRElement {
  kind: 'ACTOR';
  isAbstract?: boolean;
  briefDescription?: string;
  actorType?: 'human' | 'system' | 'timer';
}

export interface UseCaseFlowStep {
  id: string;
  stepNumber: number;
  description: string;
}

export interface UseCaseAltFlow {
  id: string;
  name: string;
  trigger: string;
  steps: UseCaseFlowStep[];
}

export interface IRUseCase extends IRElement {
  kind: 'USECASE';
  extensionPoints?: string[];
  briefDescription?: string;
  preconditions?: string;
  postconditions?: string;
  trigger?: string;
  basicFlow?: UseCaseFlowStep[];
  alternativeFlows?: UseCaseAltFlow[];
}

export interface IRSystemBoundary extends IRElement {
  kind: 'SYSTEM_BOUNDARY';
}

export interface IRUCModule extends IRElement {
  kind: 'UC_MODULE';
}
