package org.teavm.classlib.java.util.concurrent;
import java.util.*; import java.util.function.*; import java.util.concurrent.*;
/** Callback-based CompletableFuture for a single-threaded runtime. Async variants run via the executor (inline by default). */
public class TCompletableFuture<T> implements TFuture<T>, TCompletionStage<T> {
  private static final Executor INLINE = Runnable::run;
  private boolean done; private T value; private Throwable ex; private List<Runnable> waiters;
  public TCompletableFuture() {}
  private void fire() { List<Runnable> w = waiters; waiters = null; if (w != null) for (Runnable r : w) r.run(); synchronized (this) { notifyAll(); } }
  private void onDone(Runnable r) { if (done) r.run(); else { if (waiters == null) waiters = new ArrayList<>(); waiters.add(r); } }
  private static Throwable wrap(Throwable t) { return (t instanceof CompletionException) ? t : new CompletionException(t); }
  private static Throwable unwrap(Throwable t) { return (t instanceof CompletionException && t.getCause() != null) ? t.getCause() : t; }
  public boolean complete(T v) { if (done) return false; value = v; done = true; fire(); return true; }
  public boolean completeExceptionally(Throwable t) { if (done) return false; ex = t; done = true; fire(); return true; }
  public static <U> TCompletableFuture<U> completedFuture(U v) { TCompletableFuture<U> f = new TCompletableFuture<>(); f.complete(v); return f; }
  public static <U> TCompletionStage<U> completedStage(U v) { return completedFuture(v); }
  public static <U> TCompletableFuture<U> failedFuture(Throwable t) { TCompletableFuture<U> f = new TCompletableFuture<>(); f.completeExceptionally(t); return f; }
  public static <U> TCompletableFuture<U> supplyAsync(Supplier<U> s) { return supplyAsync(s, INLINE); }
  public static <U> TCompletableFuture<U> supplyAsync(Supplier<U> s, Executor e) { TCompletableFuture<U> f = new TCompletableFuture<>();
    e.execute(() -> { try { f.complete(s.get()); } catch (Throwable t) { f.completeExceptionally(wrap(t)); } }); return f; }
  public static TCompletableFuture<Void> runAsync(Runnable r) { return runAsync(r, INLINE); }
  public static TCompletableFuture<Void> runAsync(Runnable r, Executor e) { return supplyAsync(() -> { r.run(); return null; }, e); }
  public static TCompletableFuture<Void> allOf(TCompletableFuture<?>... fs) { TCompletableFuture<Void> r = new TCompletableFuture<>();
    if (fs.length == 0) { r.complete(null); return r; } int[] left = { fs.length };
    for (TCompletableFuture<?> f : fs) f.onDone(() -> { if (f.ex != null) r.completeExceptionally(wrap(unwrap(f.ex))); else if (--left[0] == 0) r.complete(null); }); return r; }
  public static TCompletableFuture<Object> anyOf(TCompletableFuture<?>... fs) { TCompletableFuture<Object> r = new TCompletableFuture<>();
    for (TCompletableFuture<?> f : fs) f.onDone(() -> { if (f.ex != null) r.completeExceptionally(wrap(unwrap(f.ex))); else r.complete(f.value); }); return r; }
  private <U> TCompletableFuture<U> chain(Executor e, BiConsumer<TCompletableFuture<U>, Object> body) {
    TCompletableFuture<U> d = new TCompletableFuture<>(); onDone(() -> e.execute(() -> { try { body.accept(d, null); } catch (Throwable t) { d.completeExceptionally(wrap(t)); } })); return d; }
  public <U> TCompletableFuture<U> thenApply(Function<? super T, ? extends U> f) { return thenApplyAsync(f, INLINE); }
  public <U> TCompletableFuture<U> thenApplyAsync(Function<? super T, ? extends U> f) { return thenApplyAsync(f, INLINE); }
  public <U> TCompletableFuture<U> thenApplyAsync(Function<? super T, ? extends U> f, Executor e) {
    return this.<U>chain(e, (d, x) -> { if (ex != null) d.completeExceptionally(wrap(ex)); else d.complete(f.apply(value)); }); }
  public TCompletableFuture<Void> thenAccept(Consumer<? super T> c) { return thenAcceptAsync(c, INLINE); }
  public TCompletableFuture<Void> thenAcceptAsync(Consumer<? super T> c) { return thenAcceptAsync(c, INLINE); }
  public TCompletableFuture<Void> thenAcceptAsync(Consumer<? super T> c, Executor e) { return thenApplyAsync(v -> { c.accept(v); return null; }, e); }
  public TCompletableFuture<Void> thenRun(Runnable r) { return thenRunAsync(r, INLINE); }
  public TCompletableFuture<Void> thenRunAsync(Runnable r) { return thenRunAsync(r, INLINE); }
  public TCompletableFuture<Void> thenRunAsync(Runnable r, Executor e) { return thenApplyAsync(v -> { r.run(); return null; }, e); }
  public <U, V> TCompletableFuture<V> thenCombine(TCompletionStage<? extends U> o, BiFunction<? super T, ? super U, ? extends V> f) { return thenCombineAsync(o, f, INLINE); }
  public <U, V> TCompletableFuture<V> thenCombineAsync(TCompletionStage<? extends U> o, BiFunction<? super T, ? super U, ? extends V> f) { return thenCombineAsync(o, f, INLINE); }
  public <U, V> TCompletableFuture<V> thenCombineAsync(TCompletionStage<? extends U> o, BiFunction<? super T, ? super U, ? extends V> f, Executor e) {
    TCompletableFuture<? extends U> of = o.toCompletableFuture(); return thenCompose(a -> of.thenApplyAsync(b -> (V) f.apply(a, b), e)); }
  public TCompletableFuture<Void> thenAcceptBoth(TCompletionStage<? extends Object> o, BiConsumer<? super T, Object> c) {
    return thenCombine(o, (a, b) -> { c.accept(a, b); return null; }); }
  public TCompletableFuture<Void> runAfterBoth(TCompletionStage<?> o, Runnable r) { return thenCombine(o, (a, b) -> { r.run(); return null; }); }
  public <U> TCompletableFuture<U> thenCompose(Function<? super T, ? extends TCompletionStage<U>> f) { return thenComposeAsync(f, INLINE); }
  public <U> TCompletableFuture<U> thenComposeAsync(Function<? super T, ? extends TCompletionStage<U>> f) { return thenComposeAsync(f, INLINE); }
  public <U> TCompletableFuture<U> thenComposeAsync(Function<? super T, ? extends TCompletionStage<U>> f, Executor e) {
    return this.<U>chain(e, (d, x) -> { if (ex != null) { d.completeExceptionally(wrap(ex)); return; }
      TCompletableFuture<U> n = f.apply(value).toCompletableFuture(); n.onDone(() -> { if (n.ex != null) d.completeExceptionally(n.ex); else d.complete(n.value); }); }); }
  public <U> TCompletableFuture<U> handle(BiFunction<? super T, Throwable, ? extends U> f) { return handleAsync(f, INLINE); }
  public <U> TCompletableFuture<U> handleAsync(BiFunction<? super T, Throwable, ? extends U> f) { return handleAsync(f, INLINE); }
  public <U> TCompletableFuture<U> handleAsync(BiFunction<? super T, Throwable, ? extends U> f, Executor e) {
    return this.<U>chain(e, (d, x) -> d.complete(f.apply(ex == null ? value : null, ex))); }
  public TCompletableFuture<T> whenComplete(BiConsumer<? super T, ? super Throwable> a) { return whenCompleteAsync(a, INLINE); }
  public TCompletableFuture<T> whenCompleteAsync(BiConsumer<? super T, ? super Throwable> a) { return whenCompleteAsync(a, INLINE); }
  public TCompletableFuture<T> whenCompleteAsync(BiConsumer<? super T, ? super Throwable> a, Executor e) {
    return this.<T>chain(e, (d, x) -> { a.accept(ex == null ? value : null, ex); if (ex != null) d.completeExceptionally(ex); else d.complete(value); }); }
  public TCompletableFuture<T> exceptionally(Function<Throwable, ? extends T> f) {
    return this.<T>chain(INLINE, (d, x) -> { if (ex != null) d.complete(f.apply(ex)); else d.complete(value); }); }
  public TCompletableFuture<T> exceptionallyCompose(Function<Throwable, ? extends TCompletionStage<T>> f) {
    return handle((v, t) -> t == null ? completedFuture(v) : f.apply(t).toCompletableFuture()).thenCompose(s -> s); }
  public TCompletableFuture<T> toCompletableFuture() { return this; }
  public TCompletableFuture<T> copy() { return thenApply(v -> v); }
  public TCompletableFuture<T> orTimeout(long t, TimeUnit u) { return this; }
  public TCompletableFuture<T> completeOnTimeout(T v, long t, TimeUnit u) { return this; }
  public boolean cancel(boolean b) { return completeExceptionally(new CancellationException()); }
  public boolean isCancelled() { return ex instanceof CancellationException; } public boolean isDone() { return done; }
  public boolean isCompletedExceptionally() { return done && ex != null; }
  private void await() { while (!done) { synchronized (this) { if (!done) { try { wait(); } catch (InterruptedException e) { } } } } }
  public T join() { await(); if (ex != null) { if (ex instanceof CancellationException) throw (CancellationException) ex; throw (RuntimeException) wrap(ex); } return value; }
  public T get() throws InterruptedException, ExecutionException { await(); if (ex != null) throw new ExecutionException(unwrap(ex)); return value; }
  public T get(long t, TimeUnit u) throws InterruptedException, ExecutionException { return get(); }
  public T getNow(T alt) { if (!done) return alt; return join(); }
  public T resultNow() { if (!done || ex != null) throw new IllegalStateException(); return value; }
  public void obtrudeValue(T v) { value = v; ex = null; done = true; } public int getNumberOfDependents() { return waiters == null ? 0 : waiters.size(); }
  public String toString() { return "CompletableFuture[" + (done ? (ex != null ? "failed" : "done") : "pending") + "]"; }
}
