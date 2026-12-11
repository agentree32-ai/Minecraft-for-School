package org.teavm.classlib.java.util.concurrent;
public class TForkJoinWorkerThread extends Thread { private final TForkJoinPool pool;
  protected TForkJoinWorkerThread(TForkJoinPool p) { pool = p; } public TForkJoinPool getPool() { return pool; } public int getPoolIndex() { return 0; } }
