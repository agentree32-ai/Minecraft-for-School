public class Launch {
  public static void main(String[] a) throws Exception {
    Thread.setDefaultUncaughtExceptionHandler((t, e) -> { System.out.println("UNCAUGHT in " + t.getName()); dump(e); });
    String cls = a[0]; String[] rest = java.util.Arrays.copyOfRange(a, 1, a.length);
    long t0 = System.currentTimeMillis();
    try { Class.forName(cls).getMethod("main", String[].class).invoke(null, (Object) rest); }
    catch (java.lang.reflect.InvocationTargetException e) { dump(e.getCause()); }
    catch (Throwable e) { dump(e); }
    System.out.println("LAUNCH_RETURN after ms=" + (System.currentTimeMillis() - t0));
  }
  static void dump(Throwable e) {
    for (Throwable c = e; c != null; c = c.getCause()) {
      System.out.println("EXC " + c + " msg=" + c.getMessage());
      for (StackTraceElement s : c.getStackTrace()) System.out.println("   at " + s);
      if (c.getCause() == c) break;
    }
  }
}
