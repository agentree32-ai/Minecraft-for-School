/*
 *  Copyright 2017 Alexey Andreev.
 *
 *  Licensed under the Apache License, Version 2.0 (the "License");
 *  you may not use this file except in compliance with the License.
 *  You may obtain a copy of the License at
 *
 *       http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing, software
 *  distributed under the License is distributed on an "AS IS" BASIS,
 *  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *  See the License for the specific language governing permissions and
 *  limitations under the License.
 */
package org.teavm.classlib.java.util.stream;

import java.util.Spliterator;
import java.util.function.Supplier;
import org.teavm.classlib.java.util.TSpliterator;
import org.teavm.classlib.java.util.stream.impl.TStreamOverSpliterator;
import org.teavm.classlib.java.util.stream.impl.TStreamOverSpliteratorSupplier;

public final class TStreamSupport {
    private TStreamSupport() {
    }

    public static <T> TStream<T> stream(TSpliterator<T> spliterator, boolean parallel) {
        return new TStreamOverSpliterator<>(spliterator);
    }

    public static <T> TStream<T> stream(Supplier<Spliterator<T>> spliterator, int characteristics, boolean parallel) {
        return new TStreamOverSpliteratorSupplier<>(spliterator, characteristics);
    }

    public static java.util.stream.IntStream intStream(java.util.Spliterator.OfInt s, boolean parallel) {
        java.util.stream.IntStream.Builder b = java.util.stream.IntStream.builder(); s.forEachRemaining((java.util.function.IntConsumer) b::add); return b.build(); }
    public static java.util.stream.LongStream longStream(java.util.Spliterator.OfLong s, boolean parallel) {
        java.util.stream.LongStream.Builder b = java.util.stream.LongStream.builder(); s.forEachRemaining((java.util.function.LongConsumer) b::add); return b.build(); }
}
