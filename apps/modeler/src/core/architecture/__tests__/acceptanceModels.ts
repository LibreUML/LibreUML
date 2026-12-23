/**
 * The two real systems the architecture diagrams are accepted against: an expense tracker,
 * a sample, and LibreUML itself. Built with the repository's own
 * operations, so anything the rules refuse cannot be written here.
 */
import { addElement, addRelation } from '../repository';
import { addScenario, addStep } from '../scenarios';
import { emptyArchitectureModel } from '../types';
import type { ArchitectureModel } from '../types';
import { expensesModel, must } from './fixtures';

export interface AcceptanceDiagram {
  id: string;
  name: string;
  level: string;
  scopeId?: string;
  scenarioId?: string;
  /** Element id and position; a frame takes its box from what it holds. */
  nodes: [string, number, number][];
  /** Text its export has to show. */
  shows: string[];
}

export interface AcceptanceSystem {
  name: string;
  model: ArchitectureModel;
  diagrams: AcceptanceDiagram[];
}

function writer(start: ArchitectureModel) {
  let m = start;
  return {
    el(id: string, type: string, name: string, extra: object = {}) {
      m = must(addElement(m, { id, viewpoint: 'C4', type, name, ...extra })).model;
    },
    rel(id: string, sourceId: string, targetId: string, label: string, technology?: string) {
      m = must(addRelation(m, { id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label, ...(technology ? { technology } : {}) })).model;
    },
    scenario(id: string, name: string, steps: [string, string, string][]) {
      m = must(addScenario(m, { id, viewpoint: 'C4', name })).model;
      steps.forEach(([sourceId, targetId, label], i) => {
        m = must(addStep(m, id, { id: `${id}-${i + 1}`, sourceId, targetId, label })).model;
      });
    },
    model: (): ArchitectureModel => m,
  };
}

export function expenses(): AcceptanceSystem {
  const w = writer(expensesModel());
  w.el('prod', 'ENVIRONMENT', 'Producción');
  w.el('phone', 'DEPLOYMENT_NODE', 'Teléfono del usuario', { parentId: 'prod', technology: 'Android' });
  w.el('runtime', 'DEPLOYMENT_NODE', 'Proceso de la app', { parentId: 'phone', technology: 'ART' });
  w.el('storage', 'DEPLOYMENT_NODE', 'Almacenamiento privado', { parentId: 'phone', technology: 'Sistema de archivos' });
  w.el('i-app', 'INSTANCE', '', { parentId: 'runtime', instanceOf: 'app' });
  w.el('i-db', 'INSTANCE', '', { parentId: 'storage', instanceOf: 'db' });
  w.scenario('spend', 'Registrar un gasto', [
    ['user', 'ui', 'Anota un movimiento'],
    ['ui', 'ledger', 'Pide guardarlo'],
    ['ledger', 'db', 'Guarda el movimiento'],
    ['ledger', 'ui', 'Devuelve el balance'],
  ]);
  return {
    name: 'Gastos',
    model: w.model(),
    diagrams: [
      {
        id: 'expenses-context', name: 'Gastos · Contexto', level: 'SYSTEM_CONTEXT', scopeId: 'expenses',
        nodes: [['user', 340, 40], ['expenses', 340, 260], ['notif', 80, 500], ['backup', 600, 500]],
        shows: ['Usuario', 'Gastos', 'Notificaciones del teléfono', 'Copia de seguridad'],
      },
      {
        id: 'expenses-spend', name: 'Gastos · Registrar un gasto', level: 'DYNAMIC', scenarioId: 'spend',
        nodes: [['user', 40, 80], ['ui', 420, 80], ['ledger', 420, 340], ['db', 40, 340]],
        shows: ['Pantallas', 'Libro de movimientos', 'Base local'],
      },
      {
        id: 'expenses-production', name: 'Gastos · Producción', level: 'DEPLOYMENT', scopeId: 'prod',
        nodes: [['phone', 80, 80], ['runtime', 120, 120], ['i-app', 160, 160], ['storage', 540, 120], ['i-db', 580, 160]],
        shows: ['Teléfono del usuario', 'Proceso de la app', 'Almacenamiento privado', 'App móvil', 'Base local', 'Guarda · Lee y escribe'],
      },
    ],
  };
}

