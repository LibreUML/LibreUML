import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.eclipse.emf.common.util.Diagnostic;
import org.eclipse.emf.common.util.URI;
import org.eclipse.emf.ecore.EObject;
import org.eclipse.emf.ecore.resource.Resource;
import org.eclipse.emf.ecore.resource.ResourceSet;
import org.eclipse.emf.ecore.resource.impl.ResourceSetImpl;
import org.eclipse.emf.ecore.util.Diagnostician;
import org.eclipse.emf.ecore.util.EcoreUtil;
import org.eclipse.uml2.uml.NamedElement;
import org.eclipse.uml2.uml.resources.util.UMLResourcesUtil;

/**
 * Opens XMI files with Eclipse UML2, the engine Papyrus reads UML with, and
 * says what it could not load, resolve or accept. Exit code 1 when anything is
 * wrong. See README.md.
 */
public final class CheckXmi {
  public static void main(String[] args) {
    int bad = 0;
    for (String path : args) {
      List<String> problems = check(new File(path));
      System.out.println((problems.isEmpty() ? "ok    " : "WRONG ") + new File(path).getName());
      for (String problem : problems) System.out.println("        " + problem);
      if (!problems.isEmpty()) bad++;
    }
    System.out.println(args.length - bad + " of " + args.length + " accepted");
    System.exit(bad == 0 ? 0 : 1);
  }

  private static List<String> check(File file) {
    List<String> problems = new ArrayList<>();
    ResourceSet set = UMLResourcesUtil.init(new ResourceSetImpl());
    URI uri = URI.createFileURI(file.getAbsolutePath());
    Resource resource;
    try {
      resource = set.getResource(uri, true);
    } catch (RuntimeException failure) {
      // What was read before the failure is still there, with its own errors.
      resource = set.getResource(uri, false);
      if (resource == null || resource.getErrors().isEmpty()) problems.add("load: " + failure.getMessage());
    }
    if (resource == null) return problems;
    for (Resource.Diagnostic error : resource.getErrors()) problems.add("load: line " + error.getLine() + ": " + error.getMessage());
    for (Resource.Diagnostic warning : resource.getWarnings()) problems.add("load warning: " + warning.getMessage());

    EcoreUtil.resolveAll(resource);
    EcoreUtil.UnresolvedProxyCrossReferencer.find(resource)
        .forEach((missing, from) -> problems.add("dangling: " + EcoreUtil.getURI(missing).fragment()));

    Map<String, Integer> read = new TreeMap<>();
    resource.getAllContents().forEachRemaining((element) -> read.merge(element.eClass().getName(), 1, Integer::sum));
    if (Arrays.asList(System.getProperty("show", "").split(",")).contains("contents")) System.out.println("      " + read);
    for (EObject root : new ArrayList<>(resource.getContents())) {
      if (root instanceof org.eclipse.uml2.uml.Element) collect(Diagnostician.INSTANCE.validate(root), problems);
    }
    return problems;
  }

  private static void collect(Diagnostic diagnostic, List<String> problems) {
    if (!diagnostic.getChildren().isEmpty()) {
      for (Diagnostic child : diagnostic.getChildren()) collect(child, problems);
      return;
    }
    if (diagnostic.getSeverity() < Diagnostic.WARNING) return;
    Object about = diagnostic.getData().isEmpty() ? null : diagnostic.getData().get(0);
    String where = about instanceof EObject element
        ? element.eClass().getName() + " " + (element instanceof NamedElement named && named.getName() != null
            ? named.getName() : EcoreUtil.getURI(element).fragment())
        : "";
    problems.add("rule: " + where + ": " + diagnostic.getMessage());
  }
}
