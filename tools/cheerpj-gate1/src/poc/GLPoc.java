import java.lang.reflect.Field;
// Minimal Java -> JavaScript native -> WebGL2 pipeline check (NOT an LWJGL implementation).
public class GLPoc {
  static native long retLong(long a);                        // 64-bit return/param round trip
  static native int jsReadInt(long ptr);                      // JS dereferences a Java Unsafe pointer
  static native void jsWriteInt(long ptr, int v);             // JS writes into Java Unsafe memory
  static native int glInit(int w, int h);                     // create canvas + WebGL2 context
  static native int glProgram(String vs, String fs);          // compile + link, returns handle (0 = fail)
  static native int glBuffer(long ptr, long bytes);           // upload vertex data from a raw pointer
  static native void glDrawTris(int prog, int buf, int vertexCount, float time);
  static native void glRead(int x, int y, int w, int h, long ptr); // readPixels into a raw pointer
  static native int glNop();
  static native int jsNop();                                  // overhead measurement (glGetError)

  public static void main(String[] a) throws Exception {
    Field f = sun.misc.Unsafe.class.getDeclaredField("theUnsafe"); f.setAccessible(true);
    sun.misc.Unsafe U = (sun.misc.Unsafe) f.get(null);
    // 1. 64-bit values
    long[] vals = {5L, 1L << 40, (1L << 53) + 1, -2L, Long.MAX_VALUE};
    for (long v : vals) { long r = retLong(v); System.out.println("LONG in=" + v + " out=" + r + (r == v + 1 ? " OK" : " MISMATCH")); }
    // 2. Pointer sharing between Unsafe and JS
    long p = U.allocateMemory(16); U.putInt(p, 0xCAFEBABE);
    int seen = jsReadInt(p); System.out.println("PTR js read " + Integer.toHexString(seen) + (seen == 0xCAFEBABE ? " OK" : " MISMATCH"));
    jsWriteInt(p + 4, 0x13579BDF); int back = U.getInt(p + 4);
    System.out.println("PTR java read after js write " + Integer.toHexString(back) + (back == 0x13579BDF ? " OK" : " MISMATCH"));
    // 3. WebGL2 pipeline
    System.out.println("GL init=" + glInit(256, 256));
    String vs = "#version 300 es\nlayout(location=0) in vec2 pos; layout(location=1) in vec3 col; out vec3 c;\nvoid main(){ c=col; gl_Position=vec4(pos,0.0,1.0); }";
    String fs = "#version 300 es\nprecision mediump float; in vec3 c; uniform float t; out vec4 o;\nvoid main(){ o=vec4(c,1.0); }";
    int prog = glProgram(vs, fs); System.out.println("GL program=" + prog);
    float[] v = { -0.9f,-0.9f, 1,0,0,   0.9f,-0.9f, 0,1,0,   0.0f,0.9f, 0,0,1 };
    long vp = U.allocateMemory(v.length * 4L);
    for (int i = 0; i < v.length; i++) U.putFloat(vp + i * 4L, v[i]);
    int buf = glBuffer(vp, v.length * 4L); System.out.println("GL buffer=" + buf);
    glDrawTris(prog, buf, 3, 0f);
    long px = U.allocateMemory(4L * 4 * 4);
    glRead(126, 100, 4, 4, px);
    int r = U.getByte(px) & 255, g = U.getByte(px + 1) & 255, b = U.getByte(px + 2) & 255, al = U.getByte(px + 3) & 255;
    System.out.println("GL pixel(126,100) rgba=" + r + "," + g + "," + b + "," + al + ((al == 255 && (r + g + b) > 200) ? " RENDERED" : " NOT-RENDERED"));
    glRead(2, 250, 1, 1, px);
    System.out.println("GL corner pixel rgba=" + (U.getByte(px)&255) + "," + (U.getByte(px+1)&255) + "," + (U.getByte(px+2)&255) + "," + (U.getByte(px+3)&255) + " (expect clear colour 25,25,38)");
    // 4. Native call overhead
    for (int w = 0; w < 2; w++) { long t = System.nanoTime(); int s = 0; for (int i = 0; i < 20000; i++) s += glNop();
      System.out.println("GL nop x20000 ms=" + (System.nanoTime() - t) / 1_000_000 + " per-call-us=" + (System.nanoTime() - t) / 20000 / 1000.0 + " s=" + s); }
    for (int w = 0; w < 2; w++) { long t = System.nanoTime(); int s = 0; for (int i = 0; i < 100000; i++) s += jsNop();
      System.out.println("EMPTY native x100000 per-call-us=" + (System.nanoTime() - t) / 100000 / 1000.0); }
    long t = System.nanoTime(); for (int i = 0; i < 2000; i++) glDrawTris(prog, buf, 3, i);
    System.out.println("GL draw x2000 ms=" + (System.nanoTime() - t) / 1_000_000);
    System.out.println("GLPOC_DONE");
  }
}
