package org.teavm.classlib.java.util.concurrent;
import java.util.*;
public class TConcurrentSkipListMap<K, V> extends TreeMap<K, V> implements java.util.concurrent.ConcurrentMap<K, V>, NavigableMap<K, V> {
  public TConcurrentSkipListMap() {} public TConcurrentSkipListMap(Comparator<? super K> c) { super(c); }
  public TConcurrentSkipListMap(Map<? extends K, ? extends V> m) { super(m); }
  public V putIfAbsent(K k, V v) { V o = get(k); if (o == null) put(k, v); return o; }
  public boolean remove(Object k, Object v) { if (Objects.equals(get(k), v) && containsKey(k)) { remove(k); return true; } return false; }
  public boolean replace(K k, V o, V n) { if (Objects.equals(get(k), o) && containsKey(k)) { put(k, n); return true; } return false; }
  public V replace(K k, V v) { return containsKey(k) ? put(k, v) : null; }
}
