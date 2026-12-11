package org.teavm.classlib.java.util.concurrent.locks;
import java.util.concurrent.TimeUnit;
public interface TCondition { void await() throws InterruptedException; void awaitUninterruptibly();
  long awaitNanos(long n) throws InterruptedException; boolean await(long t, TimeUnit u) throws InterruptedException;
  void signal(); void signalAll(); }
