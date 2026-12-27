/**
 * nodeOutline.ts — contorno geométrico de un nodo para las anclas flotantes
 * (plan ER §3.2 punto 5). Función pura que usa KonvaCanvas al preparar aristas.
 *
 *   caso de uso                → elipse  (igual que antes)
 *   erAttribute                → elipse
 *   erSpecialization           → elipse
 *   erRelationship en Chen     → rombo
 *   todo lo demás              → rect    (igual que antes)
 *
 * Los VMs ER llegan en F6/F10; aquí se reconocen por `__brand` de forma
 * estructural para no depender de ellos todavía. Sin VM ER, la salida es la
 * misma que la del antiguo `shapeOutlineOf`.
 */
import { isUseCaseViewModel, type AnyNodeViewModel } from '../../adapters/view-models/node.view-model';
import type { NodeShape } from './geometry';

export function nodeOutlineOf(vm: AnyNodeViewModel | undefined): NodeShape {
  if (!vm) return 'rect';
  if (isUseCaseViewModel(vm)) return 'ellipse';
  const loose = vm as { __brand?: string; notation?: string };
  switch (loose.__brand) {
    case 'erAttribute':
    case 'erSpecialization':
    case 'interfaceBall':
      return 'ellipse';
    case 'erRelationship':
      return loose.notation === 'CHEN' ? 'diamond' : 'rect';
    default:
      return 'rect';
  }
}
