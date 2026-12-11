package org.teavm.classlib.java.util;
import java.util.*; import java.util.function.*;
public abstract class TSpliterators$AbstractSpliterator<T> implements Spliterator<T> {
  private long est; private final int ch;
  protected TSpliterators$AbstractSpliterator(long est, int additionalCharacteristics) { this.est = est; this.ch = additionalCharacteristics; }
  public Spliterator<T> trySplit() { return null; } public long estimateSize() { return est; } public int characteristics() { return ch; }
}
