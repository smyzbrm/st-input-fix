import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const root = path.resolve(import.meta.dirname, '..');
const [indexJs, styleCss, stStyleCss, stMobileCss] = await Promise.all([
    readFile(path.join(root, 'index.js'), 'utf8'),
    readFile(path.join(root, 'style.css'), 'utf8'),
    readFile('D:/SillyTavern/app/public/style.css', 'utf8'),
    readFile('D:/SillyTavern/app/public/css/mobile-styles.css', 'utf8'),
]);
const coreStyleCss = stStyleCss.replace(/^@import[^;]+;\s*$/gm, '');
const browser = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const autoAdjust = process.env.AUTO_ADJUST !== 'off';
const html = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, viewport-fit=cover, initial-scale=1, maximum-scale=1, user-scalable=no, interactive-widget=resizes-content">
<style>${coreStyleCss}</style><style>${stMobileCss}</style><style>${styleCss}</style>
<style>:root { --topBarBlockSize: 36px; --bottomFormBlockSize: 56px; --SmartThemeBorderColor: #888; --SmartThemeBlurTintColor: #eee; --SmartThemeBodyColor: #111; --SmartThemeBodyBackground: #ddd; } body { margin: 0; } #top-bar { height: var(--topBarBlockSize); } #extensions_settings { display: none; }</style>
</head><body><div id="top-bar"></div><div id="extensions_settings"></div>
<div id="sheld"><div id="chat"></div><div id="form_sheld"><div id="send_form"><div id="nonQRFormItems"><div id="leftSendForm"></div><textarea id="send_textarea"></textarea><div id="rightSendForm"></div></div></div></div></div>
<script>
localStorage.clear();
localStorage.setItem('st-input-fix-settings', JSON.stringify({ enabled: true, height: 44, pinKeyboard: true, collapsed: true, focusAfterSend: false, autoAdjust: ${autoAdjust}, quickCollapse: true }));
window.fetch = () => Promise.reject(new Error('offline test'));
</script><script>${indexJs}</script><script>
(() => {
  const ta = document.getElementById('send_textarea');
  let directTarget = null;
  let directAt = 0;
  document.addEventListener('pointerdown', event => {
    if (event.target === ta) { directTarget = ta; directAt = Date.now(); }
    else directTarget = null;
    if (window.delayForeignFocus && event.target === ta) {
      const realNow = Date.now;
      Date.now = () => realNow() + 5000;
    }
  }, true);
  document.addEventListener('focusin', event => {
    if (event.target !== ta) return;
    if (directTarget === ta && Date.now() - directAt <= 1500) return;
    ta.blur();
    requestAnimationFrame(() => { if (document.activeElement === ta) ta.blur(); });
  }, true);
  window.results = [];
  window.test = (name, ok, detail) => window.results.push({ name, ok: !!ok, detail });
})();
</script></body></html>`;
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
});
let edge;
let profile;
let ws;
let failures = 0;

async function waitFor(check, timeout = 5000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        if (await check()) return;
        await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw new Error('condition timed out');
}

async function main() {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    profile = await mkdtemp(path.join(os.tmpdir(), 'stif-mobile-'));
    edge = spawn(browser, [
        '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
        '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync',
        '--mute-audio', `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    const activePort = path.join(profile, 'DevToolsActivePort');
    await waitFor(async () => {
        try { return (await readFile(activePort, 'utf8')).includes('\n'); } catch { return false; }
    });
    const port = (await readFile(activePort, 'utf8')).split('\n')[0].trim();
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = targets.find(target => target.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let nextId = 0;
    const pending = new Map();
    ws.onmessage = event => {
        const message = JSON.parse(event.data);
        if (!message.id || !pending.has(message.id)) return;
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
        const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
        return result.result.value;
    };
    const metrics = async (width, height, screenOrientation) => {
        await send('Emulation.setDeviceMetricsOverride', {
            width, height, deviceScaleFactor: 3, mobile: true, screenWidth: width, screenHeight: height,
            ...(screenOrientation ? { screenOrientation } : {}),
        });
    };
    const tap = async selector => {
        const rect = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...rect, radiusX: 2, radiusY: 2, force: 1, id: 1 }] });
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const report = async label => {
        const results = await evaluate('window.results');
        for (const result of results) {
            console.log(`${result.ok ? 'PASS' : 'FAIL'} ${label}: ${result.name}${result.detail ? ' — ' + JSON.stringify(result.detail) : ''}`);
            if (!result.ok) failures++;
        }
        await evaluate('window.results = []');
    };
    const state = () => evaluate(`(() => { const ta = document.getElementById('send_textarea'); const form = document.getElementById('send_form'); return { active: document.activeElement && document.activeElement.id, coarse: matchMedia('(pointer: coarse)').matches, rootClass: document.documentElement.className, formBottom: form.getBoundingClientRect().bottom, height: innerHeight, vvHeight: visualViewport.height, value: ta.value, readOnly: ta.readOnly, disabled: ta.disabled }; })()`);

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await metrics(390, 844, { type: 'portraitPrimary', angle: 0 });
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    await waitFor(() => evaluate(`document.readyState === 'complete' && !!document.getElementById('stif-enabled')`));

    await evaluate(`window.test('real mobile media and 3x viewport', matchMedia('(pointer: coarse)').matches && innerWidth === 390 && devicePixelRatio === 3, { width: innerWidth, dpr: devicePixelRatio })`);
    await tap('#send_textarea');
    await waitFor(() => evaluate(`document.activeElement === document.getElementById('send_textarea')`));
    await send('Input.insertText', { text: '手机真实触摸' });
    let current = await state();
    await evaluate(`window.test('trusted touch focuses composer and accepts text', ${JSON.stringify({ active: current.active, value: current.value, readOnly: current.readOnly, disabled: current.disabled })}.active === 'send_textarea' && ${JSON.stringify(current.value)} === '手机真实触摸' && !${current.readOnly} && !${current.disabled}, ${JSON.stringify(current)})`);
    await report('tap');

    if (!autoAdjust) {
        await metrics(390, 544);
        await new Promise(resolve => setTimeout(resolve, 350));
        current = await state();
        await evaluate(`window.test('auto adjust off survives real viewport resize', !document.documentElement.classList.contains('st-input-fix-keyboard'), ${JSON.stringify(current)})`);
        await report('auto-off');
    } else {
        for (let i = 0; i < 3; i++) {
            await metrics(390, 544);
            await waitFor(() => evaluate(`document.documentElement.classList.contains('st-input-fix-keyboard')`));
            current = await state();
            await evaluate(`window.test('resizes-content cycle ${i + 1} keeps composer above keyboard', ${current.formBottom} <= 546, ${JSON.stringify(current)})`);
            await metrics(390, 844);
            await waitFor(() => evaluate(`!document.documentElement.classList.contains('st-input-fix-keyboard')`));
            await evaluate(`window.test('resizes-content cycle ${i + 1} releases pin', !document.documentElement.style.getPropertyValue('--stif-sheld-height'))`);
        }
        await report('keyboard');
    }

    await evaluate(`document.getElementById('send_textarea').blur(); document.activeElement.blur();`);
    await metrics(844, 390, { type: 'landscapePrimary', angle: 90 });
    await evaluate(`window.dispatchEvent(new Event('orientationchange')); window.dispatchEvent(new Event('resize'));`);
    await new Promise(resolve => setTimeout(resolve, 200));
    await tap('#send_textarea');
    await waitFor(() => evaluate(`document.activeElement === document.getElementById('send_textarea')`));
    current = await state();
    await evaluate(`window.test('landscape rotation allows a fresh trusted tap', ${JSON.stringify(current.active)} === 'send_textarea' && innerWidth === 844 && innerHeight === 390 && !document.documentElement.classList.contains('st-input-fix-keyboard'), ${JSON.stringify(current)})`);
    await report('rotation');

    await evaluate(`document.getElementById('send_textarea').blur(); window.delayForeignFocus = true;`);
    await tap('#send_textarea');
    await new Promise(resolve => setTimeout(resolve, 100));
    current = await state();
    await evaluate(`window.test('trusted tap survives delayed foreign focus suppressor', ${JSON.stringify(current.active)} === 'send_textarea', ${JSON.stringify(current)})`);
    await evaluate(`window.delayForeignFocus = false;`);
    await report('foreign-focus');

    await evaluate(`document.getElementById('send_textarea').blur(); window.delayForeignFocus = false;`);
    await tap('#top-bar');
    await evaluate(`document.getElementById('send_textarea').focus()`);
    await new Promise(resolve => setTimeout(resolve, 100));
    current = await state();
    await evaluate(`window.test('programmatic focus remains suppressed', ${JSON.stringify(current.active)} !== 'send_textarea', ${JSON.stringify(current)})`);
    await report('foreign-auto-focus');

    assert.equal(failures, 0, `${failures} mobile assertion(s) failed`);
}

try {
    await main();
} catch (error) {
    console.error(error.stack || error);
    process.exitCode = 1;
} finally {
    if (ws) ws.close();
    if (edge && edge.exitCode === null) {
        const exited = new Promise(resolve => edge.once('exit', resolve));
        edge.kill();
        await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 2000))]);
    }
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    await new Promise(resolve => server.close(resolve));
}
