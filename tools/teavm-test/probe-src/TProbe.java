public class TProbe {
  interface Step { void run() throws Throwable; }
  static long t0; static final java.io.PrintStream OUT = System.out;
  static void step(String name, Step s) {
    long t = System.currentTimeMillis();
    OUT.println(">> " + name + " at " + (t - t0) + "ms");
    try { s.run(); OUT.println("<< OK " + name + " " + (System.currentTimeMillis() - t) + "ms"); }
    catch (Throwable e) { OUT.println("<< FAIL " + name + " " + (System.currentTimeMillis() - t) + "ms :: " + e); for (Throwable c = e.getCause(); c != null && c != e; c = c.getCause()) OUT.println("   caused by: " + c); }
  }
  public static void main(String[] a) {
    t0 = System.currentTimeMillis();
    System.setProperty("log4j2.loggerContextFactory", "org.apache.logging.log4j.simple.SimpleLoggerContextFactory");
    OUT.println("TPROBE START");
    step("tryDetectVersion", () -> net.minecraft.SharedConstants.tryDetectVersion());
    step("statics", () -> {
      OUT.println("   ROOT_REGISTRY_NAME=" + net.minecraft.core.registries.Registries.ROOT_REGISTRY_NAME);
      OUT.println("   GAME_EVENT=" + net.minecraft.core.registries.Registries.GAME_EVENT);
      OUT.println("   BLOCK=" + net.minecraft.core.registries.Registries.BLOCK);
      OUT.println("   BUILT_IN=" + net.minecraft.core.RegistrationInfo.BUILT_IN);
      OUT.println("   id=" + net.minecraft.resources.Identifier.withDefaultNamespace("test"));
    });
    step("Bootstrap.bootStrap", () -> net.minecraft.server.Bootstrap.bootStrap());
    step("ClientBootstrap.bootstrap", () -> net.minecraft.client.ClientBootstrap.bootstrap());
    step("Bootstrap.validate", () -> net.minecraft.server.Bootstrap.validate());
    OUT.println("TPROBE DONE total " + (System.currentTimeMillis() - t0) + "ms");
  }
}
