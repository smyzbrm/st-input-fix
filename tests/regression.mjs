import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const root = path.resolve(import.meta.dirname, '..');
const [indexJs, styleCss, stStyleCss, stMobileCss, manifestText] = await Promise.all([
    readFile(path.join(root, 'index.js'), 'utf8'),
    readFile(path.join(root, 'style.css'), 'utf8'),
    readFile('D:/SillyTavern/app/public/style.css', 'utf8'),
    readFile('D:/SillyTavern/app/public/css/mobile-styles.css', 'utf8'),
    readFile(path.join(root, 'manifest.json'), 'utf8'),
]);
const manifest = JSON.parse(manifestText);
const coreStyleCss = stStyleCss.replace(/^@import[^;]+;\s*$/gm, '');

const scenarios = process.env.SCENARIO ? [process.env.SCENARIO] : ['mobile-enabled', 'mobile-disabled', 'mobile-disable-runtime', 'mobile-pin-off', 'mobile-auto-off', 'desktop', 'keyboard-visual', 'keyboard-resizes-content', 'keyboard-close', 'address-bar', 'panel-native', 'panel-toggle', 'height-change', 'typing', 'foreign-focus-stall', 'foreign-auto-focus', 'foreign-focus-release', 'foreign-theme-observer', 'update-path', 'listener-compat', 'compat-off', 'compat-disable-runtime', 'compat-with-input-disabled', '60du-broken', '60du-healthy', '60du-late', '60du-off'];
const browser = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
let html;

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
});

