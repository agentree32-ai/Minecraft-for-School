package org.teavm.classlib.java.util.concurrent.atomic;
public class TAtomicLongArray implements java.io.Serializable {
  private final long[] a;
  public TAtomicLongArray(int n) { a = new long[n]; }
  public TAtomicLongArray(long[] src) { a = new long[src.length]; for (int i = 0; i < src.length; i++) a[i] = src[i]; }
  public final int length() { return a.length; }
  @SuppressWarnings("unchecked") public final long get(int i) { return (long) a[i]; }
  public final long getPlain(int i) { return get(i); } public final long getAcquire(int i) { return get(i); } public final long getOpaque(int i) { return get(i); }
  public final void set(int i, long v) { a[i] = v; } public final void lazySet(int i, long v) { a[i] = v; }
  public final void setPlain(int i, long v) { a[i] = v; } public final void setRelease(int i, long v) { a[i] = v; } public final void setOpaque(int i, long v) { a[i] = v; }
  public final long getAndSet(int i, long v) { long o = get(i); a[i] = v; return o; }
  public final boolean compareAndSet(int i, long e, long v) { if (get(i) == e) { a[i] = v; return true; } return false; }
  public final boolean weakCompareAndSet(int i, long e, long v) { return compareAndSet(i, e, v); }
  public final boolean weakCompareAndSetPlain(int i, long e, long v) { return compareAndSet(i, e, v); }
  public final boolean weakCompareAndSetVolatile(int i, long e, long v) { return compareAndSet(i, e, v); }
  public String toString() { StringBuilder b = new StringBuilder("["); for (int i = 0; i < a.length; i++) { if (i > 0) b.append(", "); b.append(a[i]); } return b.append(']').toString(); }
  public final long getAndIncrement(int i) { return a[i]++; } public final long getAndDecrement(int i) { return a[i]--; }
  public final long incrementAndGet(int i) { return ++a[i]; } public final long decrementAndGet(int i) { return --a[i]; }
  public final long getAndAdd(int i, long d) { long o = a[i]; a[i] += d; return o; } public final long addAndGet(int i, long d) { return a[i] += d; }
  public final long getAndUpdate(int i, java.util.function.LongUnaryOperator f) { long o = a[i]; a[i] = f.applyAsLong(o); return o; }
  public final long updateAndGet(int i, java.util.function.LongUnaryOperator f) { return a[i] = f.applyAsLong(a[i]); }
  public final long accumulateAndGet(int i, long x, java.util.function.LongBinaryOperator f) { return a[i] = f.applyAsLong(a[i], x); }
  public final long getAndAccumulate(int i, long x, java.util.function.LongBinaryOperator f) { long o = a[i]; a[i] = f.applyAsLong(o, x); return o; }
}
