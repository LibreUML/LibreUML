# LibreUML: herramienta libre y gratuita de modelado UML, C4 y ER

![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)
![Modeler](https://img.shields.io/badge/modeler-0.10.0-green.svg)
[![CI](https://github.com/LibreUML/LibreUML/actions/workflows/ci.yml/badge.svg)](https://github.com/LibreUML/LibreUML/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/LibreUML/LibreUML?style=social)](https://github.com/LibreUML/LibreUML/stargazers)

[English](README.md) · **Español**

LibreUML es una herramienta gratuita y local-first para modelar arquitectura de software. Dibuja diez tipos de diagrama UML, modelos entidad-relación y el modelo C4 **sobre un único modelo semántico**, comprueba las conexiones mientras dibujas, genera código Java y SQL, y lee y escribe XMI. Funciona en el navegador y como aplicación de escritorio para Windows, macOS y Linux.

**[Abrir en el navegador](https://libreuml.vercel.app)** · **[Descargar la app de escritorio](https://github.com/LibreUML/LibreUML/releases/latest)**

![LibreUML Modeler editando un diagrama en modo oscuro](assets/screenshots/hero-dark.png)

> ⭐ Si LibreUML te resulta útil, **dale una estrella al repo** y compártelo: es la forma más fácil de ayudarnos a crecer.

---

## Lo principal

- **Un modelo, muchos diagramas.** Cada proyecto tiene un único repositorio semántico. Una clase, actor o componente existe una vez, aparece en los diagramas que quieras, y renombrarlo o borrarlo llega a todos.
- **Validación activa.** Las conexiones inválidas se rechazan al dibujar (por ejemplo, heredar de un enumerado), cada tipo de diagrama tiene sus reglas y un panel de Problemas lista lo que hay que revisar, incluidas las reglas de niveles de C4.
- **UML, ER y C4 juntos.** Las cinco vistas del modelo 4+1 de Kruchten, más diseño de bases de datos y arquitectura C4.
- **Decisiones de arquitectura (ADR)** enlazadas a los elementos que afectan.
- **Formatos abiertos.** XMI de UML 2.5 de entrada y salida, importación de Mermaid, generación de Java, SQL, PNG y SVG.
- **Local-first y privado.** Funciona sin conexión; la sincronización en la nube es opcional.
- **Software libre** bajo AGPL-3.0. Interfaz en español e inglés.

## Tipos de diagrama

| Diagrama | Estándar | Vista 4+1 |
|---|---|---|
| Clases | UML | Lógica |
| Objetos | UML | Lógica |
| Modelo de dominio | UML | Lógica |
| Máquina de estados | UML | Lógica |
| Secuencia | UML | Proceso |
| Actividad | UML | Proceso |
| Componentes | UML | Desarrollo |
| Paquetes | UML | Desarrollo |
| Despliegue | UML | Física |
| Casos de uso | UML | Escenarios (+1) |
| Entidad-relación (Chen y pata de gallo) | ER | |
| Arquitectura | Modelo C4 | |

## Arquitectura C4 y decisiones

- Panorama, contexto, contenedores, componentes y código en un solo modelo: se entra en cada caja y se vuelve por la ruta de arriba
- Vistas dinámicas (escenarios paso a paso) y de despliegue
- **Vistas parciales** para explicar solo una parte de un sistema grande
- Registro de decisiones (ADR) enlazado a los elementos
- Informe de arquitectura en Markdown, con los diagramas en Mermaid

## Importar y exportar

| Formato | Importar | Exportar |
|---|---|---|
| UML 2.5 (`.xmi`, `.uml`), también de otras herramientas | ✅ | ✅ |
| Mermaid (secuencia y clases) | ✅ | Dentro del informe de arquitectura |
| Java | Una clase, interfaz o enumerado por archivo | ✅ proyecto Maven o Gradle |
| SQL (desde entidad-relación) | | ✅ |
| Imagen PNG y SVG | | ✅ |

### Sobre la importación de Java

La generación de código (del diagrama a Java) está completa. El camino contrario es básico: importar un `.java` crea un tipo con sus atributos y métodos. Todavía no dibuja las líneas de herencia o de interfaces, ni lee un proyecto entero.

La exportación XMI se comprueba con Eclipse UML2, el motor de Eclipse Papyrus.

## Editor

- Arrastrar y soltar desde la paleta
- Distribución automática
- Deshacer y rehacer
- Búsqueda rápida (Ctrl+K)
- Modo oscuro nativo

## Preguntas frecuentes

**¿LibreUML es gratis?** Sí. Es software libre bajo AGPL-3.0, y hay una [licencia comercial](COMMERCIAL_LICENSE.md) para integrarlo en productos propietarios.

**¿Necesita cuenta o instalación?** No. Puedes usar la versión web o instalar la de escritorio. La cuenta solo hace falta para sincronizar en la nube.

**¿Es solo una herramienta de dibujo?** No. Los diagramas son vistas de un modelo semántico con tipos, atributos, operaciones y relaciones.

**¿Puedo llevar mis modelos a otras herramientas UML?** Sí, con XMI. XMI lleva el modelo, no la disposición del dibujo.

## Desarrollo

Requiere Node.js 20 o superior.

```bash
git clone https://github.com/LibreUML/LibreUML.git
cd LibreUML
npm install
npm run dev     # http://localhost:5173
npm run test    # tests
npm run build   # build de producción
```

## Estructura del repositorio

```
apps/modeler    el editor de diagramas (React 19, TypeScript, Konva, Zustand, Vite, Electron)
apps/academy    la plataforma educativa (en desarrollo temprano)
packages/       código compartido
docs/           documentación
```

**LibreUML Academy**, la parte educativa, está en desarrollo temprano: mira la [visión](docs/academy/VISION.md) y la [guía para educadores](docs/academy/FOR_EDUCATORS.md).

## Documentación

- [Visión del proyecto](docs/VISION.md)
- [Arquitectura técnica](docs/modeler/ARCHITECTURE.md)
- [Primeros pasos para desarrollar](docs/modeler/onboarding/GETTING_STARTED.md)

## Contribuir

Las contribuciones son bienvenidas. Lee [CONTRIBUTING.md](CONTRIBUTING.md) y abre un issue antes de empezar algo grande. Los PR externos van a la rama `contributors`, no a `main`.

## Licencia

[GNU AGPL-3.0](LICENSE). Si modificas LibreUML y lo ofreces como servicio en red, debes publicar tus cambios con la misma licencia. Para uso propietario existe una [licencia comercial](COMMERCIAL_LICENSE.md).
