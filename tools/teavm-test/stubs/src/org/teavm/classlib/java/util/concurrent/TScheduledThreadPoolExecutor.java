package org.teavm.classlib.java.util.concurrent;
public class TScheduledThreadPoolExecutor extends TDirectExecutorService implements TScheduledExecutorService {
  public TScheduledThreadPoolExecutor(int n) {} public TScheduledThreadPoolExecutor(int n, TThreadFactory f) {}
  public void setRemoveOnCancelPolicy(boolean b) {} public void setExecuteExistingDelayedTasksAfterShutdownPolicy(boolean b) {}
  public void setContinueExistingPeriodicTasksAfterShutdownPolicy(boolean b) {}
}
