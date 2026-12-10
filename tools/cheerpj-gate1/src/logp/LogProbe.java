import java.lang.reflect.*; import java.net.*;
// Reports ONLY via HTTP checkpoints, so it is unaffected by System.out redirection.
public class LogProbe {
  static long t0 = System.currentTimeMillis();
  static void ping(String m) { try { var in = new URL("http://127.0.0.1:8080/ping?m=" + URLEncoder.encode("[" + (System.currentTimeMillis() - t0) + "ms] " + m, "UTF-8")).openStream(); in.readAllBytes(); in.close(); } catch (Throwable e) {} }
  static String desc(Throwable e) { StringBuilder b = new StringBuilder(e.getClass().getName() + ": " + e.getMessage());
    try { StackTraceElement[] s = e.getStackTrace(); b.append(" frames=").append(s.length); for (int i = 0; i < Math.min(12, s.length); i++) b.append(" | ").append(s[i]); } catch (Throwable x) {}
    if (e.getCause() != null && e.getCause() != e) b.append(" CAUSE ").append(desc(e.getCause())); return b.toString(); }
  interface Step { void run() throws Throwable; }
  static void step(String name, Step s) { ping(">> " + name); try { s.run(); ping("<< OK " + name); } catch (Throwable e) { Throwable c = e instanceof InvocationTargetException i && i.getCause() != null ? i.getCause() : e; ping("<< FAIL " + name + " :: " + desc(c)); } }
  static Object call(String cls, String m) throws Throwable { Method x = Class.forName(cls).getDeclaredMethod(m); x.setAccessible(true); return x.invoke(null); }
  public static void main(String[] a) {
    ping("START LogProbe mode=" + (a.length > 0 ? a[0] : ""));
    if (!(a.length > 0 && a[0].equals("datagen"))) step("tryDetectVersion", () -> call("net.minecraft.SharedConstants", "tryDetectVersion"));
    step("log4j LogManager.getLogger + error()", () -> { Object l = Class.forName("org.apache.logging.log4j.LogManager").getMethod("getLogger", String.class).invoke(null, "probe");
      l.getClass().getMethod("error", String.class).invoke(l, "LOG4J_ERROR_LINE"); });
    step("log4j info()", () -> { Object l = Class.forName("org.apache.logging.log4j.LogManager").getMethod("getLogger", String.class).invoke(null, "probe");
      l.getClass().getMethod("info", String.class).invoke(l, "LOG4J_INFO_LINE"); });
    step("slf4j LogUtils.getLogger().info()", () -> { Object l = call("com.mojang.logging.LogUtils", "getLogger");
      Class.forName("org.slf4j.Logger").getMethod("info", String.class).invoke(l, "SLF4J_INFO_LINE"); });
    step("LoggedPrintStream.println", () -> { Constructor<?> c = Class.forName("net.minecraft.server.LoggedPrintStream").getConstructor(String.class, java.io.OutputStream.class);
      java.io.PrintStream ps = (java.io.PrintStream) c.newInstance("STDOUT", System.out); ps.println("LOGGED_PRINTSTREAM_LINE"); });
    if (a.length > 0 && a[0].equals("boot")) {
      step("Bootstrap.bootStrap", () -> call("net.minecraft.server.Bootstrap", "bootStrap"));
      step("println after bootStrap", () -> System.out.println("AFTER_BOOT_PRINTLN"));
      step("ClientBootstrap.bootstrap", () -> call("net.minecraft.client.ClientBootstrap", "bootstrap"));
      step("Bootstrap.validate", () -> call("net.minecraft.server.Bootstrap", "validate"));
    }
    if (a.length > 0 && a[0].equals("datagen")) {
      Thread.setDefaultUncaughtExceptionHandler((t, e) -> ping("UNCAUGHT thread=" + t.getName() + " :: " + desc(e)));
      step("data.Main --reports", () -> Class.forName("net.minecraft.data.Main").getMethod("main", String[].class).invoke(null, (Object) new String[]{"--reports", "--output", "/files/gen2"}));
    }
    ping("LOGPROBE_DONE");
  }
}
