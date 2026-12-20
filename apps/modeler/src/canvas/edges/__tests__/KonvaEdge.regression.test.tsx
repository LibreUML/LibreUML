/**
 * Prueba de regresión de KonvaEdge para UML (plan ER, F5 paso 1).
 *
 * Congela la salida de las aristas UML ANTES de añadir la prop opcional `er`.
 * Estos snapshots no deben cambiar nunca por trabajo ER: si cambian, la rama
 * `er?` está filtrando comportamiento hacia UML.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import KonvaEdge, { type KonvaEdgeProps } from '../KonvaEdge';

vi.mock('react-konva');

const A = { x: 0, y: 0, width: 120, height: 60 };
const B = { x: 300, y: 200, width: 120, height: 60 };

function renderEdge(props: Partial<KonvaEdgeProps> & Pick<KonvaEdgeProps, 'kind'>) {
  const { container } = render(
    <KonvaEdge id="e1" sourceBounds={A} targetBounds={B} {...props} />,
  );
  return container.firstChild;
}

describe('KonvaEdge — regresión UML', () => {
  it('ASSOCIATION navegable con multiplicidades, roles y verbo', () => {
    expect(renderEdge({
      kind: 'ASSOCIATION',
      routingMode: 'straight',
      sourceNavigable: false,
      targetNavigable: true,
      sourceMultiplicity: '1',
      targetMultiplicity: '0..*',
      sourceRole: 'owner',
      targetRole: 'items',
      label: 'has',
    })).toMatchSnapshot();
  });

  it('COMPOSITION con ruta ortogonal por defecto', () => {
    expect(renderEdge({ kind: 'COMPOSITION', targetMultiplicity: '1..*' })).toMatchSnapshot();
  });

  it('GENERALIZATION flotante desde una elipse', () => {
    expect(renderEdge({
      kind: 'GENERALIZATION',
      floating: true,
      sourceShape: 'ellipse',
      routingMode: 'straight',
    })).toMatchSnapshot();
  });

  it('CONTROL_FLOW con guard, peso y waypoints, seleccionada (asas visibles)', () => {
    expect(renderEdge({
      kind: 'CONTROL_FLOW',
      routingMode: 'straight',
      guard: 'x > 0',
      weight: '5',
      waypoints: [{ x: 200, y: 30 }],
      selected: true,
      onWaypointsChange: () => {},
      onEndpointDrop: () => {},
    })).toMatchSnapshot();
  });

  it('bucle propio', () => {
    expect(renderEdge({ kind: 'ASSOCIATION', isSelfLoop: true, targetBounds: A, targetMultiplicity: '*' })).toMatchSnapshot();
  });

  it('bezier (curved) con estereotipo', () => {
    expect(renderEdge({ kind: 'PACKAGE_IMPORT', routingMode: 'curved' })).toMatchSnapshot();
  });

  it('renderMode lines / labels por separado', () => {
    expect(renderEdge({ kind: 'AGGREGATION', routingMode: 'straight', targetRole: 'r', renderMode: 'lines' })).toMatchSnapshot();
    expect(renderEdge({ kind: 'AGGREGATION', routingMode: 'straight', targetRole: 'r', renderMode: 'labels' })).toMatchSnapshot();
  });
});

// ─── ER (plan F5 paso 4): snapshots nuevos, detrás de `er` ────────────────────

const propsOf = (el: Element) => JSON.parse(el.getAttribute('data-props')!) as Record<string, unknown>;

describe('KonvaEdge — ER', () => {
  it('pata de gallo: glifo en el destino con cardinalidad y rol', () => {
    expect(renderEdge({
      kind: 'ER_PARTICIPATION',
      routingMode: 'straight',
      floating: true,
      targetMultiplicity: '(2,5)',
      targetRole: 'tutor',
      er: { notation: 'CROWS_FOOT', targetGlyph: 'ZERO_OR_MANY' },
    })).toMatchSnapshot();
  });

  it('el glifo empuja las etiquetas del destino más allá de su profundidad', () => {
    const labelX = (er?: KonvaEdgeProps['er']) => {
      const { container } = render(
        <KonvaEdge id="e1" kind="ER_PARTICIPATION" routingMode="straight" sourceBounds={A}
          targetBounds={{ x: 400, y: 0, width: 120, height: 60 }} targetMultiplicity="(0,N)" er={er} />,
      );
      const label = container.querySelector('[data-konva="Label"]')!;
      return propsOf(label).x as number;
    };
    // Línea horizontal hacia la izquierda de la entidad destino (x=400).
    const plain = labelX(undefined);
    const glyph = labelX({ notation: 'CROWS_FOOT', targetGlyph: 'ZERO_OR_MANY' });
    expect(400 - glyph).toBeGreaterThanOrEqual(30 + 8);
    expect(glyph).toBeLessThan(plain);
    // `er` sin glifo no mueve nada.
    expect(labelX({ notation: 'CHEN' })).toBe(plain);
  });

  it('Chen: línea doble (trazo triple + trazo de fondo encima)', () => {
    const node = renderEdge({
      kind: 'ER_PARTICIPATION',
      routingMode: 'straight',
      renderMode: 'lines',
      targetMultiplicity: '(1,1)',
      er: { notation: 'CHEN', doubleLine: true },
    }) as HTMLElement;
    expect(node).toMatchSnapshot();
    const lines = node.querySelectorAll(':scope > [data-konva="Line"]');
    expect(lines).toHaveLength(2);
    expect(propsOf(lines[0])).toMatchObject({ strokeWidth: 6, id: 'edge-line-e1' });
    expect(propsOf(lines[1])).toMatchObject({ strokeWidth: 2, stroke: '#f8fafc', points: propsOf(lines[0]).points });
  });

  it('Chen: línea doble también en bezier', () => {
    const node = renderEdge({
      kind: 'ER_PARTICIPATION',
      routingMode: 'curved',
      renderMode: 'lines',
      er: { notation: 'CHEN', doubleLine: true },
    }) as HTMLElement;
    const lines = node.querySelectorAll(':scope > [data-konva="Line"]');
    expect(lines).toHaveLength(2);
    expect(propsOf(lines[1]).bezier).toBe(true);
  });

  it('derivada: sin asas aunque esté seleccionada', () => {
    const node = renderEdge({
      kind: 'ER_ATTRIBUTE_LINK',
      routingMode: 'straight',
      waypoints: [{ x: 200, y: 30 }],
      selected: true,
      onWaypointsChange: () => {},
      onEndpointDrop: () => {},
      er: { notation: 'CHEN', derived: true },
    }) as HTMLElement;
    expect(node).toMatchSnapshot();
    expect(node.querySelectorAll('[data-konva="Circle"]')).toHaveLength(0);
  });
});
