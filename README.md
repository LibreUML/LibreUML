
# LibreUML

![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)
![Modeler](https://img.shields.io/badge/modeler-0.10.0-green.svg)
[![CI](https://github.com/LibreUML/LibreUML/actions/workflows/ci.yml/badge.svg)](https://github.com/LibreUML/LibreUML/actions/workflows/ci.yml)
![Stack](https://img.shields.io/badge/stack-React%20%7C%20Konva%20%7C%20TypeScript-blueviolet)
[![GitHub stars](https://img.shields.io/github/stars/LibreUML/LibreUML?style=social)](https://github.com/LibreUML/LibreUML/stargazers)

**Plataforma open source de modelado de arquitectura de software.**

LibreUML nació para hacer que el modelado visual sea accesible, moderno y útil de verdad — sin barreras de precio, sin instalación obligatoria, sin depender de herramientas que llevan 20 años sin actualizarse.

> ⭐ Si LibreUML te resulta útil, **dale una estrella al repo** y compártelo con tus compañeros: es la forma más fácil de ayudarnos a crecer.

---

## El ecosistema

LibreUML no es una sola app. Es un monorepo con dos productos que crecen juntos:

### 🖊️ LibreUML Modeler
El editor de diagramas. Cubre diez tipos de diagrama UML, entidad-relación y C4, con un modelo semántico compartido entre vistas — igual que hace Enterprise Architect, pero en el browser y gratis.

Con ellos quedan cubiertas las cinco vistas del **modelo 4+1** (Kruchten): lógica, proceso, desarrollo, física y escenarios.

Lo que ya tiene:
- Editor de diagramas con canvas Konva
- Modelo semántico real — los elementos tienen tipo, atributos y relaciones, no son solo cajas
- Un solo modelo por proyecto — la misma clase aparece en varios diagramas sin duplicarse, y si cambia de nombre cambia en todos
- Arquitectura C4 por niveles, con registro de decisiones (ADR) enlazado a los elementos
- Generación de código Java (forward engineering)
- Importación desde `.java` (reverse engineering)
- Importación de Mermaid (secuencia y clases) como modelo editable
- Importación y exportación de UML estándar (`.xmi`, `.uml`)
- Cloud sync con cuenta propia
- Soporte completo ES / EN

### 🎓 LibreUML Academy
El componente educativo. La idea es convertir el editor en un entorno de aprendizaje guiado donde los estudiantes construyan sistemas, los rompan y entiendan por qué — sin memorizar notación, sino desarrollando pensamiento de diseño.

Academy está en desarrollo temprano. La visión completa está en [`docs/academy/VISION.md`](docs/academy/VISION.md).

---

## ¿Por qué existe esto?

Las herramientas UML disponibles hoy tienen al menos uno de estos problemas:

- **Enterprise Architect:** la referencia de la industria, pero caro, solo Windows, UX de los 90s
- **StarUML:** simple pero desactualizado y sin colaboración
- **draw.io / Lucidchart:** genéricos — cajas y flechas sin semántica UML real
- **PlantUML:** solo texto, sin interfaz visual

LibreUML apunta al hueco que dejan todos: moderno, gratuito, con semántica UML real y preparado para los frameworks de arquitectura que usan los equipos hoy.

---

## Features actuales

### Editor de diagramas

- Drag & drop desde la paleta de herramientas
- Validación en tiempo real (previene relaciones inválidas)
- Modo oscuro nativo
- Atajos de teclado (Ctrl+Z/Y, Ctrl+K para spotlight, etc.)
- Spotlight search para encontrar elementos en el diagrama
- Auto-layout automático

### Tipos de diagrama disponibles

| Diagrama | Vista 4+1 |
|---|---|
| Clases | Lógica |
| Objetos | Lógica |
| Modelo de dominio | Lógica |
| Máquina de estados | Lógica |
| Secuencia | Proceso |
| Actividad | Proceso |
| Componentes | Desarrollo |
| Paquetes | Desarrollo |
| Despliegue | Física |
| Casos de uso | Escenarios (+1) |
| Entidad-relación (Chen y pata de gallo) | — |
| Arquitectura C4 | — |

### Arquitectura C4 y decisiones

- **Panorama, contexto, contenedores, componentes y código** en un solo modelo: se entra a cada caja y se vuelve por la ruta de arriba
- Vistas dinámicas (escenarios paso a paso) y de despliegue
- **Vistas parciales** de un nivel, para explicar solo una parte de un sistema grande
- Registro de decisiones (ADR) enlazado a los elementos que afecta
- Informe de arquitectura en Markdown, con los diagramas en Mermaid

### Entrada y salida

| Formato | Importar | Exportar |
|---|---|---|
| UML 2.5 (`.xmi`, `.uml`), también de otras herramientas | ✅ | ✅ |
| Mermaid (secuencia y clases) | ✅ | — |
| Código Java | ✅ | ✅ |
| SQL (desde entidad-relación) | — | ✅ |
| Imagen PNG y SVG | — | ✅ |

### Code engineering

- **Forward:** diseña en el editor, genera proyecto Java (Maven o Gradle)
- **Reverse:** importa `.java` y reconstruye el diagrama automáticamente

### Cloud

- Proyectos sincronizados en la nube con cuenta propia
- Local-first por defecto — funciona 100% offline

---

## Stack

| Capa | Tecnología |
|---|---|
| UI | React 19 + TypeScript |
| Bundler | Vite |
| Canvas | Konva + react-konva |
| Estado | Zustand (immer + persist selectivo) |
| Estilos | Tailwind CSS |
| Tests | Vitest + Playwright |
| Escritorio | Electron |
| i18n | react-i18next |
| Monorepo | Turborepo |

---

## Getting Started

### Prerrequisitos

- Node.js 20+
- npm

### Instalación

```bash
# Clonar el repositorio
git clone https://github.com/LibreUML/LibreUML.git
cd LibreUML

# Instalar dependencias (instala todo el monorepo)
npm install

# Iniciar en modo desarrollo
npm run dev
```

El Modeler corre en `http://localhost:5173` por defecto.

### Tests

```bash
npm run test    # corre todos los tests del monorepo
npm run build   # build de producción (tsc -b + vite)
```

---

## Estructura del monorepo

```
LibreUML/
├── apps/
│   ├── modeler/     ← el editor de diagramas
│   └── academy/     ← la plataforma educativa
├── packages/        ← código compartido entre apps
├── docs/            ← documentación técnica
└── turbo.json       ← configuración del monorepo
```

---

## Documentación

- [Visión del proyecto](docs/VISION.md)
- [Modeler — Arquitectura técnica](docs/modeler/ARCHITECTURE.md)
- [Modeler — Getting started](docs/modeler/onboarding/GETTING_STARTED.md)
- [Academy — Visión educativa](docs/academy/VISION.md)
- [Academy — Para educadores](docs/academy/FOR_EDUCATORS.md)

---

## Contribuir

LibreUML es un proyecto open source. Las contribuciones son bienvenidas.

Lee la guía de [CONTRIBUTING.md](CONTRIBUTING.md). Antes de arrancar con algo grande, abre un issue para alinear el enfoque. El proyecto tiene convenciones de commits y de ramas documentadas: los PRs externos se abren contra la rama `contributors`, no contra `main`.

---

## Licencia

LibreUML se distribuye bajo la **[GNU AGPL-3.0](LICENSE)**. Es libre de usar, estudiar, modificar y distribuir, incluyendo entornos educativos y el uso interno en empresas; si modificas LibreUML y lo ofreces como servicio en red, debes publicar tus cambios bajo la misma licencia.

Si necesitas integrarlo en un producto propietario sin las obligaciones de la AGPL, existe una [licencia comercial](COMMERCIAL_LICENSE.md).

---

<p align="center">
  Hecho con ❤️ para quien aprende y para quien diseña.
</p>
