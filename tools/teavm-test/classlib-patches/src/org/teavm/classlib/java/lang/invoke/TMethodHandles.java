package org.teavm.classlib.java.lang.invoke;
/** lookup() exists, but VarHandle/handle lookups fail with the checked exceptions libraries expect (private test). */
public class TMethodHandles {
    public static Lookup lookup() { return new Lookup(); }
    public static Lookup publicLookup() { return new Lookup(); }
    public static Lookup privateLookupIn(Class<?> c, Lookup l) { return l; }
    public static final class Lookup {
        public Class<?> lookupClass() { return Object.class; }
        public java.lang.invoke.VarHandle findVarHandle(Class<?> c, String n, Class<?> t) throws NoSuchFieldException { throw new NoSuchFieldException(n); }
        public java.lang.invoke.VarHandle findStaticVarHandle(Class<?> c, String n, Class<?> t) throws NoSuchFieldException { throw new NoSuchFieldException(n); }
        public Lookup in(Class<?> c) { return this; }
    }
}
