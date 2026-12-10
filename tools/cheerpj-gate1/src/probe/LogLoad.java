import java.net.*; import java.io.*; import java.lang.reflect.*;
// Child-first loader over the Minecraft classpath that prints each class it defines (progress trace).
public class LogLoad extends URLClassLoader {
  static int n = 0; static long t0 = System.currentTimeMillis();
  LogLoad(URL[] u) { super(u, ClassLoader.getPlatformClassLoader()); }
  @Override protected Class<?> findClass(String name) throws ClassNotFoundException {
    Class<?> c = super.findClass(name); n++;
    System.out.println("CL " + n + " " + (System.currentTimeMillis() - t0) + " " + name);
    if (n % 25 == 0 || name.contains("Registries") || name.contains("Bootstrap")) ping("CL " + n + " " + (System.currentTimeMillis() - t0) + " " + name);
    return c;
  }
  static void ping(String m) {
    try { java.io.InputStream in = new URL("http://127.0.0.1:8080/ping?m=" + URLEncoder.encode(m, "UTF-8")).openStream(); in.readAllBytes(); in.close(); }
    catch (Throwable e) { if (!pingFailed) { pingFailed = true; System.out.println("ping failed: " + e); } }
  }
  static boolean pingFailed = false;
  public static void main(String[] a) throws Exception {
    ping("START LogLoad");
    String[] cp = a[0].split(":"); URL[] u = new URL[cp.length];
    for (int i = 0; i < cp.length; i++) u[i] = new File(cp[i]).toURI().toURL();
    LogLoad l = new LogLoad(u); Thread.currentThread().setContextClassLoader(l);
    for (int i = 1; i < a.length; i++) { String[] p = a[i].split("#");
      System.out.println(">> " + a[i]); ping(">> " + a[i]);
      try { Method m = Class.forName(p[0], true, l).getDeclaredMethod(p[1]); m.setAccessible(true); m.invoke(null); System.out.println("<< OK " + a[i]); ping("<< OK " + a[i] + " classes=" + n); }
      catch (InvocationTargetException e) { System.out.println("<< FAIL " + a[i]); ping("<< FAIL " + a[i] + " " + e.getCause()); Steps.safeDump(e.getCause()); }
      catch (Throwable e) { System.out.println("<< FAIL " + a[i]); Steps.safeDump(e); } }
    System.out.println("LOGLOAD_DONE classes=" + n); ping("LOGLOAD_DONE classes=" + n);
  }
}
