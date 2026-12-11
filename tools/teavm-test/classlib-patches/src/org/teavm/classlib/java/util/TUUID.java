package org.teavm.classlib.java.util;
/** Full 128-bit UUID (private test replacement for TeaVM's string-only stub). */
public final class TUUID implements java.io.Serializable, Comparable<TUUID> {
  private final long msb, lsb;
  public TUUID(long m, long l) { msb = m; lsb = l; }
  public long getMostSignificantBits() { return msb; } public long getLeastSignificantBits() { return lsb; }
  public int version() { return (int) ((msb >> 12) & 0x0f); } public int variant() { return (int) ((lsb >>> (64 - (lsb >>> 62))) & (lsb >> 63)); }
  public static TUUID randomUUID() { java.util.Random r = new java.util.Random(); long m = r.nextLong(), l = r.nextLong();
    m = (m & ~0xF000L) | 0x4000L; l = (l & 0x3FFFFFFFFFFFFFFFL) | 0x8000000000000000L; return new TUUID(m, l); }
  public static TUUID nameUUIDFromBytes(byte[] name) { byte[] d = Md5.digest(name); d[6] &= 0x0f; d[6] |= 0x30; d[8] &= 0x3f; d[8] |= (byte) 0x80;
    long m = 0, l = 0; for (int i = 0; i < 8; i++) m = (m << 8) | (d[i] & 0xff); for (int i = 8; i < 16; i++) l = (l << 8) | (d[i] & 0xff); return new TUUID(m, l); }
  public static TUUID fromString(String s) { String[] p = s.split("-"); if (p.length != 5) throw new IllegalArgumentException("Invalid UUID string: " + s);
    long m = Long.parseLong(p[0], 16); m = (m << 16) | Long.parseLong(p[1], 16); m = (m << 16) | Long.parseLong(p[2], 16);
    long l = Long.parseLong(p[3], 16); l = (l << 48) | Long.parseLong(p[4], 16); return new TUUID(m, l); }
  private static String hex(long v, int digits) { String s = Long.toHexString(v); StringBuilder b = new StringBuilder(); for (int i = s.length(); i < digits; i++) b.append('0'); return b.append(s).toString(); }
  public String toString() { return hex(msb >>> 32, 8) + "-" + hex((msb >>> 16) & 0xffff, 4) + "-" + hex(msb & 0xffff, 4) + "-" + hex(lsb >>> 48, 4) + "-" + hex(lsb & 0xffffffffffffL, 12); }
  public int hashCode() { long h = msb ^ lsb; return ((int) (h >> 32)) ^ (int) h; }
  public boolean equals(Object o) { if (!(o instanceof TUUID)) return false; TUUID u = (TUUID) o; return u.msb == msb && u.lsb == lsb; }
  public int compareTo(TUUID v) { int c = Long.compare(msb, v.msb); return c != 0 ? c : Long.compare(lsb, v.lsb); }
  static final class Md5 { private static final int[] S = {7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21};
    static byte[] digest(byte[] msg) { int[] K = new int[64]; for (int i = 0; i < 64; i++) K[i] = (int) (long) Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296.0);
      int a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476; int n = ((msg.length + 8) / 64 + 1) * 64; byte[] m = new byte[n];
      System.arraycopy(msg, 0, m, 0, msg.length); m[msg.length] = (byte) 0x80; long bits = (long) msg.length * 8; for (int i = 0; i < 8; i++) m[n - 8 + i] = (byte) (bits >>> (8 * i));
      for (int off = 0; off < n; off += 64) { int[] w = new int[16]; for (int i = 0; i < 16; i++) w[i] = (m[off+4*i]&0xff)|((m[off+4*i+1]&0xff)<<8)|((m[off+4*i+2]&0xff)<<16)|((m[off+4*i+3]&0xff)<<24);
        int A = a0, B = b0, Cc = c0, D = d0; for (int i = 0; i < 64; i++) { int F, g; if (i < 16) { F = (B & Cc) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & Cc); g = (5*i+1)%16; }
          else if (i < 48) { F = B ^ Cc ^ D; g = (3*i+5)%16; } else { F = Cc ^ (B | ~D); g = (7*i)%16; } F = F + A + K[i] + w[g]; A = D; D = Cc; Cc = B; B = B + Integer.rotateLeft(F, S[i]); }
        a0 += A; b0 += B; c0 += Cc; d0 += D; }
      byte[] r = new byte[16]; int[] h = {a0, b0, c0, d0}; for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) r[4*i+j] = (byte) (h[i] >>> (8*j)); return r; } }
}
