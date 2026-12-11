package org.teavm.classlib.java.lang;
import java.util.*; import java.util.function.*; import java.util.stream.*;
/** No stack introspection in the browser: caller class is reported as Object. */
public final class TStackWalker {
  public enum Option { RETAIN_CLASS_REFERENCE, SHOW_REFLECT_FRAMES, SHOW_HIDDEN_FRAMES }
  public interface StackFrame { String getClassName(); String getMethodName(); Class<?> getDeclaringClass(); int getLineNumber(); default int getByteCodeIndex() { return -1; }
    default String getFileName() { return null; } default boolean isNativeMethod() { return false; } default StackTraceElement toStackTraceElement() { return new StackTraceElement(getClassName(), getMethodName(), null, -1); } }
  private static final TStackWalker I = new TStackWalker();
  public static TStackWalker getInstance() { return I; } public static TStackWalker getInstance(Option o) { return I; }
  public static TStackWalker getInstance(Set<Option> o) { return I; } public static TStackWalker getInstance(Set<Option> o, int d) { return I; }
  public Class<?> getCallerClass() { return Object.class; }
  public <T> T walk(Function<? super Stream<StackFrame>, ? extends T> f) { return f.apply(Stream.empty()); }
  public void forEach(Consumer<? super StackFrame> c) { }
}
