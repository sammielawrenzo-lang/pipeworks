#!/bin/sh
set -eu
: "${ANDROID_JAR:?Set ANDROID_JAR to an Android platform android.jar}"
: "${BUILD_TOOLS:?Set BUILD_TOOLS to Android SDK Build Tools}"
cd "$(dirname "$0")"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mkdir -p "$out/classes" "$out/dex"
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -Xlint:-options -classpath "$ANDROID_JAR" -d "$out/classes" src/studio/pipeworks/runtime/AppActivity.java
"$BUILD_TOOLS/d8" --min-api 24 --lib "$ANDROID_JAR" --output "$out/dex" "$out"/classes/studio/pipeworks/runtime/*.class
"$BUILD_TOOLS/aapt2" compile --dir res -o "$out/resources.zip"
"$BUILD_TOOLS/aapt2" link --manifest AndroidManifest.xml -I "$ANDROID_JAR" --min-sdk-version 24 --target-sdk-version 35 -o "$out/shell.apk" "$out/resources.zip"
python3 - "$out" <<'PY'
import sys,zipfile,pathlib,base64,json
p=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(p/'shell.apk') as z:
 files={x:base64.b64encode(z.read(x)).decode() for x in z.namelist()}
files['classes.dex']=base64.b64encode((p/'dex/classes.dex').read_bytes()).decode()
pathlib.Path('shell.json').write_text(json.dumps(files,indent=2)+'\n')
PY
