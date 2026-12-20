# ✅ Reglas de Validación (Linter)

LibreUML incluye un analizador estático (Linter) que busca "Code Smells" a nivel de diagrama. Estas reglas educan al estudiante sobre buenas prácticas arquitectónicas.

## 🔴 Errores Críticos (Error)
Impiden la generación de código correcta.

1.  **Nombre Duplicado:** Dos clases no pueden llamarse igual en el mismo paquete.
2.  **Ciclo de Herencia:** `A extiende B` y `B extiende A`. (Java no permite herencia circular).
3.  **Implementación Inválida:** Una clase no puede implementar a otra clase, solo a interfaces.

## 🟡 Advertencias de Diseño (Warning)
El código se genera, pero el diseño es sospechoso.

1.  **God Class (Clase Dios):** Una clase con más de 10 relaciones salientes o más de 20 métodos. Sugiere falta de cohesión.
2.  **Dependencia Circular:** `ClaseA` usa a `ClaseB` y `ClaseB` usa a `ClaseA`. Viola el Principio de Inversión de Dependencias.
3.  **Abuso de Herencia:** Más de 3 niveles de profundidad en la jerarquía de herencia. (Prefiera Composición sobre Herencia).
4.  **Interface Vacía:** Una interfaz sin métodos definidos (Marker Interface) suele ser innecesaria en diseños modernos.

---

## 🧩 Diagrama Entidad-Relación

Las reglas ER se evalúan en el panel de Problemas (no bloquean la exportación de imagen).

### 🔴 Errores
1.  **Línea inválida:** una participación debe unir exactamente una **relación** con una **entidad** (no entidad–entidad, ni atributos).
2.  **Cardinalidad inválida:** `min` entero ≥ 0; `max` = N o un entero ≥ 1 y ≥ `min`.
3.  **Atributo derivado que es clave:** una clave no puede ser derivada.

### 🟡 Advertencias
1.  **Entidad sin clave:** una entidad fuerte sin ningún atributo `isKey`.
2.  **Clave parcial en entidad fuerte:** la clave parcial solo tiene sentido en entidades débiles.
3.  **Entidad débil sin relación identificante:** debe participar con total (`min ≥ 1`) y `max = 1` en una relación marcada como identificante.
4.  **Relación con menos de 2 participantes.**
5.  **Relación identificante sin entidad débil.**
6.  **Nombre vacío** en entidad, relación o atributo.
7.  **Atributo multivaluado que forma parte de una clave.**
8.  **Herencia (ISA) sin exactamente un supertipo, o sin subtipos.** Un subtipo hereda la clave, así que no se le pide una propia.

### 🚫 Bloqueadas al dibujar
1.  En una herencia: un segundo supertipo, la misma entidad dos veces o un ciclo.

### ℹ️ Información
1.  En pata de gallo, una relación con más de 2 participantes muestra `(min,max)` como texto en lugar de símbolos.
