package org.teavm.classlib.java.util.concurrent;
import java.util.concurrent.*;
public class TFutureTask<V> implements TRunnableFuture<V> {
  private Callable<V> c; private V v; private Throwable ex; private boolean done, cancelled;
  public TFutureTask(Callable<V> c) { this.c = c; } public TFutureTask(Runnable r, V res) { this.c = () -> { r.run(); return res; }; }
  public void run() { if (done) return; try { v = c.call(); } catch (Throwable t) { ex = t; } done = true; done(); }
  protected void done() {} protected void set(V x) { v = x; done = true; } protected void setException(Throwable t) { ex = t; done = true; }
  public boolean cancel(boolean b) { if (done) return false; cancelled = done = true; return true; }
  public boolean isCancelled() { return cancelled; } public boolean isDone() { return done; }
  public V get() throws InterruptedException, ExecutionException { if (!done) run(); if (cancelled) throw new CancellationException(); if (ex != null) throw new ExecutionException(ex); return v; }
  public V get(long t, TimeUnit u) throws InterruptedException, ExecutionException { return get(); }
}
