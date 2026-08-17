#!/bin/bash
# 关闭隔离 Chrome 实例（只关本工具启动的那个，不影响日常浏览器）
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
PROFILE="$DIR/profile"

if pkill -f "user-data-dir=$PROFILE" 2>/dev/null; then
  echo "已关闭隔离 Chrome。"
else
  echo "未发现运行中的隔离 Chrome。"
fi
