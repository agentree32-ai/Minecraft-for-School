package org.teavm.classlib.java.util.concurrent;
import java.util.concurrent.*;
public interface TFuture<V> { boolean cancel(boolean b); boolean isCancelled(); boolean isDone();
  V get() throws InterruptedException, ExecutionException; V get(long t, TimeUnit u) throws InterruptedException, ExecutionException, TTimeoutException;
  default V resultNow() { try { return get(); } catch (Exception e) { throw new IllegalStateException(e); } } }