export function libreuml(): AcceptanceSystem {
  const w = writer(emptyArchitectureModel());
  w.el('modeler', 'PERSON', 'Modelador', { description: 'Estudiante o desarrollador que diseña software.' });
  w.el('libre', 'SYSTEM', 'LibreUML', { description: 'Editor de UML, ER y arquitectura que funciona sin conexión.' });
  w.el('github', 'SYSTEM', 'GitHub', { external: true, description: 'Repositorios del usuario.' });
  w.el('oauth', 'SYSTEM', 'Proveedor de identidad', { external: true, description: 'Inicio de sesión con terceros.' });
  w.el('sentry', 'SYSTEM', 'Sentry', { external: true, description: 'Informes de fallos.' });

  w.el('web', 'CONTAINER', 'Aplicación web', { parentId: 'libre', technology: 'TypeScript, React, Konva', description: 'El editor en el navegador.' });
  w.el('desktop', 'CONTAINER', 'Aplicación de escritorio', { parentId: 'libre', technology: 'Electron', description: 'El mismo editor, con archivos del equipo.' });
  w.el('api', 'CONTAINER', 'API', { parentId: 'libre', technology: 'Java, Spring Boot', description: 'Cuentas y sincronización en la nube.' });
  w.el('db', 'CONTAINER', 'Base de datos', { parentId: 'libre', technology: 'SQL', description: 'Usuarios, proyectos y diagramas.' });
  w.el('local', 'CONTAINER', 'Almacenamiento del navegador', { parentId: 'libre', technology: 'localStorage', description: 'Proyectos sin conexión.' });

  w.el('canvas', 'COMPONENT', 'Lienzo', { parentId: 'web', technology: 'react-konva', description: 'Dibuja y edita los diagramas.' });
  w.el('exporter', 'COMPONENT', 'Exportador SVG', { parentId: 'web', technology: 'TypeScript', description: 'Repinta el lienzo como vectores.' });

  w.rel('u1', 'modeler', 'web', 'Diseña diagramas');
  w.rel('u2', 'modeler', 'desktop', 'Diseña diagramas');
  w.rel('u3', 'web', 'local', 'Guarda y abre proyectos');
  w.rel('u4', 'web', 'api', 'Sincroniza proyectos', 'HTTPS, JSON');
  w.rel('u5', 'desktop', 'api', 'Sincroniza proyectos', 'HTTPS, JSON');
  w.rel('u6', 'api', 'db', 'Lee y escribe', 'SQL');
  w.rel('u7', 'api', 'oauth', 'Verifica identidades', 'OAuth 2');
  w.rel('u8', 'web', 'github', 'Importa y publica', 'HTTPS');
  w.rel('u9', 'web', 'sentry', 'Envía fallos', 'HTTPS');
  w.rel('u10', 'canvas', 'exporter', 'Entrega las capas dibujadas');

  w.scenario('export', 'Exportar un diagrama', [
    ['modeler', 'canvas', 'Pide exportar a SVG'],
    ['canvas', 'exporter', 'Entrega las capas dibujadas'],
    ['exporter', 'modeler', 'Descarga el archivo'],
  ]);

  w.el('prod', 'ENVIRONMENT', 'Producción');
  w.el('laptop', 'DEPLOYMENT_NODE', 'Equipo del usuario', { parentId: 'prod', technology: 'Windows, macOS o Linux' });
  w.el('browser', 'DEPLOYMENT_NODE', 'Navegador', { parentId: 'laptop', technology: 'Chromium, Firefox, Safari' });
  w.el('electron', 'DEPLOYMENT_NODE', 'Proceso de escritorio', { parentId: 'laptop', technology: 'Electron' });
  w.el('cdn', 'INFRA_NODE', 'Vercel', { parentId: 'prod', technology: 'CDN de estáticos' });
  w.el('server', 'DEPLOYMENT_NODE', 'Servidor', { parentId: 'prod', technology: 'Linux' });
  w.el('jvm', 'DEPLOYMENT_NODE', 'Máquina virtual Java', { parentId: 'server', technology: 'JVM' });
  w.el('dbhost', 'DEPLOYMENT_NODE', 'Servidor de datos', { parentId: 'prod', technology: 'Motor relacional' });
  w.el('i-web', 'INSTANCE', '', { parentId: 'browser', instanceOf: 'web' });
  w.el('i-local', 'INSTANCE', '', { parentId: 'browser', instanceOf: 'local' });
  w.el('i-desktop', 'INSTANCE', '', { parentId: 'electron', instanceOf: 'desktop' });
  w.el('i-api', 'INSTANCE', '', { parentId: 'jvm', instanceOf: 'api' });
  w.el('i-db', 'INSTANCE', '', { parentId: 'dbhost', instanceOf: 'db' });
  w.rel('d1', 'cdn', 'i-web', 'Sirve los archivos', 'HTTPS');

  return {
    name: 'LibreUML',
    model: w.model(),
    diagrams: [
      {
        id: 'libre-landscape', name: 'LibreUML · Panorama', level: 'CONTEXT',
        nodes: [['modeler', 380, 40], ['libre', 380, 280], ['github', 60, 540], ['oauth', 380, 540], ['sentry', 700, 540]],
        shows: ['Modelador', 'LibreUML', 'GitHub', 'Sentry'],
      },
      {
        id: 'libre-context', name: 'LibreUML · Contexto', level: 'SYSTEM_CONTEXT', scopeId: 'libre',
        nodes: [['modeler', 380, 40], ['libre', 380, 280], ['github', 60, 540], ['oauth', 380, 540], ['sentry', 700, 540]],
        shows: ['Modelador', 'LibreUML', 'Proveedor de identidad'],
      },
      {
        id: 'libre-containers', name: 'LibreUML · Contenedores', level: 'CONTAINER', scopeId: 'libre',
        nodes: [
          ['modeler', 440, 0], ['web', 240, 240], ['desktop', 700, 240], ['local', 240, 520],
          ['api', 560, 520], ['db', 560, 780], ['github', -120, 240], ['sentry', -120, 520], ['oauth', 920, 520],
        ],
        shows: ['Aplicación web', 'Aplicación de escritorio', 'API', 'Base de datos', 'Almacenamiento del navegador'],
      },
      {
        id: 'libre-export', name: 'LibreUML · Exportar un diagrama', level: 'DYNAMIC', scenarioId: 'export',
        nodes: [['modeler', 60, 200], ['canvas', 440, 60], ['exporter', 440, 360]],
        shows: ['Lienzo', 'Exportador SVG'],
      },
      {
        id: 'libre-production', name: 'LibreUML · Producción', level: 'DEPLOYMENT', scopeId: 'prod',
        nodes: [
          ['laptop', 0, 0], ['browser', 40, 40], ['i-web', 80, 80], ['i-local', 80, 280], ['electron', 40, 480], ['i-desktop', 80, 520],
          ['server', 520, 0], ['jvm', 560, 40], ['i-api', 600, 80], ['dbhost', 560, 340], ['i-db', 600, 380], ['cdn', 560, 620],
        ],
        shows: ['Equipo del usuario', 'Navegador', 'Máquina virtual Java', 'Servidor de datos', 'Vercel', 'API'],
      },
    ],
  };
}
