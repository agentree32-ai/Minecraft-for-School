package org.teavm.classlib.java.util.concurrent.locks;
public class TLockSupport { private TLockSupport() {}
  public static void park() { Thread.yield(); } public static void park(Object b) { Thread.yield(); }
  public static void parkNanos(long n) { try { Thread.sleep(Math.max(1, n / 1000000)); } catch (InterruptedException e) { } }
  public static void parkNanos(Object b, long n) { parkNanos(n); } public static void unpark(Thread t) { } }
