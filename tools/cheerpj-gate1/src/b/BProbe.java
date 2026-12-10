import java.lang.reflect.*;
public class BProbe {
  static native int jsAdd(int a, int b);          // implemented in JavaScript via cheerpjInit({natives})
  static native long jsCallPtr(long fn, long arg); // simulates LWJGL's JNI.invokePJ(ptr, fn) pattern
  public static void main(String[] a) throws Exception {
    // 1. sun.misc.Unsafe off-heap memory (what LWJGL's MemoryBackendUnsafe uses)
    try {
      Field f = sun.misc.Unsafe.class.getDeclaredField("theUnsafe"); f.setAccessible(true);
      sun.misc.Unsafe U = (sun.misc.Unsafe) f.get(null);
      long p = U.allocateMemory(64); U.putInt(p, 0x12345678); U.putLong(p + 8, 0x1122334455667788L); U.putFloat(p + 16, 3.5f);
      System.out.println("UNSAFE alloc addr=" + p + " int=" + Integer.toHexString(U.getInt(p)) + " long=" + Long.toHexString(U.getLong(p + 8)) + " float=" + U.getFloat(p + 16));
      byte[] arr = new byte[16]; U.copyMemory(null, p, arr, sun.misc.Unsafe.ARRAY_BYTE_BASE_OFFSET, 16);
      System.out.println("UNSAFE copyMemory->array first byte=" + arr[0]);
      java.nio.ByteBuffer bb = java.nio.ByteBuffer.allocateDirect(16); System.out.println("direct ByteBuffer ok cap=" + bb.capacity());
      U.freeMemory(p); System.out.println("UNSAFE_OK");
    } catch (Throwable e) { System.out.println("UNSAFE_FAIL " + e); e.printStackTrace(System.out); }
    // 2. JavaScript natives
    try { System.out.println("JSNATIVE add=" + jsAdd(40, 2)); System.out.println("JSNATIVE callPtr=" + jsCallPtr(7, 5)); System.out.println("JSNATIVE_OK"); }
    catch (Throwable e) { System.out.println("JSNATIVE_FAIL " + e); }
    // 3. Timing of a native round-trip (LWJGL makes one per GL call)
    try { long t = System.nanoTime(); int s = 0; for (int i = 0; i < 100000; i++) s += jsAdd(i, 1);
      System.out.println("JSNATIVE 100k calls ms=" + (System.nanoTime() - t) / 1_000_000 + " " + s); } catch (Throwable e) { System.out.println("timing fail " + e); }
    System.out.println("BPROBE_DONE");
  }
}
