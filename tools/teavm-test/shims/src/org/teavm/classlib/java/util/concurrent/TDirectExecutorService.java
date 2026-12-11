package org.teavm.classlib.java.util.concurrent;
import java.util.*; import java.util.concurrent.*;
/** Runs every task immediately on the calling thread (single-thread browser model). */
public class TDirectExecutorService extends TAbstractExecutorService {
  private boolean shut; public void execute(Runnable r) { r.run(); }
  public void shutdown() { shut = true; } public List<Runnable> shutdownNow() { shut = true; return new ArrayList<>(); }
  public boolean isShutdown() { return shut; } public boolean isTerminated() { return shut; }
  public boolean awaitTermination(long t, TimeUnit u) { return true; }
}
