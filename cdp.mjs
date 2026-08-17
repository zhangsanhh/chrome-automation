#!/usr/bin/env node
// DSH 隔离 Chrome 控制客户端（零依赖，Node >= 22，内置 WebSocket）
// 用法: node cdp.mjs <命令> [参数...]   （也可 ./cdp.mjs）
import { writeFileSync } from 'node:fs';

const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;

// ---------- CDP 连接 ----------
class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
  }
  async open() {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', () => rej(new Error('WebSocket 连接失败，隔离 Chrome 是否已启动？')), { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP 调用超时: ${method}`));
        }
      }, 20000);
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

// ---------- 工具 ----------
async function getPageTargets() {
  const res = await fetch(`${BASE}/json/list`);
  return (await res.json()).filter(t => t.type === 'page');
}

async function newTab(url) {
  const res = await fetch(`${BASE}/json/new?${encodeURIComponent(url || 'about:blank')}`, { method: 'PUT' });
  if (!res.ok) throw new Error(`新建标签页失败: HTTP ${res.status}`);
  return res.json();
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function withPage(fn) {
  const pages = await getPageTargets();
  if (!pages.length) throw new Error('没有可用的标签页（隔离 Chrome 是否已启动？）');
  const page = pages[0];
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.open();
  try { return await fn(cdp, page); } finally { cdp.close(); }
}

async function evalJs(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  });
  if (r.exceptionDetails) {
    throw new Error('JS 执行出错: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  }
  return r.result.value;
}

async function waitLoaded(cdp, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await evalJs(cdp, 'document.readyState');
    if (s === 'complete') return;
    await sleep(400);
  }
}

function out(v) { console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2)); }

// ---------- 命令分发 ----------
const cmd = process.argv[2];
const args = process.argv.slice(3);

async function main() {
  switch (cmd) {
    case 'list': {
      const pages = await getPageTargets();
      if (!pages.length) { console.log('（没有打开的标签页）'); break; }
      pages.forEach((p, i) => console.log(`[${i}] ${p.title || '(无标题)'}  ${p.url}`));
      break;
    }

    case 'open': {
      const url = args[0];
      if (!url) throw new Error('用法: cdp.mjs open <url>');
      const t = await newTab(url);
      console.log(`已新开标签页: ${t.url}`);
      break;
    }

    case 'goto': {
      const url = args[0];
      if (!url) throw new Error('用法: cdp.mjs goto <url>');
      await withPage(async (cdp) => {
        await cdp.send('Page.navigate', { url });
        await waitLoaded(cdp);
        out(await evalJs(cdp, `location.href + ' | title: ' + document.title`));
      });
      break;
    }

    case 'eval': {
      const js = args.join(' ');
      if (!js) throw new Error('用法: cdp.mjs eval <javascript>');
      await withPage(async (cdp) => { out(await evalJs(cdp, js)); });
      break;
    }

    case 'text': {
      const sel = args[0];
      if (!sel) throw new Error('用法: cdp.mjs text <选择器>');
      await withPage(async (cdp) => {
        out(await evalJs(cdp, `(() => {
          const el = document.querySelector(${JSON.stringify(sel)});
          return el ? el.innerText : '(未找到元素: ' + ${JSON.stringify(sel)} + ')';
        })()`));
      });
      break;
    }

    case 'click': {
      const sel = args[0];
      if (!sel) throw new Error('用法: cdp.mjs click <选择器>');
      await withPage(async (cdp) => {
        out(await evalJs(cdp, `(() => {
          const el = document.querySelector(${JSON.stringify(sel)});
          if (!el) return '未找到元素: ' + ${JSON.stringify(sel)};
          el.scrollIntoView({ block: 'center' });
          el.click();
          return '已点击: ' + ${JSON.stringify(sel)};
        })()`));
        await sleep(1500);
      });
      break;
    }

    case 'type': {
      const [sel, ...rest] = args;
      const text = rest.join(' ');
      if (!sel || !text) throw new Error('用法: cdp.mjs type <选择器> <文本>');
      await withPage(async (cdp) => {
        out(await evalJs(cdp, `(() => {
          const el = document.querySelector(${JSON.stringify(sel)});
          if (!el) return '未找到元素: ' + ${JSON.stringify(sel)};
          el.focus();
          const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) setter.call(el, ${JSON.stringify(text)});
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return '已填入: ' + ${JSON.stringify(text)};
        })()`));
      });
      break;
    }

    case 'shot': {
      const file = args[0] || 'shot.png';
      await withPage(async (cdp) => {
        await cdp.send('Page.enable');
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(file, Buffer.from(data, 'base64'));
        console.log(`截图已保存: ${file}`);
      });
      break;
    }

    case 'cookies': {
      const url = args[0];
      if (!url) throw new Error('用法: cdp.mjs cookies <url>（敏感操作）');
      await withPage(async (cdp) => {
        const { cookies } = await cdp.send('Network.getCookies', { urls: [url] });
        out(cookies.map(c => ({ name: c.name, domain: c.domain, value: c.value })));
      });
      break;
    }

    case 'close': {
      await withPage(async (cdp) => { await cdp.send('Browser.close'); }).catch(() => {});
      console.log('已请求关闭隔离浏览器');
      break;
    }

    default:
      console.log(`用法: node cdp.mjs <命令> [参数]

命令:
  list                 列出所有标签页
  open <url>           新开标签页并打开 url
  goto <url>           当前标签页导航到 url
  eval <js>            在当前页面执行 JS（返回结果）
  text <选择器>         读取元素文本
  click <选择器>        点击元素
  type <选择器> <文本>   向输入框填入文本（触发 input/change）
  shot [文件名]         整页截图保存为 PNG
  cookies <url>        读取指定站点的 cookie（敏感，仅在你明确要求时使用）
  close                关闭隔离浏览器`);
  }
}

main().catch(err => { console.error('❌ ' + err.message); process.exit(1); });
