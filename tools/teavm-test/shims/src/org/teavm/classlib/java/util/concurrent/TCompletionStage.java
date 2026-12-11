package org.teavm.classlib.java.util.concurrent;
import java.util.function.*; import java.util.concurrent.Executor;
public interface TCompletionStage<T> {
  <U> TCompletionStage<U> thenApply(Function<? super T, ? extends U> f);
  <U> TCompletionStage<U> thenApplyAsync(Function<? super T, ? extends U> f);
  <U> TCompletionStage<U> thenApplyAsync(Function<? super T, ? extends U> f, Executor e);
  TCompletionStage<Void> thenAccept(Consumer<? super T> c);
  TCompletionStage<Void> thenAcceptAsync(Consumer<? super T> c);
  TCompletionStage<Void> thenAcceptAsync(Consumer<? super T> c, Executor e);
  TCompletionStage<Void> thenRun(Runnable r);
  TCompletionStage<Void> thenRunAsync(Runnable r);
  TCompletionStage<Void> thenRunAsync(Runnable r, Executor e);
  <U, V> TCompletionStage<V> thenCombine(TCompletionStage<? extends U> o, BiFunction<? super T, ? super U, ? extends V> f);
  <U, V> TCompletionStage<V> thenCombineAsync(TCompletionStage<? extends U> o, BiFunction<? super T, ? super U, ? extends V> f, Executor e);
  <U> TCompletionStage<U> thenCompose(Function<? super T, ? extends TCompletionStage<U>> f);
  <U> TCompletionStage<U> thenComposeAsync(Function<? super T, ? extends TCompletionStage<U>> f);
  <U> TCompletionStage<U> thenComposeAsync(Function<? super T, ? extends TCompletionStage<U>> f, Executor e);
  <U> TCompletionStage<U> handle(BiFunction<? super T, Throwable, ? extends U> f);
  <U> TCompletionStage<U> handleAsync(BiFunction<? super T, Throwable, ? extends U> f, Executor e);
  TCompletionStage<T> whenComplete(BiConsumer<? super T, ? super Throwable> a);
  TCompletionStage<T> whenCompleteAsync(BiConsumer<? super T, ? super Throwable> a);
  TCompletionStage<T> whenCompleteAsync(BiConsumer<? super T, ? super Throwable> a, Executor e);
  TCompletionStage<T> exceptionally(Function<Throwable, ? extends T> f);
  TCompletableFuture<T> toCompletableFuture();
}
