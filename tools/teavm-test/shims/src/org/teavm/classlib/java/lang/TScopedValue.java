package org.teavm.classlib.java.lang;
import java.util.*; import java.util.function.*;
/** Single-threaded ScopedValue: a dynamically scoped binding stack. */
public final class TScopedValue<T> {
  private final ArrayDeque<Object> stack = new ArrayDeque<>(); private static final Object NULL = new Object();
  private TScopedValue() {}
  public static <T> TScopedValue<T> newInstance() { return new TScopedValue<>(); }
  @SuppressWarnings("unchecked") public T get() { if (stack.isEmpty()) throw new NoSuchElementException("not bound"); Object v = stack.peek(); return v == NULL ? null : (T) v; }
  public boolean isBound() { return !stack.isEmpty(); }
  public T orElse(T other) { return isBound() ? get() : other; }
  public <X extends Throwable> T orElseThrow(Supplier<? extends X> s) throws X { if (!isBound()) throw s.get(); return get(); }
  public static <T> Carrier where(TScopedValue<T> k, T v) { return new Carrier(null, k, v); }
  public static final class Carrier { private final Carrier prev; private final TScopedValue<?> key; private final Object val;
    Carrier(Carrier p, TScopedValue<?> k, Object v) { prev = p; key = k; val = v; }
    public <T> Carrier where(TScopedValue<T> k, T v) { return new Carrier(this, k, v); }
    @SuppressWarnings("unchecked") public <T> T get(TScopedValue<T> k) { for (Carrier c = this; c != null; c = c.prev) if (c.key == k) return (T) c.val; throw new NoSuchElementException(); }
    private void push() { if (prev != null) prev.push(); key.stack.push(val == null ? NULL : val); }
    private void pop() { key.stack.pop(); if (prev != null) prev.pop(); }
    public void run(Runnable r) { push(); try { r.run(); } finally { pop(); } }
    public <R, X extends Throwable> R call(CallableOp<? extends R, X> op) throws X { push(); try { return op.call(); } finally { pop(); } }
  }
  public interface CallableOp<T, X extends Throwable> { T call() throws X; }
}
