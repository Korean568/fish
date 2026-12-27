#!/bin/bash
# 가상 휴대폰에서 서명된 APK 시험 (서버에 시험 인원이 안 들어가게 인터넷을 끄고 플레이)
set -uo pipefail
mkdir -p shots
shot() { adb exec-out screencap -p > "shots/$1.png"; }
find_tap() { # 글자가 있는 단추를 찾아 누른다
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml > u.xml
  python3 - "$1" <<'P'
import re,sys
t=open('u.xml',encoding='utf8').read()
m=[x for x in re.finditer(r'<node [^>]*>',t) if f'text="{sys.argv[1]}"' in x[0]]
print(' '.join(str((int(a)+int(b))//2) for a,b in (lambda q:((q[0],q[2]),(q[1],q[3])))(re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',m[-1][0]).groups())) if m else '')
P
}
adb wait-for-device; for i in $(seq 60); do [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && break; sleep 2; done
adb shell settings put secure immersive_mode_confirmations confirmed
for i in $(seq 40); do adb shell ping -c1 -W2 korean568.github.io >/dev/null 2>&1 && { echo 인터넷 연결됨; break; }; sleep 2; done; sleep 5
adb install app.apk || exit 1
A=io.github.korean568.fish
adb shell am start -W -n $A/.GameActivity
for i in $(seq 20); do sleep 3; P=$(find_tap 플레이); [ -n "$P" ] && break; done; shot 1-title; echo "플레이 단추: $P"
sleep 5; adb shell svc wifi disable; adb shell svc data disable; sleep 3
[ -n "$P" ] && adb shell input tap $P; sleep 18; shot 2-play
adb shell input keyevent BACK; sleep 2; shot 3-back; adb shell input keyevent BACK; sleep 1
adb shell am force-stop $A; adb shell am start -W -n $A/.GameActivity; sleep 25; shot 4-offline
adb shell dumpsys package com.google.android.webview | grep -m1 versionName
adb logcat -d | grep -E "FATAL EXCEPTION|E AndroidRuntime|chromium.*(ERROR|CONSOLE)" | cut -c1-250 | head -20
adb shell pidof $A && echo "앱 살아 있음"
