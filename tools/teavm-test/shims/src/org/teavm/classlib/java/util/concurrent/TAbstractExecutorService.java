package org.teavm.classlib.java.util.concurrent;
import java.util.*; import java.util.concurrent.*;
public abstract class TAbstractExecutorService implements TExecutorService {
  protected <T> TRunnableFuture<T> newTaskFor(Runnable r, T v) { return new TFutureTask<>(r, v); }
  protected <T> TRunnableFuture<T> newTaskFor(Callable<T> c) { return new TFutureTask<>(c); }
  public TFuture<?> submit(Runnable r) { TRunnableFuture<Object> f = newTaskFor(r, null); execute(f); return f; }
  public <T> TFuture<T> submit(Runnable r, T v) { TRunnableFuture<T> f = newTaskFor(r, v); execute(f); return f; }
  public <T> TFuture<T> submit(Callable<T> c) { TRunnableFuture<T> f = newTaskFor(c); execute(f); return f; }
}
