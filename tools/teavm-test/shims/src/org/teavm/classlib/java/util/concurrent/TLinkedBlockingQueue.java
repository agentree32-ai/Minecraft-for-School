package org.teavm.classlib.java.util.concurrent;
import java.util.*; import java.util.concurrent.TimeUnit;
public class TLinkedBlockingQueue<E> extends AbstractQueue<E> implements java.util.concurrent.BlockingQueue<E>, java.io.Serializable {
  private final ArrayDeque<E> d = new ArrayDeque<>(); private final int cap;
  public TLinkedBlockingQueue() { this(Integer.MAX_VALUE); } public TLinkedBlockingQueue(int c) { cap = c; }
  public TLinkedBlockingQueue(Collection<? extends E> c) { this(); d.addAll(c); }
  public synchronized boolean offer(E e) { if (e == null) throw new NullPointerException(); if (d.size() >= cap) return false; d.add(e); notifyAll(); return true; }
  public synchronized E poll() { return d.pollFirst(); } public synchronized E peek() { return d.peekFirst(); }
  public Iterator<E> iterator() { return d.iterator(); } public int size() { return d.size(); }
  public void put(E e) throws InterruptedException { offer(e); }
  public boolean offer(E e, long t, TimeUnit u) { return offer(e); }
  public synchronized E take() throws InterruptedException { while (d.isEmpty()) wait(); return d.pollFirst(); }
  public synchronized E poll(long t, TimeUnit u) throws InterruptedException { if (d.isEmpty()) wait(Math.max(1, u.toMillis(t))); return d.pollFirst(); }
  public int remainingCapacity() { return cap - d.size(); }
  public int drainTo(Collection<? super E> c) { int n = 0; E e; while ((e = poll()) != null) { c.add(e); n++; } return n; }
  public int drainTo(Collection<? super E> c, int max) { int n = 0; E e; while (n < max && (e = poll()) != null) { c.add(e); n++; } return n; }
}
