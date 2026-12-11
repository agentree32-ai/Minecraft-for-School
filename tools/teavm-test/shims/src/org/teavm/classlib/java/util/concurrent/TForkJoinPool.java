package org.teavm.classlib.java.util.concurrent;
public class TForkJoinPool extends TDirectExecutorService {
  public interface ForkJoinWorkerThreadFactory { TForkJoinWorkerThread newThread(TForkJoinPool p); }
  public static final ForkJoinWorkerThreadFactory defaultForkJoinWorkerThreadFactory = p -> new TForkJoinWorkerThread(p);
  private static final TForkJoinPool COMMON = new TForkJoinPool();
  public TForkJoinPool() {} public TForkJoinPool(int p) {}
  public TForkJoinPool(int p, ForkJoinWorkerThreadFactory f, Thread.UncaughtExceptionHandler h, boolean a) {}
  public static TForkJoinPool commonPool() { return COMMON; } public static int getCommonPoolParallelism() { return 1; }
  public int getParallelism() { return 1; } public int getPoolSize() { return 1; } public int getActiveThreadCount() { return 0; }
  public int getQueuedSubmissionCount() { return 0; } public long getQueuedTaskCount() { return 0; } public boolean isQuiescent() { return true; }
}
