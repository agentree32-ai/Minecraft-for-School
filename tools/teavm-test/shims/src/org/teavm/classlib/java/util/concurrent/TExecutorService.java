package org.teavm.classlib.java.util.concurrent;
import java.util.*; import java.util.concurrent.*;
public interface TExecutorService extends Executor, AutoCloseable { void shutdown(); List<Runnable> shutdownNow(); boolean isShutdown(); boolean isTerminated();
  boolean awaitTermination(long t, TimeUnit u) throws InterruptedException; <T> TFuture<T> submit(Callable<T> c); <T> TFuture<T> submit(Runnable r, T res); TFuture<?> submit(Runnable r);
  default void close() { shutdown(); } }
