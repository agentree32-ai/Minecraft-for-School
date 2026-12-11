import java.nio.file.*; import java.util.*;
public class Gen { public static void main(String[] a) throws Exception {
  Path out = Paths.get(a[0]); Set<String> skip = new HashSet<>(Arrays.asList(a[1].split(",")));
  Map<String,String> nonJdkKinds = Map.of("com.lmax.disruptor.EventTranslatorTwoArg","interface","com.lmax.disruptor.EventFactory","interface",
    "org.osgi.framework.FrameworkUtil","class","org.osgi.framework.BundleContext","interface","org.osgi.framework.Bundle","interface","org.apache.log4j.Logger","class");
  for (String n : new String(Files.readAllBytes(Paths.get(a[2]))).trim().split("\\s+")) { if (skip.contains(n)) continue;
    String kind; String ext = ""; boolean java = n.startsWith("java.");
    if (java) { Class<?> c = Class.forName(n, false, Gen.class.getClassLoader()); kind = c.isInterface() ? "interface" : c.isEnum() ? "class" : "class";
      if (!c.isInterface() && c.getSuperclass() != null && Throwable.class.isAssignableFrom(c)) ext = " extends " + c.getSuperclass().getName(); }
    else kind = nonJdkKinds.getOrDefault(n, "class");
    String pkg = n.substring(0, n.lastIndexOf('.')), simple = n.substring(n.lastIndexOf('.') + 1);
    String tp = java ? "org.teavm.classlib." + pkg : pkg, ts = java ? "T" + simple : simple;
    Path f = out.resolve(tp.replace('.', '/')).resolve(ts + ".java"); Files.createDirectories(f.getParent());
    Files.writeString(f, "package " + tp + ";\n/** Link-only placeholder (private test). */\npublic " + kind + " " + ts + ext + " {}\n");
    System.out.println(kind + " " + n + " -> " + tp + "." + ts); } } }
