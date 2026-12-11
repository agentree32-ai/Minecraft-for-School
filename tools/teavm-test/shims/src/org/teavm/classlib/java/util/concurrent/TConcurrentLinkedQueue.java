package org.teavm.classlib.java.util.concurrent;
import java.util.*;
public class TConcurrentLinkedQueue<E> extends AbstractQueue<E> implements Queue<E>, java.io.Serializable {
  private final ArrayDeque<E> d = new ArrayDeque<>();
  public TConcurrentLinkedQueue() {} public TConcurrentLinkedQueue(Collection<? extends E> c) { d.addAll(c); }
  public boolean offer(E e) { if (e == null) throw new NullPointerException(); return d.offerLast(e); }
  public E poll() { return d.pollFirst(); } public E peek() { return d.peekFirst(); }
  public Iterator<E> iterator() { return d.iterator(); } public int size() { return d.size(); }
  public boolean isEmpty() { return d.isEmpty(); } public boolean remove(Object o) { return d.remove(o); } public boolean contains(Object o) { return d.contains(o); }
}
