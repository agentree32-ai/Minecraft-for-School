#!/bin/bash
# usage: build.sh <name> <target js|wasm-gc> [extra teavm args]
T="${TEAVM_TEST_DIR:?set TEAVM_TEST_DIR to the working directory}"; cd "$T"; N=$1; TG=$2; shift 2; mkdir -p out/$N; s=$(date +%s)
timeout 1500 /usr/lib/jvm/java-25-openjdk-amd64/bin/java -Xmx11g -cp "patch/classes:patch2/classes:shims/classes:stubs/classes:res/classes:tool/lib/*:probe/classes:$(cat mccp.txt)" \
  org.teavm.cli.TeaVMRunner -t $TG -d out/$N "$@" TProbe > out/$N.log 2>&1
echo "exit=$? secs=$(( $(date +%s)-s ))" >> out/$N.log
