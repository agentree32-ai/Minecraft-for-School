package org.teavm.classlib.java.util.concurrent;
import java.util.*;
public class TConcurrentHashMap$KeySetView<K, V> extends AbstractSet<K> implements Set<K>, java.io.Serializable {
  private final Map<K, Boolean> m = new HashMap<>(); private final V dflt;
  public TConcurrentHashMap$KeySetView() { dflt = null; }
  public boolean add(K k) { return m.put(k, Boolean.TRUE) == null; } public boolean remove(Object o) { return m.remove(o) != null; }
  public boolean contains(Object o) { return m.containsKey(o); } public Iterator<K> iterator() { return m.keySet().iterator(); }
  public int size() { return m.size(); } public void clear() { m.clear(); } public V getMappedValue() { return dflt; }
}