function fixture(scenario) {
    const mobile = scenario.startsWith('mobile') || scenario.startsWith('keyboard') || scenario.startsWith('foreign-') || scenario === 'address-bar' || scenario === 'height-change';
    const disabled = scenario === 'mobile-disabled' || scenario === 'compat-with-input-disabled';
    const pinOff = scenario === 'mobile-pin-off';
    return `<!doctype html>
<html><head><meta charset="utf-8"><style>${coreStyleCss}</style><style>${stMobileCss}</style><style>${styleCss}</style>
<style>
:root { --topBarBlockSize: 36px; --bottomFormBlockSize: 56px; --SmartThemeBorderColor: #888; --SmartThemeBlurTintColor: #eee; --SmartThemeBodyColor: #111; --SmartThemeBodyBackground: #ddd; }
body { margin: 0; }
#top-bar { height: var(--topBarBlockSize); }
#extensions_settings { display: block; }
</style></head><body>
<div id="top-bar"></div>
<div id="extensions_settings"></div>
<div id="sheld"><div id="chat"></div><div id="form_sheld"><div id="send_form"><div id="nonQRFormItems"><div id="leftSendForm"></div><textarea id="send_textarea"></textarea><div id="rightSendForm"></div></div></div></div></div>
<script>
(() => {
  const scenario = ${JSON.stringify(scenario)};
  const mobile = ${mobile};
  localStorage.clear();
  localStorage.setItem('st-input-fix-settings', JSON.stringify({ enabled: ${!disabled}, height: 44, pinKeyboard: ${!pinOff}, collapsed: false, focusAfterSend: false, autoAdjust: ${scenario !== 'mobile-auto-off'}, quickCollapse: true, listenerCompat: ${!scenario.includes('compat-off')}, guard60du: ${!scenario.includes('60du-off')} }));
  window.matchMedia = query => ({ matches: mobile && query.includes('pointer: coarse'), media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } });
  if (mobile) window.ontouchstart = null;
  const vv = new EventTarget();
  vv.height = 844; vv.width = 390; vv.offsetTop = 0; vv.pageTop = 0; vv.scale = 1;
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 844 });
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
  window.fetch = () => Promise.reject(new Error('offline test'));
  document.addEventListener('click', event => {
    const header = event.target.closest && event.target.closest('.inline-drawer-toggle');
    if (!header) return;
    const drawer = header.closest('.inline-drawer');
    const icon = drawer.querySelector(':scope > .inline-drawer-header .inline-drawer-icon');
    const content = drawer.querySelector(':scope > .inline-drawer-content');
    icon.classList.toggle('down', icon.classList.contains('up'));
    icon.classList.toggle('up', !icon.classList.contains('down'));
    icon.classList.toggle('fa-circle-chevron-down', icon.classList.contains('down'));
    icon.classList.toggle('fa-circle-chevron-up', icon.classList.contains('up'));
    const open = getComputedStyle(content).display === 'none';
    content.style.display = open ? 'block' : 'none';
    drawer.dispatchEvent(new Event('inline-drawer-toggle'));
  });
})();
</script>
<script>
(() => {
  if (!${JSON.stringify(scenario)}.includes('compat')) return;
  const nativeAdd = window.addEventListener;
  const nativeRemove = window.removeEventListener;
  window.addEventListener = function (type, listener, options) {
    'use strict';
    if (this == null) throw new TypeError('Invalid value used as weak map key');
    return nativeAdd.call(this, type, listener, options);
  };
  window.removeEventListener = function (type, listener, options) {
    'use strict';
    if (this == null) throw new TypeError('Invalid value used as weak map key');
    return nativeRemove.call(this, type, listener, options);
  };
})();
</script>
<script>
(() => {
  const scenario = ${JSON.stringify(scenario)};
  if (!scenario.startsWith('60du-')) return;
  window.__stInputFix60duMs = { stuck: 40, error: 40, start: 40 };
  const seedBroken = () => {
    const link = document.createElement('link');
    link.id = 'mist-theme-link';
    document.head.appendChild(link);
    const canvas = document.createElement('div');
    canvas.id = 'mist-chat-canvas';
    document.body.appendChild(canvas);
    document.body.classList.add('mist-night');
    document.body.style.setProperty('--mist-font-size', '14px');
    const stray = document.createElement('div');
    stray.className = 'mist-native-drawer-heading';
    document.getElementById('sheld').appendChild(stray);
  };
  if (scenario === '60du-broken' || scenario === '60du-off') seedBroken();
  if (scenario === '60du-healthy') {
    seedBroken();
    document.body.classList.add('mist-ui-ready');
  }
})();
</script>
<script>${indexJs}</script>
<script>
(() => {
  const scenario = ${JSON.stringify(scenario)};
  if (scenario === 'foreign-theme-observer') return;
  if (!scenario.startsWith('foreign-')) return;
  const textarea = document.getElementById('send_textarea');
  let directTarget = null;
  let directAt = 0;
  document.addEventListener('pointerdown', event => {
    if (event.target === textarea) {
      directTarget = textarea;
      directAt = Date.now();
    } else {
      directTarget = null;
    }
  }, true);
  document.addEventListener('focusin', event => {
    if (event.target !== textarea) return;
    if (directTarget === textarea && Date.now() - directAt <= 1500) return;
    textarea.blur();
    requestAnimationFrame(() => {
      if (document.activeElement === textarea) textarea.blur();
    });
  }, true);
})();
</script>
<script>
(() => {
  const results = [];
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const test = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
  const finish = () => {
    const pre = document.createElement('pre');
    pre.id = 'stif-test-results';
    pre.textContent = JSON.stringify(results);
    document.body.appendChild(pre);
  };
  (async () => {
    const scenario = ${JSON.stringify(scenario)};
    const manifest = ${JSON.stringify(manifest)};
    const ta = document.getElementById('send_textarea');
    const form = document.getElementById('send_form');
    const sheld = document.getElementById('sheld');
    await wait(30);
    const nativeHeight = 58;
    if (scenario === 'mobile-enabled') {
      test('enabled mobile uses configured height', Math.abs(ta.getBoundingClientRect().height - 44) <= 1, ta.getBoundingClientRect().height);
      test('enabled mobile does not write inline height', ta.style.height === '' && ta.style.minHeight === '' && ta.style.maxHeight === '');
      test('manifest installs focus guard before foreign suppressors', manifest.loading_order < -1000 && manifest.js.includes('ver=' + manifest.version));
    }
    if (scenario === 'mobile-disabled') test('disabled restores native height', Math.abs(ta.getBoundingClientRect().height - nativeHeight) <= 1, ta.getBoundingClientRect().height);
    if (scenario === 'mobile-disable-runtime') {
      const checkbox = document.getElementById('stif-enabled');
      checkbox.checked = false;
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(30);
      test('runtime disable restores native height', Math.abs(ta.getBoundingClientRect().height - nativeHeight) <= 1, ta.getBoundingClientRect().height);
      test('runtime disable removes scoped class', !document.documentElement.classList.contains('st-input-fix-enabled'));
    }
    if (scenario === 'mobile-auto-off') {
      ta.focus();
      await wait(20);
      window.innerHeight = 544;
      window.visualViewport.height = 544;
      window.visualViewport.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('resize'));
      await wait(300);
      test('auto adjust off ignores resize-driven pinning', !document.documentElement.classList.contains('st-input-fix-keyboard'), { rootClass: document.documentElement.className });
    }
    if (scenario === 'desktop') test('desktop keeps native height', Math.abs(ta.getBoundingClientRect().height - nativeHeight) <= 1, ta.getBoundingClientRect().height);
    if (scenario === 'mobile-pin-off' || scenario === 'address-bar') {
      ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      ta.focus();
      await wait(20);
      window.visualViewport.height = scenario === 'address-bar' ? 784 : 544;
      window.visualViewport.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('resize'));
      await wait(1200);
      test('pin stays off without keyboard or when disabled', !document.documentElement.classList.contains('st-input-fix-keyboard'), { rootClass: document.documentElement.className, vvHeight: window.visualViewport.height });
    }
    if (scenario.startsWith('keyboard')) {
      ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      ta.focus();
      await wait(20);
      const resized = scenario === 'keyboard-resizes-content';
      window.innerHeight = resized ? 544 : 844;
      window.visualViewport.height = 544;
      window.visualViewport.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('resize'));
      await wait(1200);
      const formBottom = form.getBoundingClientRect().bottom;
      const sheldBottom = sheld.getBoundingClientRect().bottom;
      test('composer stays above keyboard', formBottom <= 546, { formBottom, sheldBottom, innerHeight: window.innerHeight, vvHeight: window.visualViewport.height, rootClass: document.documentElement.className, sheldHeight: sheld.style.height, cssHeight: getComputedStyle(sheld).height, active: document.activeElement && document.activeElement.id });
      if (scenario === 'keyboard-close') {
        window.innerHeight = 844;
        window.visualViewport.height = 844;
        window.visualViewport.dispatchEvent(new Event('resize'));
        window.dispatchEvent(new Event('resize'));
        await wait(300);
        test('keyboard close releases viewport pin', !document.documentElement.classList.contains('st-input-fix-keyboard') && !document.documentElement.style.getPropertyValue('--stif-sheld-height'), { rootClass: document.documentElement.className, cssHeight: getComputedStyle(sheld).height });
      }
    }
    if (scenario === 'panel-native') {
      const panel = document.getElementById('st-input-fix-panel');
      test('panel uses native extension drawer', !!panel && panel.classList.contains('extension_container') && !!panel.querySelector('.inline-drawer > .inline-drawer-toggle.inline-drawer-header + .inline-drawer-content'));
    }
    if (scenario === 'panel-toggle') {
      const panel = document.getElementById('st-input-fix-panel');
      const header = panel.querySelector('.inline-drawer-header');
      const content = panel.querySelector('.inline-drawer-content');
      header.click();
      await wait(20);
      const collapsed = JSON.parse(localStorage.getItem('st-input-fix-settings')).collapsed;
      test('native drawer toggle persists collapsed state', collapsed === true && content.style.display === 'none');
      header.click();
      await wait(20);
      const reopened = JSON.parse(localStorage.getItem('st-input-fix-settings')).collapsed;
      test('native drawer toggle persists open state', reopened === false && content.style.display !== 'none');
    }
    if (scenario === 'height-change') {
      const input = document.getElementById('stif-height');
      input.value = '60';
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(30);
      test('height setting updates composer', Math.abs(ta.getBoundingClientRect().height - 60) <= 1, ta.getBoundingClientRect().height);
    }
    if (scenario === 'foreign-focus-stall') {
      const realNow = Date.now;
      ta.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      Date.now = () => realNow() + 5000;
      ta.focus();
      ta.value = '真实点击';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(50);
      test('delayed real tap survives foreign focus suppression', document.activeElement === ta && ta.value === '真实点击' && !ta.readOnly, { active: document.activeElement && document.activeElement.id });
      Date.now = realNow;
    }
    if (scenario === 'foreign-auto-focus') {
      ta.focus();
      await wait(50);
      test('foreign suppression still blocks programmatic focus', document.activeElement !== ta);
    }
    if (scenario === 'foreign-focus-release') {
      ta.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      ta.focus();
      test('real tap initially keeps focus', document.activeElement === ta);
      const other = document.createElement('button');
      document.body.append(other);
      other.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      ta.blur();
      test('unrelated tap releases focus protection', document.activeElement !== ta);
      ta.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      ta.focus();
      test('a new real tap restores focus protection', document.activeElement === ta);
      await wait(1300);
      ta.blur();
      test('focus protection expires instead of trapping focus', document.activeElement !== ta);
    }
    if (scenario === 'foreign-theme-observer') {
      window.dispatchEvent(new Event('load'));
      document.documentElement.style.setProperty('--stif-height', '44px');
      await wait(50);
      window.__themeCalls = 0;
      window.__otherCalls = 0;
      new MutationObserver(function kimiColoredTextInkFixProbe() { window.__themeCalls++; }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
      new MutationObserver(function unrelatedObserver() { window.__otherCalls++; }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
      document.documentElement.style.setProperty('--doc-height', '500px');
      document.documentElement.style.setProperty('--gds-viewport-height', '500px');
      document.documentElement.style.setProperty('--stif-sheld-height', '500px');
      document.documentElement.style.setProperty('--stif-height', '44px');
      document.documentElement.style.position = 'fixed';
      await wait(30);
      test('viewport-only changes skip foreign color recalculation', window.__themeCalls === 0, { themeCalls: window.__themeCalls });
      test('unrelated observers still receive viewport changes', window.__otherCalls > 0, { otherCalls: window.__otherCalls });
      document.documentElement.style.setProperty('--SmartThemeBodyColor', '#123456');
      await wait(30);
      test('real theme changes still reach foreign color calculation', window.__themeCalls === 1, { themeCalls: window.__themeCalls });
    }
    if (scenario === 'update-path') {
      window.fetch = async (url, options = {}) => {
        if (String(url).includes('/csrf-token')) return { ok: true, json: async () => ({ token: 'test' }) };
        if (String(url).includes('/api/extensions/update')) {
          window.__updateBody = JSON.parse(options.body);
          return { ok: true, json: async () => ({ shortCommitHash: 'abc1234' }) };
        }
        return { ok: false, status: 404, text: async () => '' };
      };
      const update = document.getElementById('stif-update');
      update.textContent = '发现新版本 v9.9.9，点击更新';
      update.click();
      await wait(100);
      test('updater uses the actual installed extension folder',
          window.__updateBody && window.__updateBody.extensionName === 'custom-folder',
          window.__updateBody);
    }
    if (scenario === 'listener-compat') {
      let called = false;
      let listenerError = '';
      const listener = () => { called = true; };
      try { window.addEventListener.call(undefined, 'stif-compat-test', listener); dispatchEvent(new Event('stif-compat-test')); } catch (e) {
        listenerError = String(e && e.message || e);
      }
      test('bare global listeners keep window as receiver', called && !listenerError, listenerError);
    }
    if (scenario === 'compat-off') {
      let threw = false;
      try { window.addEventListener.call(undefined, 'stif-compat-off', () => {}); } catch (e) { threw = true; }
      test('disabled compatibility preserves foreign wrapper behavior', threw, { threw, compatActive: !!window.__stInputFixListenerCompat, setting: JSON.parse(localStorage.getItem('st-input-fix-settings')).listenerCompat, listenerSource: String(window.addEventListener).slice(0,120) });
    }
    if (scenario === 'compat-disable-runtime') {
      const cb = document.getElementById('stif-compat');
      cb.checked = false;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(30);
      let threw = false;
      try { window.addEventListener.call(undefined, 'stif-compat-disabled', () => {}); } catch (e) { threw = true; }
      const saved = JSON.parse(localStorage.getItem('st-input-fix-settings'));
      test('runtime compatibility toggle persists and uninstalls itself', threw && saved.listenerCompat === false, { threw, saved: saved.listenerCompat });
    }
    if (scenario === 'compat-with-input-disabled') {
      let called = false;
      const listener = () => { called = true; };
      window.addEventListener.call(undefined, 'stif-compat-independent', listener);
      dispatchEvent(new Event('stif-compat-independent'));
      test('input fix disabled preserves compatibility patch', Math.abs(ta.getBoundingClientRect().height - nativeHeight) <= 1 && called);
    }
    if (scenario === 'typing') {
      ta.focus();
      ta.value = '回归测试';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      test('textarea remains editable', !ta.readOnly && !ta.disabled && ta.value === '回归测试' && document.activeElement === ta);
    }
    if (scenario === '60du-broken') {
      await wait(250);
      test('broken 60du residue is auto-scrubbed',
        !document.getElementById('mist-theme-link') && !document.getElementById('mist-chat-canvas')
        && !document.body.classList.contains('mist-night')
        && !document.body.style.getPropertyValue('--mist-font-size')
        && !document.querySelector('.mist-native-drawer-heading'));
      const cb = document.getElementById('stif-60du');
      test('guard switch visible and on', !!cb && cb.checked === true);
    }
    if (scenario === '60du-healthy') {
      await wait(250);
      test('healthy 60du theme untouched by guard',
        !!document.getElementById('mist-theme-link')
        && document.body.classList.contains('mist-night')
        && document.body.classList.contains('mist-ui-ready'));
    }
    if (scenario === '60du-late') {
      const l1 = document.createElement('link');
      l1.id = 'mist-theme-link';
      document.head.appendChild(l1);
      await wait(250);
      test('late half-applied theme scrubbed', !document.getElementById('mist-theme-link'));
      const l2 = document.createElement('link');
      l2.id = 'mist-theme-link';
      document.head.appendChild(l2);
      document.body.classList.add('mist-ui-ready');
      await wait(250);
      test('late healthy activation cancels scrub', !!document.getElementById('mist-theme-link'));
    }
    if (scenario === '60du-off') {
      await wait(250);
      test('guard off leaves residue untouched', !!document.getElementById('mist-theme-link') && !!document.getElementById('mist-chat-canvas'));
      const cb = document.getElementById('stif-60du');
      test('guard off persisted', !!cb && cb.checked === false && JSON.parse(localStorage.getItem('st-input-fix-settings')).guard60du === false);
    }
    finish();
  })().catch(error => {
    results.push({ name: 'harness', ok: false, detail: String(error && error.stack || error) });
    finish();
  });
})();
</script></body></html>`;
}

