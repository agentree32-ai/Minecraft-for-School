package org.teavm.classlib.java.util.concurrent.atomic;
public class TAtomicIntegerArray implements java.io.Serializable {
  private final int[] a;
  public TAtomicIntegerArray(int n) { a = new int[n]; }
  public TAtomicIntegerArray(int[] src) { a = new int[src.length]; for (int i = 0; i < src.length; i++) a[i] = src[i]; }
  public final int length() { return a.length; }
  @SuppressWarnings("unchecked") public final int get(int i) { return (int) a[i]; }
  public final int getPlain(int i) { return get(i); } public final int getAcquire(int i) { return get(i); } public final int getOpaque(int i) { return get(i); }
  public final void set(int i, int v) { a[i] = v; } public final void lazySet(int i, int v) { a[i] = v; }
  public final void setPlain(int i, int v) { a[i] = v; } public final void setRelease(int i, int v) { a[i] = v; } public final void setOpaque(int i, int v) { a[i] = v; }
  public final int getAndSet(int i, int v) { int o = get(i); a[i] = v; return o; }
  public final boolean compareAndSet(int i, int e, int v) { if (get(i) == e) { a[i] = v; return true; } return false; }
  public final boolean weakCompareAndSet(int i, int e, int v) { return compareAndSet(i, e, v); }
  public final boolean weakCompareAndSetPlain(int i, int e, int v) { return compareAndSet(i, e, v); }
  public final boolean weakCompareAndSetVolatile(int i, int e, int v) { return compareAndSet(i, e, v); }
  public String toString() { StringBuilder b = new StringBuilder("["); for (int i = 0; i < a.length; i++) { if (i > 0) b.append(", "); b.append(a[i]); } return b.append(']').toString(); }
  public final int getAndIncrement(int i) { return a[i]++; } public final int getAndDecrement(int i) { return a[i]--; }
  public final int incrementAndGet(int i) { return ++a[i]; } public final int decrementAndGet(int i) { return --a[i]; }
  public final int getAndAdd(int i, int d) { int o = a[i]; a[i] += d; return o; } public final int addAndGet(int i, int d) { return a[i] += d; }
  public final int getAndUpdate(int i, java.util.function.IntUnaryOperator f) { int o = a[i]; a[i] = f.applyAsInt(o); return o; }
  public final int updateAndGet(int i, java.util.function.IntUnaryOperator f) { return a[i] = f.applyAsInt(a[i]); }
  public final int accumulateAndGet(int i, int x, java.util.function.IntBinaryOperator f) { return a[i] = f.applyAsInt(a[i], x); }
  public final int getAndAccumulate(int i, int x, java.util.function.IntBinaryOperator f) { int o = a[i]; a[i] = f.applyAsInt(o, x); return o; }
}
