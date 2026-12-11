package org.teavm.classlib.java.util.concurrent;
import java.util.concurrent.*;
public class TExecutors { private TExecutors() {}
  public static TExecutorService newFixedThreadPool(int n) { return new TDirectExecutorService(); }
  public static TExecutorService newFixedThreadPool(int n, TThreadFactory f) { return new TDirectExecutorService(); }
  public static TExecutorService newCachedThreadPool() { return new TDirectExecutorService(); }
  public static TExecutorService newCachedThreadPool(TThreadFactory f) { return new TDirectExecutorService(); }
  public static TExecutorService newSingleThreadExecutor() { return new TDirectExecutorService(); }
  public static TExecutorService newSingleThreadExecutor(TThreadFactory f) { return new TDirectExecutorService(); }
  public static TExecutorService newWorkStealingPool() { return new TDirectExecutorService(); }
  public static TExecutorService newWorkStealingPool(int n) { return new TDirectExecutorService(); }
  public static TExecutorService newVirtualThreadPerTaskExecutor() { return new TDirectExecutorService(); }
  public static TExecutorService newThreadPerTaskExecutor(TThreadFactory f) { return new TDirectExecutorService(); }
  public static TThreadFactory defaultThreadFactory() { return r -> new Thread(r); }
  public static <T> Callable<T> callable(Runnable r, T v) { return () -> { r.run(); return v; }; }
  public static Callable<Object> callable(Runnable r) { return callable(r, null); }
}
