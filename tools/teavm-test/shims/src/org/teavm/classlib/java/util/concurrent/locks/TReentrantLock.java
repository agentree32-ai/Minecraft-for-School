package org.teavm.classlib.java.util.concurrent.locks;
import java.util.concurrent.TimeUnit;
/** Monitor-based reentrant lock (works with TeaVM green threads). Private test shim. */
public class TReentrantLock implements TLock, java.io.Serializable {
  private final Object mon = new Object(); private Thread owner; private int holds;
  public TReentrantLock() {} public TReentrantLock(boolean fair) {}
  public void lock() { synchronized (mon) { Thread t = Thread.currentThread();
      while (owner != null && owner != t) { try { mon.wait(); } catch (InterruptedException e) { } }
      owner = t; holds++; } }
  public void lockInterruptibly() throws InterruptedException { lock(); }
  public boolean tryLock() { synchronized (mon) { Thread t = Thread.currentThread();
      if (owner == null || owner == t) { owner = t; holds++; return true; } return false; } }
  public boolean tryLock(long time, TimeUnit u) throws InterruptedException { lock(); return true; }
  public void unlock() { synchronized (mon) { if (owner != Thread.currentThread()) throw new IllegalMonitorStateException();
      if (--holds == 0) { owner = null; mon.notifyAll(); } } }
  public TCondition newCondition() { return new Cond(); }
  public boolean isHeldByCurrentThread() { return owner == Thread.currentThread(); }
  public boolean isLocked() { return owner != null; } public int getHoldCount() { return isHeldByCurrentThread() ? holds : 0; }
  public boolean isFair() { return false; } public boolean hasQueuedThreads() { return false; } public int getQueueLength() { return 0; }
  class Cond implements TCondition {
    private final Object cmon = new Object();
    public void await() throws InterruptedException { int h = holds; synchronized (mon) { holds = 0; owner = null; mon.notifyAll(); }
      synchronized (cmon) { cmon.wait(); } lock(); holds = h; }
    public void awaitUninterruptibly() { try { await(); } catch (InterruptedException e) { } }
    public long awaitNanos(long n) throws InterruptedException { int h = holds; synchronized (mon) { holds = 0; owner = null; mon.notifyAll(); }
      synchronized (cmon) { cmon.wait(Math.max(1, n / 1000000)); } lock(); holds = h; return 0; }
    public boolean await(long t, TimeUnit u) throws InterruptedException { awaitNanos(u.toNanos(t)); return true; }
    public void signal() { synchronized (cmon) { cmon.notify(); } } public void signalAll() { synchronized (cmon) { cmon.notifyAll(); } }
  }
}
