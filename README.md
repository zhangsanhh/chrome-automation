# 隔离 Chrome 控制（DSH 浏览器代理）

通过 Chrome DevTools Protocol（CDP）在本机控制一个**独立的 Chrome 实例**，与日常浏览器完全隔离。
由 DSH 助手（AI）直接调用，实现「发链接 → 读取页面 → 帮你写/点/填/删」的浏览器操作。

## 目录结构

| 文件 | 作用 |
|---|---|
| `start-chrome.sh` | 启动隔离 Chrome（独立 profile + 调试端口 9222） |
| `stop-chrome.sh` | 关闭隔离 Chrome（不影响日常浏览器） |
| `cdp.mjs` | CDP 控制客户端（零依赖，Node ≥ 22） |
| `profile/` | 隔离 Chrome 的独立数据目录（登录态只存在这里） |

## 使用流程

1. **启动**：`bash start-chrome.sh`
   —— 屏幕上出现一个全新的 Chrome 窗口（右上角可确认是隔离实例）。
2. **登录**：在该窗口登录你要用的账号（如微信网页版、知乎、B 站、网盘等）。
3. **交给 AI 操作**：把链接或需求发给 DSH 助手，它会用 `node cdp.mjs <命令>` 操作这个窗口。
4. **关闭**：`bash stop-chrome.sh`

## 命令速查

```bash
node cdp.mjs list                    # 列出所有标签页
node cdp.mjs open <url>              # 新开标签页打开链接
node cdp.mjs goto <url>              # 当前标签页跳转
node cdp.mjs eval '<javascript>'     # 执行 JS 并返回结果
node cdp.mjs text <选择器>            # 读取元素文本
node cdp.mjs click <选择器>           # 点击元素
node cdp.mjs type <选择器> <文本>     # 输入框填文本
node cdp.mjs shot [文件名]            # 整页截图
node cdp.mjs close                   # 关闭隔离浏览器
```

选择器示例：`#kw`（id）、`.btn`（class）、`input[name="q"]`。

## 安全边界（重要）

- 隔离实例**不共享**日常浏览器的 cookies/登录态，两侧互不可见。
- 读取 cookie（`cookies` 命令）、读取登录态、删除/发布内容等敏感动作：AI 只在你明确指令下执行。
- 隔离 profile 里的登录信息仅存于本机 `profile/` 目录，删除该目录即清除全部登录态。

## 已知注意

- 首次连接或页面加载中偶发慢连接，重试一次即可。
- Chrome 版本升级后如遇异常，重启隔离实例即可。
- 端口冲突时可用 `CDP_PORT=9223 bash start-chrome.sh` 换端口。
