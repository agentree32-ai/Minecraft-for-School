package org.teavm.classlib.java.util;
public final class THexFormat { private static final THexFormat I = new THexFormat(); private static final char[] D = "0123456789abcdef".toCharArray();
  public static THexFormat of() { return I; } public THexFormat withUpperCase() { return this; } public THexFormat withLowerCase() { return this; }
  public String formatHex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) { s.append(D[(x >> 4) & 15]).append(D[x & 15]); } return s.toString(); }
  public byte[] parseHex(CharSequence s) { byte[] r = new byte[s.length() / 2]; for (int i = 0; i < r.length; i++) r[i] = (byte) Integer.parseInt(s.subSequence(2 * i, 2 * i + 2).toString(), 16); return r; }
  public String toHexDigits(byte v) { return "" + D[(v >> 4) & 15] + D[v & 15]; }
  public String toHexDigits(int v) { String s = Integer.toHexString(v); while (s.length() < 8) s = "0" + s; return s; }
  public String toHexDigits(long v) { String s = Long.toHexString(v); while (s.length() < 16) s = "0" + s; return s; }
  public static boolean isHexDigit(int c) { return Character.digit(c, 16) >= 0; } public static int fromHexDigit(int c) { return Character.digit(c, 16); }
  public static int fromHexDigits(CharSequence s) { return Integer.parseUnsignedInt(s.toString(), 16); }   public String toHexDigits(long v, int digits) { String s = Long.toHexString(v); if (s.length() > digits) s = s.substring(s.length() - digits); while (s.length() < digits) s = "0" + s; return s; }
  public String toHexDigits(short v) { return toHexDigits(v & 0xffffL, 4); } public String toHexDigits(char v) { return toHexDigits((long) v, 4); }
  public static long fromHexDigitsToLong(CharSequence s) { return Long.parseUnsignedLong(s.toString(), 16); }
  public static long fromHexDigitsToLong(CharSequence s, int from, int to) { return Long.parseUnsignedLong(s.subSequence(from, to).toString(), 16); }
  public static int fromHexDigits(CharSequence s, int from, int to) { return Integer.parseUnsignedInt(s.subSequence(from, to).toString(), 16); }
  public String formatHex(byte[] b, int from, int to) { return formatHex(java.util.Arrays.copyOfRange(b, from, to)); }
  public THexFormat withDelimiter(String d) { return this; } public THexFormat withPrefix(String p) { return this; } public THexFormat withSuffix(String p) { return this; }
  public boolean isUpperCase() { return false; }
}
