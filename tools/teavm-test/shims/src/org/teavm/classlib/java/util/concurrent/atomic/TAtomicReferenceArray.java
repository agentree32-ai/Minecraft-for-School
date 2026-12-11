package org.teavm.classlib.java.util.concurrent.atomic;
public class TAtomicReferenceArray<E> implements java.io.Serializable {
  private final Object[] a;
  public TAtomicReferenceArray(int n) { a = new Object[n]; }
  public TAtomicReferenceArray(E[] src) { a = new Object[src.length]; for (int i = 0; i < src.length; i++) a[i] = src[i]; }
  public final int length() { return a.length; }
  @SuppressWarnings("unchecked") public final E get(int i) { return (E) a[i]; }
  public final E getPlain(int i) { return get(i); } public final E getAcquire(int i) { return get(i); } public final E getOpaque(int i) { return get(i); }
  public final void set(int i, E v) { a[i] = v; } public final void lazySet(int i, E v) { a[i] = v; }
  public final void setPlain(int i, E v) { a[i] = v; } public final void setRelease(int i, E v) { a[i] = v; } public final void setOpaque(int i, E v) { a[i] = v; }
  public final E getAndSet(int i, E v) { E o = get(i); a[i] = v; return o; }
  public final boolean compareAndSet(int i, E e, E v) { if (get(i) == e) { a[i] = v; return true; } return false; }
  public final boolean weakCompareAndSet(int i, E e, E v) { return compareAndSet(i, e, v); }
  public final boolean weakCompareAndSetPlain(int i, E e, E v) { return compareAndSet(i, e, v); }
  public final boolean weakCompareAndSetVolatile(int i, E e, E v) { return compareAndSet(i, e, v); }
  public String toString() { StringBuilder b = new StringBuilder("["); for (int i = 0; i < a.length; i++) { if (i > 0) b.append(", "); b.append(a[i]); } return b.append(']').toString(); }
  public final E getAndUpdate(int i, java.util.function.UnaryOperator<E> f) { E o = get(i); a[i] = f.apply(o); return o; }
  public final E updateAndGet(int i, java.util.function.UnaryOperator<E> f) { E n = f.apply(get(i)); a[i] = n; return n; }
  public final E accumulateAndGet(int i, E x, java.util.function.BinaryOperator<E> f) { E n = f.apply(get(i), x); a[i] = n; return n; }
  public final E getAndAccumulate(int i, E x, java.util.function.BinaryOperator<E> f) { E o = get(i); a[i] = f.apply(o, x); return o; }
}
