import java.lang.reflect.*;
public class Stages {
  static void stage(String name, String cls, String method) {
    long t = System.currentTimeMillis();
    System.out.println(">> STAGE " + name);
    try { Method m = Class.forName(cls).getDeclaredMethod(method); m.setAccessible(true); m.invoke(null);
      System.out.println("<< OK " + name + " ms=" + (System.currentTimeMillis() - t)); }
    catch (InvocationTargetException e) { System.out.println("<< FAIL " + name + " ms=" + (System.currentTimeMillis() - t)); Launch.dump(e.getCause()); }
    catch (Throwable e) { System.out.println("<< FAIL(reflect) " + name); Launch.dump(e); }
  }
  public static void main(String[] a) throws Exception {
    System.out.println("os.name=" + System.getProperty("os.name") + " os.arch=" + System.getProperty("os.arch") + " java.library.path=" + System.getProperty("java.library.path"));
    long t = System.currentTimeMillis();
    try { Class.forName("net.minecraft.client.main.Main"); System.out.println("Main.<clinit> ok ms=" + (System.currentTimeMillis()-t)); } catch (Throwable e) { Launch.dump(e); }
    String only = a.length > 0 ? a[0] : "all";
    stage("tryDetectVersion", "net.minecraft.SharedConstants", "tryDetectVersion");
    if (only.equals("all") || only.contains("natives")) stage("NativeLibrariesBootstrap.loadLibraries", "com.mojang.blaze3d.platform.NativeLibrariesBootstrap", "loadLibraries");
    if (only.equals("all") || only.contains("boot")) {
      stage("Bootstrap.bootStrap", "net.minecraft.server.Bootstrap", "bootStrap");
      stage("ClientBootstrap.bootstrap", "net.minecraft.client.ClientBootstrap", "bootstrap");
      stage("Bootstrap.validate", "net.minecraft.server.Bootstrap", "validate");
    }
    System.out.println("STAGES_DONE total ms=" + (System.currentTimeMillis() - t));
  }
}
