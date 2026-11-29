// Test helper: the live page in Edge/Chrome without a window (headless) over the DevTools protocol.
// Downloads nothing: it takes a browser that is already on the computer; no browser — findBrowser() returns null.
// The browser does not go outside: every address except this computer is sent to a dead proxy.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export function findBrowser() {
  const places = [
    process.env.BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ];
  return places.find((p) => p && existsSync(p)) ?? null;
}

// A connection over the DevTools protocol: call(method, params) → result; wait(event) → its params.
function connect(url) {
  return new Promise((ok, fail) => {
    const ws = new WebSocket(url);
    let counter = 0;
    const answers = new Map();
    const listeners = [];
    ws.onerror = () => fail(new Error(`DevTools: no connection to ${url}`));
    ws.onclose = () => {
      for (const { fail: error } of answers.values()) error(new Error('DevTools: connection closed'));
      answers.clear();
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id !== undefined) {
        const waiting = answers.get(m.id);
        answers.delete(m.id);
        if (!waiting) return;
        if (m.error) waiting.fail(new Error(`DevTools: ${m.error.message}`));
        else waiting.ok(m.result);
        return;
      }
      for (let i = listeners.length - 1; i >= 0; i--) {
        if (listeners[i].method === m.method) listeners.splice(i, 1)[0].ok(m.params);
      }
    };
    ws.onopen = () => ok({
      call(method, params = {}) {
        const id = ++counter;
        ws.send(JSON.stringify({ id, method, params }));
        return new Promise((ok2, fail2) => answers.set(id, { ok: ok2, fail: fail2 }));
      },
      wait(method) {
        return new Promise((ok3) => listeners.push({ method, ok: ok3 }));
      },
      close() {
        ws.close();
      },
    });
  });
}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Start the browser and wait for its DevTools address → {proc, browserWs}. It closed or kept silent for 60 s — an error;
// the error names the browser's FATAL line if it printed one (the last lines are usually noise).
// 60 s, not less: the first start of a browser on a fresh machine (a CI runner) can take tens of seconds.
function launch(browser, args) {
  const proc = spawn(browser, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  return new Promise((ok, fail) => {
    let output = '';
    const why = () => output.match(/^.*FATAL.*$/m)?.[0] ?? output.slice(-300);
    const deadline = setTimeout(() => { proc.kill(); fail(new Error(`the browser did not answer in 60 s: ${why()}`)); }, 60000);
    proc.stderr.on('data', (chunk) => {
      output += chunk;
      const m = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(deadline); ok({ proc, browserWs: m[1] }); }
    });
    proc.once('exit', (code, signal) => {
      clearTimeout(deadline);
      fail(Object.assign(new Error(`the browser closed with code ${code ?? signal}: ${why()}`), { closed: true }));
    });
  });
}

// Open a browser without a window, with a page window of width × height CSS pixels.
// → {open(url), evaluate(js), click(x, y), tab(), screenshot({full}), resize(w, h), close()}
// --disable-lcd-text: letters in the screenshot are smoothed in grey, not by subpixels (ClearType). Otherwise the grey "×"
// in the screenshot comes out now bluish, now orange at the edges — the colour in the screenshot lies (block 5 gate, fix 2).
export async function openWindow({ browser, width, height }) {
  // Every start gets its own empty profile: a browser killed a moment ago may still hold the old one.
  const profiles = [];
  const argsWith = (...extra) => {
    const profile = mkdtempSync(path.join(tmpdir(), 'window-'));
    profiles.push(profile);
    return [
      ...extra, '--headless=new', '--disable-lcd-text', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`, '--proxy-server=http://127.0.0.1:9', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync',
      '--disable-default-apps', '--no-pings', '--disable-domain-reliability', '--disable-breakpad', '--mute-audio', 'about:blank',
    ];
  };
  let proc = null;
  const cleanUp = () => {
    if (proc && proc.exitCode === null) proc.kill();
    for (const profile of profiles) {
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      } catch { /* the files are still held by the browser — a temporary folder, the system will clear it */ }
    }
  };
  try {
    let browserWs;
    try {
      ({ proc, browserWs } = await launch(browser, argsWith()));
    } catch (e) {
      // On Linux the browser's sandbox needs user namespaces; where the system forbids them (Ubuntu 23.10+ with AppArmor,
      // CI machines) the browser closes at once, or hangs without a word. Then once more without the sandbox:
      // it opens only our own page, the network is cut off.
      if (process.platform !== 'linux') throw e;
      ({ proc, browserWs } = await launch(browser, argsWith('--no-sandbox')));
    }
    const http = browserWs.replace(/^ws:\/\/([^/]+)\/.*$/, 'http://$1');
    let pageWs;
    for (let i = 0; i < 50 && !pageWs; i++) {
      const list = await (await fetch(`${http}/json/list`)).json();
      pageWs = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
      if (!pageWs) await pause(100);
    }
    if (!pageWs) throw new Error('the browser has no tab');
    const b = await connect(browserWs);
    const s = await connect(pageWs);
    await s.call('Page.enable');
    // The page is "in focus", like the window in front of the owner's eyes: without this a browser without a window has document.hasFocus() false,
    // the focus in a field does not work and the focus ring can't be checked.
    await s.call('Emulation.setFocusEmulationEnabled', { enabled: true });
    let windowWidth = width;
    const resize = (w, h) => {
      windowWidth = w;
      return s.call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    };
    await resize(width, height);

    async function evaluate(js) {
      const r = await s.call('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(`on the page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    }
    return {
      resize,
      evaluate,
      // A mouse click at the window point (x, y): like a real mouse — hover, press, release; focus and :hover as for a person.
      async click(x, y) {
        await s.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await s.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await s.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      },
      // Press Tab on the keyboard: the focus moves on, the focus ring (:focus-visible) is visible.
      async tab() {
        const k = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 };
        await s.call('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
        await s.call('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
      },
      async open(url) {
        const loading = s.wait('Page.loadEventFired');
        const r = await s.call('Page.navigate', { url });
        if (r.errorText) throw new Error(`the page did not open: ${r.errorText}`);
        await loading;
        await evaluate('document.fonts.ready.then(() => true)');
      },
      async screenshot({ full = false } = {}) {
        const params = { format: 'png' };
        if (full) {
          const { cssContentSize: { width: w, height: h } } = await s.call('Page.getLayoutMetrics');
          // A full-height screenshot comes without a scrollbar: the page becomes wider by its width — take the window width.
          Object.assign(params, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.max(w, windowWidth), height: h, scale: 1 } });
        }
        return Buffer.from((await s.call('Page.captureScreenshot', params)).data, 'base64');
      },
      async close() {
        s.close();
        const exited = new Promise((ok) => (proc.exitCode !== null ? ok() : proc.once('exit', ok)));
        await b.call('Browser.close').catch(() => {});
        b.close();
        await Promise.race([exited, pause(5000)]);
        cleanUp();
      },
    };
  } catch (e) {
    cleanUp();
    throw e;
  }
}
