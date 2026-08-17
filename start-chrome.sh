#!/bin/bash
# 启动隔离 Chrome 实例（独立 profile + 调试端口 9222）
# 不影响日常浏览器；屏幕上会出现一个全新的 Chrome 窗口，在里面登录你的账号即可。
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
PROFILE="$DIR/profile"
PORT="${CDP_PORT:-9222}"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# 端口已就绪 = 实例已在运行
if curl -s --max-time 1 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  echo "隔离 Chrome 已在运行（端口 ${PORT}）。用 ./cdp.mjs list 查看页面。"
  exit 0
fi

mkdir -p "$PROFILE"

nohup "$CHROME" \
  --user-data-dir="$PROFILE" \
  --remote-debugging-port="$PORT" \
  --no-first-run \
  --no-default-browser-check \
  --disable-features=Translate \
  "about:blank" \
  >/dev/null 2>&1 &

echo "等待调试端口 $PORT 就绪..."
for i in $(seq 1 30); do
  if curl -s --max-time 1 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
    echo "✅ 隔离 Chrome 已启动（端口 ${PORT}）"
    echo "   屏幕上的新窗口即为隔离环境，profile: $PROFILE"
    echo "   现在可以在该窗口登录任意账号，登录后我即可通过 ./cdp.mjs 操作它。"
    exit 0
  fi
  sleep 1
done

echo "❌ 等待超时，请检查 Chrome 是否正常启动。"
exit 1