try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    let failed = 0;
    for (const scenario of scenarios) {
        html = fixture(scenario);
        const scenarioProfile = await mkdtemp(path.join(os.tmpdir(), 'stif-regression-'));
        let output;
        try {
            ({ stdout: output } = await execFileAsync(browser, [
                '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
                '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync',
                '--metrics-recording-only', '--mute-audio', `--user-data-dir=${scenarioProfile}`, '--window-size=390,844',
                '--virtual-time-budget=2500', '--dump-dom', `http://127.0.0.1:${port}${scenario === 'update-path' ? '/scripts/extensions/custom-folder/index.js' : '/'}?scenario=${scenario}`,
            ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 15000 }));
        } finally {
            await rm(scenarioProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        }
        const match = output.match(/<pre id="stif-test-results">([\s\S]*?)<\/pre>/);
        assert.ok(match, `missing results for ${scenario}`);
        const results = JSON.parse(match[1].replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>'));
        for (const result of results) {
            console.log(`${result.ok ? 'PASS' : 'FAIL'} ${scenario}: ${result.name}${result.detail ? ' — ' + JSON.stringify(result.detail) : ''}`);
            if (!result.ok) failed++;
        }
    }
    if (failed) process.exitCode = 1;
} finally {
    await new Promise(resolve => server.close(resolve));
}
