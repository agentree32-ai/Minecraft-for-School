package org.teavm.classlib.java.util.concurrent.locks;
import java.util.concurrent.TimeUnit;
/** Simplified: read and write share one reentrant lock. Private test shim. */
public class TReentrantReadWriteLock implements TReadWriteLock, java.io.Serializable {
  final TReentrantLock l = new TReentrantLock(); private final ReadLock r = new ReadLock(this); private final WriteLock w = new WriteLock(this);
  public TReentrantReadWriteLock() {} public TReentrantReadWriteLock(boolean fair) {}
  public ReadLock readLock() { return r; } public WriteLock writeLock() { return w; }
  public boolean isWriteLocked() { return l.isLocked(); } public boolean isWriteLockedByCurrentThread() { return l.isHeldByCurrentThread(); }
  public int getReadLockCount() { return 0; } public int getReadHoldCount() { return l.getHoldCount(); } public int getWriteHoldCount() { return l.getHoldCount(); }
  public static class ReadLock implements TLock, java.io.Serializable { final TReentrantLock l;
    protected ReadLock(TReentrantReadWriteLock o) { l = o.l; }
    public void lock() { l.lock(); } public void lockInterruptibly() throws InterruptedException { l.lock(); } public boolean tryLock() { return l.tryLock(); }
    public boolean tryLock(long t, TimeUnit u) throws InterruptedException { return l.tryLock(t, u); } public void unlock() { l.unlock(); }
    public TCondition newCondition() { throw new UnsupportedOperationException(); } }
  public static class WriteLock implements TLock, java.io.Serializable { final TReentrantLock l;
    protected WriteLock(TReentrantReadWriteLock o) { l = o.l; }
    public void lock() { l.lock(); } public void lockInterruptibly() throws InterruptedException { l.lock(); } public boolean tryLock() { return l.tryLock(); }
    public boolean tryLock(long t, TimeUnit u) throws InterruptedException { return l.tryLock(t, u); } public void unlock() { l.unlock(); }
    public TCondition newCondition() { return l.newCondition(); } public boolean isHeldByCurrentThread() { return l.isHeldByCurrentThread(); }
    public int getHoldCount() { return l.getHoldCount(); } }
}
