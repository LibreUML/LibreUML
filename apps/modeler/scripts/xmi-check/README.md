# Checking the XMI we export

`CheckXmi.java` opens XMI files with Eclipse UML2, the engine Papyrus reads UML
with. It reports what could not be loaded, references to nothing, and every UML
rule the file breaks. It exits with 1 if any file has a problem.

It is not part of CI: it needs Java 17 or later and jars that are not in this
repository. Run it when an exporter changes.

1. Get the jars. They come in the `plugins` folder of any Papyrus or Eclipse
   Modeling installation: `org.eclipse.emf.common`, `org.eclipse.emf.ecore`,
   `org.eclipse.emf.ecore.xmi`, `org.eclipse.emf.mapping.ecore2xml` and the
   `org.eclipse.uml2.*` ones (`common`, `types`, `uml`, `uml.resources`,
   `uml.profile.standard`). Copy them into one folder.
2. Write one file for each kind of diagram, from `xmiSamples.ts`:

   ```bash
   XMI_OUT=/tmp/xmi npx vitest run src/services/__tests__/xmiSamples.test.ts
   ```

3. Check them, from `apps/modeler`:

   ```bash
   java -cp "/path/to/jars/*" scripts/xmi-check/CheckXmi.java /tmp/xmi/*.uml
   ```

   Add `-Dshow=contents` to count the elements read of each kind. A file can be
   valid and still have lost something, and that shows it.

A new kind of diagram, or a new element of one, goes in `xmiSamples.ts`.
