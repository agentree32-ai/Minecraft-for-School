package org.teavm.classlib.java.lang;
public class TExceptionInInitializerError extends LinkageError { private final Throwable ex;
  public TExceptionInInitializerError() { ex = null; } public TExceptionInInitializerError(Throwable t) { super(null, t); ex = t; }
  public TExceptionInInitializerError(String s) { super(s); ex = null; } public Throwable getException() { return ex; } }
