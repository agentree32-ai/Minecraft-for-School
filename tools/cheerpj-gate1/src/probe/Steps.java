import java.lang.reflect.*;
// Usage: Steps init:<class> call:<class>#<staticMethod> ...   (each step timed, failures fully reported)
public class Steps {
  static void safeDump(Throwable e) {
    try { System.out.println("   type=" + e.getClass().getName()); } catch (Throwable x) { System.out.println("   (type unprintable)"); }
    try { System.out.println("   msg=" + e.getMessage()); } catch (Throwable x) {}
    try { StackTraceElement[] st = e.getStackTrace(); System.out.println("   frames=" + st.length);
      for (int i = 0; i < Math.min(st.length, 40); i++) System.out.println("     at " + st[i]); } catch (Throwable x) { System.out.println("   (stack unavailable: " + x.getClass().getName() + ")"); }
    try { Throwable c = e.getCause(); if (c != null && c != e) { System.out.println("   caused by:"); safeDump(c); } } catch (Throwable x) {}
  }
  public static void main(String[] a) {
    Thread.setDefaultUncaughtExceptionHandler((t, e) -> { System.out.println("UNCAUGHT thread=" + t.getName()); safeDump(e); });
    long t0 = System.currentTimeMillis();
    final Thread mainT = Thread.currentThread();
    Thread w = new Thread(() -> { int n = 0; String last = "";
      while (true) { try { Thread.sleep(3000); } catch (InterruptedException e) { return; }
        StackTraceElement[] st = mainT.getStackTrace(); StringBuilder b = new StringBuilder();
        for (int i = 0; i < Math.min(st.length, 14); i++) b.append("\n     ").append(st[i]);
        String cur = b.toString(); n++;
        System.out.println("~~ SAMPLE " + n + " t=" + (System.currentTimeMillis() - t0) + "ms state=" + mainT.getState() + " depth=" + st.length + (cur.equals(last) ? " (same)" : cur));
        last = cur; if (!mainT.isAlive()) { System.out.println("~~ MAIN THREAD DEAD"); return; } } }, "watchdog");
    w.setDaemon(true); w.start();
    for (String s : a) {
      long t = System.currentTimeMillis(); System.out.println(">> " + s);
      try {
        if (s.startsWith("init:")) Class.forName(s.substring(5), true, Steps.class.getClassLoader());
        else { String[] p = s.substring(5).split("#"); Method m = Class.forName(p[0]).getDeclaredMethod(p[1]); m.setAccessible(true); m.invoke(null); }
        System.out.println("<< OK ms=" + (System.currentTimeMillis() - t));
      } catch (Throwable e) {
        System.out.println("<< FAIL ms=" + (System.currentTimeMillis() - t));
        safeDump(e instanceof InvocationTargetException ite && ite.getCause() != null ? ite.getCause() : e);
      }
    }
    System.out.println("STEPS_DONE ms=" + (System.currentTimeMillis() - t0));
  }
}
