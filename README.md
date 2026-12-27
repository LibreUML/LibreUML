# LibreUML: free, open-source UML, C4 and ER modeling tool

![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)
![Modeler](https://img.shields.io/badge/modeler-0.10.0-green.svg)
[![CI](https://github.com/LibreUML/LibreUML/actions/workflows/ci.yml/badge.svg)](https://github.com/LibreUML/LibreUML/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/LibreUML/LibreUML?style=social)](https://github.com/LibreUML/LibreUML/stargazers)

**English** · [Español](README.es.md)

LibreUML is a free, local-first modeling tool for software architecture. It draws ten kinds of UML diagrams, entity-relationship models and the C4 model **on top of one shared semantic model**, checks connections against modeling rules while you draw, generates Java code and SQL, and reads and writes XMI. It runs in the browser and as a desktop app for Windows, macOS and Linux.

**[Open it in your browser](https://libreuml.vercel.app)** · **[Download the desktop app](https://github.com/LibreUML/LibreUML/releases/latest)**

![LibreUML Modeler editing a diagram in dark mode](assets/screenshots/hero-dark.png)

> ⭐ If LibreUML is useful to you, **star the repository** and share it: it is the easiest way to help it grow.

---

## Highlights

- **One model, many diagrams.** A project has a single semantic repository. A class, actor or component exists once, appears in as many diagrams as you need, and a rename or delete reaches all of them.
- **Active validation.** Invalid connections are rejected as you draw (for example, inheriting from an enumeration), each diagram type has its own rules, and a Problems panel lists what needs attention, including C4 level rules.
- **UML, ER and C4 together.** All five views of Kruchten's 4+1 model, plus database design and C4 architecture.
- **Architecture decisions (ADR)** linked to the elements they affect.
- **Open formats.** UML 2.5 XMI in and out, Mermaid import, Java code generation, SQL, PNG and SVG.
- **Local-first and private.** Works offline; cloud sync with your own account is optional.
- **Free software** under the AGPL-3.0. English and Spanish interface.

## Diagram types

| Diagram | Standard | 4+1 view |
|---|---|---|
| Class | UML | Logical |
| Object | UML | Logical |
| Domain model | UML | Logical |
| State machine | UML | Logical |
| Sequence | UML | Process |
| Activity | UML | Process |
| Component | UML | Development |
| Package | UML | Development |
| Deployment | UML | Physical |
| Use case | UML | Scenarios (+1) |
| Entity-relationship (Chen and crow's foot) | ER | |
| Architecture | C4 model | |

## C4 architecture and decision records

- Landscape, context, container, component and code levels in one model: step into a box and back out through the breadcrumb
- Dynamic views (step-by-step scenarios) and deployment views
- **Partial views** that explain one part of a large system
- Architecture decision records linked to elements
- Architecture report in Markdown, with the diagrams as Mermaid

## Import and export

| Format | Import | Export |
|---|---|---|
| UML 2.5 (`.xmi`, `.uml`), including files from other tools | ✅ | ✅ |
| Mermaid (sequence and class diagrams) | ✅ | Inside the architecture report |
| Java | One class, interface or enum per file | ✅ Maven or Gradle project |
| SQL (from entity-relationship) | | ✅ |
| PNG and SVG images | | ✅ |

### What to know about Java import

Code generation (diagram to Java) is complete. The other direction is basic: importing a `.java` file creates one type with its attributes and methods. It does not yet draw inheritance or interface lines, or read a whole project.

XMI export is checked with Eclipse UML2, the engine of Eclipse Papyrus.

## Editor

- Drag and drop from the tool palette
- Automatic layout
- Undo and redo
- Spotlight search (Ctrl+K)
- Native dark mode

## FAQ

**Is LibreUML free?** Yes. It is free software under the AGPL-3.0, and a [commercial license](COMMERCIAL_LICENSE.md) exists for proprietary integration.

**Does it need an account or an installation?** No. Open the web app, or install the desktop version. An account is only needed for cloud sync.

**Is it just a drawing tool?** No. Diagrams are views of a semantic model with types, attributes, operations and relationships.

**Can I move my models to other UML tools?** Yes, through XMI. XMI carries the model, not the drawing layout.

## Getting started (development)

Requires Node.js 20 or later.

```bash
git clone https://github.com/LibreUML/LibreUML.git
cd LibreUML
npm install
npm run dev     # http://localhost:5173
npm run test    # tests
npm run build   # production build
```

## Repository layout

```
apps/modeler    the diagram editor (React 19, TypeScript, Konva, Zustand, Vite, Electron)
apps/academy    the learning platform (early development)
packages/       shared code
docs/           documentation
```

**LibreUML Academy**, the educational side of the project, is in early development: see the [vision](docs/academy/VISION.md) and the [guide for educators](docs/academy/FOR_EDUCATORS.md).

## Documentation

- [Project vision](docs/VISION.md)
- [Technical architecture](docs/modeler/ARCHITECTURE.md)
- [Developer onboarding](docs/modeler/onboarding/GETTING_STARTED.md)

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and open an issue before starting something large. External pull requests target the `contributors` branch, not `main`.

## License

[GNU AGPL-3.0](LICENSE). If you modify LibreUML and offer it as a network service, you must publish your changes under the same license. For proprietary use there is a [commercial license](COMMERCIAL_LICENSE.md).
