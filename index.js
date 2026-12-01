(function () {
    'use strict';

    var VERSION = 'v3.25.0';
    var CURRENT_VERSION = '3.25.0';
    var SCRIPT_URL = (function () {
        if (document.currentScript && document.currentScript.src) return document.currentScript.src;
        try {
            var match = String(new Error().stack).match(/https?:\/\/[^)\s]+/);
            return match ? match[0] : '';
        } catch (e) {
            return '';
        }
    })();
    var KEY = 'st-input-fix-settings';
    var IS_TOUCH = window.matchMedia
        ? window.matchMedia('(pointer: coarse)').matches
        : ('ontouchstart' in window);
    var KB_MIN = 120;
    var FOCUS_GRACE_MS = 1200;
    var UPDATE_URL = 'https://raw.githubusercontent.com/smyzbrm/st-input-fix/main/manifest.json';
    var DEFAULTS = {
        enabled: true,
        height: 44,
        pinKeyboard: true,
        collapsed: false,
        focusAfterSend: false,
        autoAdjust: true,
        quickCollapse: true,
        listenerCompat: true,
        guard60du: true
    };
    var s = Object.assign({}, DEFAULTS);

    try {
        var saved = JSON.parse(localStorage.getItem(KEY));
        if (saved && typeof saved === 'object') Object.assign(s, saved);
    } catch (e) {}

    s.enabled = !!s.enabled;
    s.pinKeyboard = !!s.pinKeyboard;
    var hRaw = parseInt(s.height, 10);
    s.height = isNaN(hRaw) ? 44 : Math.max(24, Math.min(120, hRaw));
    s.collapsed = !!s.collapsed;
    s.focusAfterSend = !!s.focusAfterSend;
    s.autoAdjust = s.autoAdjust !== false;
    s.quickCollapse = s.quickCollapse !== false;
    s.listenerCompat = s.listenerCompat !== false;
    s.guard60du = s.guard60du !== false;

    var root = document.documentElement;
    var keyboardOpen = false;
    var keyboardBaseline = 0;
    var closeTimer = null;
    var pollTimer = null;
    var pinTimer = null;
    var focusObserver = null;
    var lastLog = '';
    var directFocusTarget = null;
    var focusGraceTarget = null;
    var focusGraceTimer = null;
    var nativeBlur = null;
    var nativeMutationObserver = window.MutationObserver;
    var orientation = window.screen.orientation;
    var lastOrientationAngle = orientation && typeof orientation.angle === 'number'
        ? orientation.angle
        : (typeof window.orientation === 'number' ? window.orientation : null);

    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    }

    function active() {
        return s.enabled && IS_TOUCH;
    }

    function visibleHeight() {
        var vv = window.visualViewport;
        var height = vv ? Math.min(window.innerHeight, vv.height) : window.innerHeight;
        return height > 0 ? height : window.innerHeight;
    }

    function applyState() {
        if (active()) {
            root.classList.add('st-input-fix-enabled');
            root.style.setProperty('--stif-height', s.height + 'px');
        } else {
            root.classList.remove('st-input-fix-enabled');
            root.style.removeProperty('--stif-height');
            clearFocusProtection();
            closeKeyboard();
        }
        updateFocusObserver();
        refreshTimer();
    }

    function captureBaseline() {
        if (!keyboardOpen) keyboardBaseline = visibleHeight();
    }

    function updateViewportPin() {
        if (!active() || !s.pinKeyboard || !keyboardOpen) {
            root.classList.remove('st-input-fix-keyboard');
            root.style.removeProperty('--stif-sheld-height');
            return;
        }
        var vv = window.visualViewport;
        var visibleBottom = vv
            ? Math.min(window.innerHeight, vv.height + (vv.offsetTop || 0))
            : window.innerHeight;
        var topBar = parseFloat(window.getComputedStyle(root).getPropertyValue('--topBarBlockSize')) || 0;
        var height = Math.max(0, visibleBottom - topBar - 1);
        root.style.setProperty('--stif-sheld-height', height + 'px');
        root.classList.add('st-input-fix-keyboard');
    }

    function openKeyboard() {
        if (keyboardOpen) return;
        keyboardOpen = true;
        if (closeTimer) {
            clearTimeout(closeTimer);
            closeTimer = null;
        }
        updateViewportPin();
        refreshTimer();
    }

    function closeKeyboard() {
        if (closeTimer) {
            clearTimeout(closeTimer);
            closeTimer = null;
        }
        keyboardOpen = false;
        root.classList.remove('st-input-fix-keyboard');
        root.style.removeProperty('--stif-sheld-height');
        keyboardBaseline = visibleHeight();
        refreshTimer();
    }

    function scheduleClose() {
        if (closeTimer) return;
        closeTimer = setTimeout(closeKeyboard, s.quickCollapse ? 80 : 180);
    }

    function evaluateKeyboard() {
        if (!active()) {
            closeKeyboard();
            return;
        }
        var ta = document.getElementById('send_textarea');
        if (!ta || document.activeElement !== ta) {
            scheduleClose();
            return;
        }
        if (!keyboardBaseline) captureBaseline();
        var shrink = keyboardBaseline - visibleHeight();
        if (shrink >= KB_MIN) {
            openKeyboard();
        } else if (visibleHeight() >= keyboardBaseline - 30) {
            scheduleClose();
        }
    }

    function schedulePin() {
        if (pinTimer) return;
        pinTimer = setTimeout(function () {
            pinTimer = null;
            if (s.autoAdjust) evaluateKeyboard();
            updateViewportPin();
        }, 16);
    }

    function refreshTimer() {
        if (pollTimer) clearInterval(pollTimer);
        pollTimer = null;
        if (!active() || !s.autoAdjust) return;
        pollTimer = setInterval(function () {
            if (keyboardOpen) {
                updateViewportPin();
            } else if (document.activeElement === document.getElementById('send_textarea')) {
                evaluateKeyboard();
            }
        }, keyboardOpen ? 300 : 1000);
    }

    function applyAll() {
        applyState();
        if (active() && document.activeElement === document.getElementById('send_textarea')) {
            evaluateKeyboard();
        }
    }

    function isAtChatEnd(node) {
        var mes = node.classList && node.classList.contains('mes') && node.classList.contains('user')
            ? node
            : (node.querySelector ? node.querySelector('.mes.user') : null);
        if (!mes) return false;
        var all = document.querySelectorAll('#chat .mes.user');
        return all.length > 0 && all[all.length - 1] === mes;
    }

    function updateFocusObserver() {
        if (active() && s.focusAfterSend) {
            if (focusObserver) return;
            var chat = document.getElementById('chat');
            if (!chat || !window.MutationObserver) return;
            var firstRun = true;
            focusObserver = new MutationObserver(function (muts) {
                if (firstRun) {
                    firstRun = false;
                    return;
                }
                var foundMes = null;
                for (var i = 0; i < muts.length; i++) {
                    var added = muts[i].addedNodes;
                    for (var j = 0; j < added.length; j++) {
                        var node = added[j];
                        if (!node || node.nodeType !== 1) continue;
                        var mes = node.classList && node.classList.contains('mes') && node.classList.contains('user')
                            ? node
                            : (node.querySelector ? node.querySelector('.mes.user') : null);
                        if (!mes) continue;
                        if (foundMes === null) {
                            foundMes = mes;
                        } else if (foundMes !== mes) {
                            foundMes = null;
                            i = muts.length;
                            break;
                        }
                    }
                }
                if (foundMes && isAtChatEnd(foundMes) && document.visibilityState !== 'hidden') {
                    var ta = document.getElementById('send_textarea');
                    if (ta && document.activeElement !== ta) ta.focus();
                }
            });
            focusObserver.observe(chat, { childList: true });
        } else if (focusObserver) {
            focusObserver.disconnect();
            focusObserver = null;
        }
    }

    function getComposerTarget(event) {
        var target = event.target;
        return target instanceof Element && target.closest ? target.closest('textarea#send_textarea') : null;
    }

    function clearFocusProtection() {
        directFocusTarget = null;
        focusGraceTarget = null;
        if (focusGraceTimer) {
            clearTimeout(focusGraceTimer);
            focusGraceTimer = null;
        }
    }

    function shouldProtectComposerFocus(element) {
        return active()
            && element && element.id === 'send_textarea'
            && document.activeElement === element
            && (directFocusTarget === element || focusGraceTarget === element);
    }

    var nativeWindowAddEventListener = null;
    var nativeWindowRemoveEventListener = null;
    var compatWindowAddEventListener = null;
    var compatWindowRemoveEventListener = null;

    function installGlobalListenerCompatibility() {
        if (!s.listenerCompat || typeof window.addEventListener !== 'function') return false;
        if (compatWindowAddEventListener && window.addEventListener === compatWindowAddEventListener) return true;
        if (window.__stInputFixListenerCompat) return true;

        nativeWindowAddEventListener = window.addEventListener;
        nativeWindowRemoveEventListener = typeof window.removeEventListener === 'function' ? window.removeEventListener : null;
        window.__stInputFixListenerCompat = true;
        compatWindowAddEventListener = function (type, listener, options) {
            return nativeWindowAddEventListener.call(this || window, type, listener, options);
        };
        window.addEventListener = compatWindowAddEventListener;
        if (nativeWindowRemoveEventListener) {
            compatWindowRemoveEventListener = function (type, listener, options) {
                return nativeWindowRemoveEventListener.call(this || window, type, listener, options);
            };
            window.removeEventListener = compatWindowRemoveEventListener;
        }
        return true;
    }

    function uninstallGlobalListenerCompatibility() {
        if (!nativeWindowAddEventListener || window.addEventListener !== compatWindowAddEventListener) return false;
        window.addEventListener = nativeWindowAddEventListener;
        if (nativeWindowRemoveEventListener && window.removeEventListener === compatWindowRemoveEventListener) {
            window.removeEventListener = nativeWindowRemoveEventListener;
        }
        window.__stInputFixListenerCompat = false;
        return true;
    }

    function installFocusGuard() {
        if (!IS_TOUCH || nativeBlur || typeof HTMLElement.prototype.blur !== 'function') return;
        nativeBlur = HTMLElement.prototype.blur;
        function guardedBlur() {
            if (shouldProtectComposerFocus(this)) return;
            return nativeBlur.apply(this, arguments);
        }
        HTMLElement.prototype.blur = guardedBlur;
    }

    function onPointerDown(event) {
        var ta = getComposerTarget(event);
        clearFocusProtection();
        if (ta && active()) directFocusTarget = ta;
        if (ta) captureBaseline();
    }

    function onFocusIn(event) {
        var ta = document.getElementById('send_textarea');
        if (!ta || event.target !== ta) return;
        if (directFocusTarget === ta && active()) {
            focusGraceTarget = ta;
            if (focusGraceTimer) clearTimeout(focusGraceTimer);
            focusGraceTimer = setTimeout(function () {
                if (focusGraceTarget === ta) focusGraceTarget = null;
                focusGraceTimer = null;
            }, FOCUS_GRACE_MS);
        }
        directFocusTarget = null;
        if (!keyboardBaseline) captureBaseline();
    }

    function onFocusOut(event) {
        var ta = document.getElementById('send_textarea');
        if (ta && event.target === ta) {
            clearFocusProtection();
            scheduleClose();
        }
    }

    function onOrientationChange() {
        var current = window.screen.orientation;
        var angle = current && typeof current.angle === 'number'
            ? current.angle
            : (typeof window.orientation === 'number' ? window.orientation : null);
        if (angle !== null && angle === lastOrientationAngle) return;
        lastOrientationAngle = angle;
        clearFocusProtection();
        closeKeyboard();
        keyboardBaseline = 0;
    }

    function onVisibilityChange() {
        if (document.visibilityState !== 'visible') {
            clearFocusProtection();
            closeKeyboard();
            keyboardBaseline = 0;
        }
    }

    function installThemeObserverGuard() {
        if (!IS_TOUCH || !nativeMutationObserver || nativeMutationObserver.__stInputFixGuard) return;

        function ignoredStyleSignature(text) {
            var declarations = String(text || '').split(';');
            var names = [];
            for (var i = 0; i < declarations.length; i++) {
                var colon = declarations[i].indexOf(':');
                if (colon === -1) continue;
                var name = declarations[i].slice(0, colon).trim();
                if (name === '--doc-height' || name === '--gds-viewport-height'
                    || name === '--stif-sheld-height' || name === '--stif-height'
                    || name === 'position') continue;
                names.push(name + ':' + declarations[i].slice(colon + 1).trim());
            }
            return names.sort().join(';');
        }

        function shouldIgnore(records, callback, previousStyle) {
            if (!records.length || !/kimiColoredTextInkFix|_kinkRetryLeft/.test(String(callback))) return false;
            for (var i = 0; i < records.length; i++) {
                var record = records[i];
                if (record.type !== 'attributes' || record.target !== root
                    || record.attributeName !== 'style') return false;
            }
            return ignoredStyleSignature(previousStyle) === ignoredStyleSignature(root.style.cssText);
        }

        function GuardedMutationObserver(callback) {
            var self;
            var previousRootStyle = root.style.cssText;
            var observer = new nativeMutationObserver(function (records) {
                var rootStyleChanged = false;
                for (var i = 0; i < records.length; i++) {
                    if (records[i].target === root && records[i].attributeName === 'style') {
                        rootStyleChanged = true;
                        break;
                    }
                }
                if (!shouldIgnore(records, callback, previousRootStyle)) callback.call(self, records, observer);
                if (rootStyleChanged) previousRootStyle = root.style.cssText;
            });
            var nativeObserve = observer.observe;
            observer.observe = function (target, options) {
                if (target === root) previousRootStyle = root.style.cssText;
                return nativeObserve.call(this, target, options);
            };
            self = observer;
            return observer;
        }
        GuardedMutationObserver.prototype = nativeMutationObserver.prototype;
        GuardedMutationObserver.__stInputFixGuard = true;
        window.MutationObserver = GuardedMutationObserver;
    }

    var sixtyDuTimer = null;
    var sixtyDuObserver = null;

    function sixtyDuMs(kind) {
        var o = window.__stInputFix60duMs;
        if (o && typeof o[kind] === 'number') return o[kind];
        return kind === 'stuck' ? 8000 : 3000;
    }

    function sixtyDuLink() { return document.getElementById('mist-theme-link'); }

    function sixtyDuReady() {
        return !!document.body && document.body.classList.contains('mist-ui-ready');
    }

    function scrubSixtyDu(reason) {
        var ids = ['mist-theme-link', 'mist-chat-canvas', 'mist-shortcuts', 'mist-panel'];
        var removed = false;
        var i;
        for (i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (el) { el.remove(); removed = true; }
        }
        var nodes = document.querySelectorAll('[class]');
        for (i = 0; i < nodes.length; i++) {
            var list = nodes[i].classList;
            for (var k = list.length - 1; k >= 0; k--) {
                if (String(list[k]).indexOf('mist-') === 0) { list.remove(list[k]); removed = true; }
            }
        }
        var styled = document.querySelectorAll('[style]');
        for (i = 0; i < styled.length; i++) {
            var names = [];
            for (var p = 0; p < styled[i].style.length; p++) {
                var nm = styled[i].style[p];
                if (nm.indexOf('--mist-') === 0) names.push(nm);
            }
            for (var q = 0; q < names.length; q++) { styled[i].style.removeProperty(names[q]); removed = true; }
        }
        if (removed) logStatus('60度守卫：已撤销残留（' + reason + '）');
    }

    function sixtyDuCheck(delayKind, reason) {
        if (!s.guard60du) return;
        if (sixtyDuTimer) clearTimeout(sixtyDuTimer);
        sixtyDuTimer = setTimeout(function () {
            sixtyDuTimer = null;
            if (!s.guard60du) return;
            if (sixtyDuLink() && !sixtyDuReady()) scrubSixtyDu(reason);
        }, sixtyDuMs(delayKind));
    }

    function onSixtyDuWindowError() {
        if (!s.guard60du) return;
        if (sixtyDuLink() && !sixtyDuReady()) sixtyDuCheck('error', '页面报错');
    }

    function installSixtyDuGuard() {
        if (sixtyDuObserver || !window.MutationObserver) return;
        sixtyDuObserver = new MutationObserver(function (records) {
            if (!s.guard60du) return;
            for (var i = 0; i < records.length; i++) {
                var record = records[i];
                if (record.type === 'childList') {
                    for (var n = 0; n < record.addedNodes.length; n++) {
                        if (record.addedNodes[n] && record.addedNodes[n].id === 'mist-theme-link') {
                            sixtyDuCheck('stuck', '样式挂起');
                        }
                    }
                } else if (record.type === 'attributes' && record.target === document.body
                    && sixtyDuTimer && sixtyDuReady()) {
                    clearTimeout(sixtyDuTimer);
                    sixtyDuTimer = null;
                }
            }
        });
        if (document.head) sixtyDuObserver.observe(document.head, { childList: true });
        if (document.body) {
            sixtyDuObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
            if (sixtyDuLink() && !sixtyDuReady()) sixtyDuCheck('start', '启动残留');
        }
        window.addEventListener('error', onSixtyDuWindowError, true);
    }

    function uninstallSixtyDuGuard() {
        if (sixtyDuObserver) { sixtyDuObserver.disconnect(); sixtyDuObserver = null; }
        if (sixtyDuTimer) { clearTimeout(sixtyDuTimer); sixtyDuTimer = null; }
        window.removeEventListener('error', onSixtyDuWindowError, true);
    }

    function logStatus(message) {
        lastLog = message;
        var el = document.getElementById('stif-statuslog');
        if (el) el.textContent = '最近检测：' + message;
    }

    function cmpVersion(a, b) {
        var pa = String(a).split('.').map(function (x) { return parseInt(x, 10) || 0; });
        var pb = String(b).split('.').map(function (x) { return parseInt(x, 10) || 0; });
        for (var i = 0; i < 3; i++) {
            var va = pa[i] || 0;
            var vb = pb[i] || 0;
            if (va > vb) return 1;
            if (va < vb) return -1;
        }
        return 0;
    }

    function setUpdateLine(message, isUpdate) {
        var el = document.getElementById('stif-update');
        if (!el) return;
        el.textContent = message;
        el.classList.toggle('stif-update-available', !!isUpdate);
    }

    function checkUpdate() {
        var el = document.getElementById('stif-update');
        if (!el) return;
        el.textContent = '检查更新中…';
        el.classList.remove('stif-update-available');
        var sources = [
            'https://api.github.com/repos/smyzbrm/st-input-fix/contents/manifest.json',
            UPDATE_URL + '?t=' + Date.now(),
            'https://cdn.jsdelivr.net/gh/smyzbrm/st-input-fix@main/manifest.json'
        ];
        function tryNext(i) {
            if (i >= sources.length) {
                setUpdateLine('检查失败，点此重试', false);
                return;
            }
            fetch(sources[i], { cache: 'no-store' })
                .then(function (response) {
                    if (!response.ok) throw new Error('http ' + response.status);
                    return response.text();
                })
                .then(function (text) {
                    var manifest = null;
                    if (sources[i].indexOf('api.github.com') !== -1) {
                        var json = JSON.parse(text);
                        manifest = json && json.content ? JSON.parse(atob(json.content)) : null;
                    } else {
                        manifest = JSON.parse(text);
                    }
                    if (!manifest || !manifest.version) throw new Error('bad manifest');
                    var latest = String(manifest.version);
                    if (cmpVersion(latest, CURRENT_VERSION) > 0) {
                        setUpdateLine('发现新版本 v' + latest + '，点击更新', true);
                    } else {
                        setUpdateLine('当前已是最新版本 v' + CURRENT_VERSION, false);
                    }
                })
                .catch(function () { tryNext(i + 1); });
        }
        tryNext(0);
    }

    function fetchCsrfToken() {
        return fetch('/csrf-token', { cache: 'no-store' })
            .then(function (response) {
                if (!response.ok) return '';
                return response.json();
            })
            .then(function (data) {
                return data && data.token ? String(data.token) : '';
            })
            .catch(function () { return ''; });
    }

    function getExtensionName() {
        var marker = '/scripts/extensions/';
        var index = SCRIPT_URL.indexOf(marker);
        if (index === -1) return 'st-input-fix';
        var parts = SCRIPT_URL.slice(index + marker.length).split('/');
        var name = parts[0] === 'third-party' ? parts[1] : parts[0];
        return name ? decodeURIComponent(name) : 'st-input-fix';
    }

    function tryApiUpdate() {
        return import('../../../script.js')
            .then(function (mod) {
                var getHeaders = mod.getRequestHeaders || (mod.default && mod.default.getRequestHeaders);
                return typeof getHeaders === 'function' ? getHeaders() : null;
            })
            .catch(function () {
                return null;
            })
            .then(function (base) {
                var headers = base || { 'Content-Type': 'application/json' };
                return fetchCsrfToken().then(function (token) {
                    if (headers && typeof headers === 'object') headers['X-CSRF-Token'] = token;
                    return headers;
                });
            })
            .then(function (headers) {
                return fetch('/api/extensions/update', {
                    method: 'POST',
                    headers: headers,
                    body: JSON.stringify({ extensionName: getExtensionName(), global: false })
                });
            })
            .then(function (response) {
                if (!response.ok) {
                    return response.text().then(function (text) {
                        throw new Error('HTTP ' + response.status + ' ' + text);
                    });
                }
                return response.json();
            })
            .then(function (data) {
                if (data && data.error) throw new Error(String(data.error));
                if (data && data.isUpToDate) {
                    setUpdateLine('已是最新版本 v' + CURRENT_VERSION, false);
                    logStatus('一键更新：已是最新版本');
                } else {
                    var hash = data && data.shortCommitHash ? '（commit ' + data.shortCommitHash + '）' : '';
                    setUpdateLine('更新成功' + hash + '，重启酒馆后生效', false);
                    logStatus('一键更新：成功' + hash + '，重启后生效');
                }
                return true;
            })
            .catch(function (error) {
                var message = error && error.message ? error.message : String(error);
                logStatus('更新接口失败：' + message);
                setUpdateLine('更新失败：' + message, false);
                return false;
            });
    }

    var updating = false;
    function doUpdate() {
        var el = document.getElementById('stif-update');
        if (!el || updating) return;
        updating = true;
        el.textContent = '正在更新，请稍候…';
        el.classList.remove('stif-update-available');
        tryApiUpdate().then(function (ok) {
            if (!ok) logStatus('一键更新失败，原因见上方');
            updating = false;
        });
    }

    function buildUI() {
        var container = document.getElementById('extensions_settings');
        if (!container) return false;
        if (document.getElementById('st-input-fix-panel')) return true;

        var html = '' +
            '<div id="st-input-fix-panel" class="extension_container">' +
                '<div class="inline-drawer">' +
                    '<div class="inline-drawer-toggle inline-drawer-header">' +
                        '<b class="stif-title"><span id="stif-dot" class="stif-dot">●</span>酒馆输入框修复助手 <span id="stif-ver" class="stif-version">' + VERSION + '</span></b>' +
                        '<div class="fa-solid fa-circle-chevron-down inline-drawer-icon down"></div>' +
                    '</div>' +
                    '<div class="inline-drawer-content">' +
                        '<div class="stif-settings">' +
                            '<div id="stif-summary" class="stif-summary"></div>' +
                            '<div id="stif-statuslog" class="stif-status">最近检测：等待中</div>' +
                            '<div id="stif-update" class="stif-update">检查更新中…</div>' +
                            '<label class="checkbox_label"><input type="checkbox" id="stif-enabled"> 启用修复</label>' +
                            '<div class="stif-height-row"><span>输入框高度</span><button id="stif-dec" type="button" class="menu_button" aria-label="降低输入框高度">−</button><input type="number" id="stif-height" min="24" max="120" step="1"><button id="stif-inc" type="button" class="menu_button" aria-label="提高输入框高度">+</button><span>px</span></div>' +
                            '<label class="checkbox_label"><input type="checkbox" id="stif-pin"> 键盘弹起时钉住输入栏</label>' +
                            '<label class="checkbox_label"><input type="checkbox" id="stif-quick"> 收起快速归位</label>' +
                            '<label class="checkbox_label"><input type="checkbox" id="stif-auto"> 自动检测并调节</label>' +
                            '<label class="checkbox_label"><input type="checkbox" id="stif-focus"> 发送后自动聚焦输入框</label>' +
                            '<label class="checkbox_label"><input type="checkbox" id="stif-compat"> 热重载兼容补丁</label>' +
                            '<label class="checkbox_label"><input type="checkbox" id="stif-60du"> 60度守卫</label>' +
                            '<div class="stif-actions"><button id="stif-check" type="button" class="menu_button">立即自检</button><button id="stif-reset" type="button" class="menu_button">恢复默认</button></div>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
        container.insertAdjacentHTML('beforeend', html);

        var panel = document.getElementById('st-input-fix-panel');
        var drawer = panel.querySelector('.inline-drawer');
        var header = panel.querySelector('.inline-drawer-header');
        var content = panel.querySelector('.inline-drawer-content');
        var icon = panel.querySelector('.inline-drawer-icon');
        var dot = document.getElementById('stif-dot');
        var summary = document.getElementById('stif-summary');
        var upd = document.getElementById('stif-update');
        var cbEnable = document.getElementById('stif-enabled');
        var numHeight = document.getElementById('stif-height');
        var cbPin = document.getElementById('stif-pin');
        var cbQuick = document.getElementById('stif-quick');
        var cbAuto = document.getElementById('stif-auto');
        var cbFocus = document.getElementById('stif-focus');
        var cbCompat = document.getElementById('stif-compat');
        var cb60du = document.getElementById('stif-60du');

        function refreshUI() {
            cbEnable.checked = s.enabled;
            numHeight.value = s.height;
            cbPin.checked = s.pinKeyboard;
            cbQuick.checked = s.quickCollapse;
            cbAuto.checked = s.autoAdjust;
            cbFocus.checked = s.focusAfterSend;
            cbCompat.checked = s.listenerCompat;
            cb60du.checked = s.guard60du;
            content.style.display = s.collapsed ? 'none' : 'block';
            icon.classList.toggle('down', s.collapsed);
            icon.classList.toggle('up', !s.collapsed);
            icon.classList.toggle('fa-circle-chevron-down', s.collapsed);
            icon.classList.toggle('fa-circle-chevron-up', !s.collapsed);
            dot.classList.toggle('is-enabled', s.enabled);
            var parts = [];
            var compatActive = !!window.__stInputFixListenerCompat;
            if (s.enabled) {
                parts.push('已启用');
                parts.push('高度 ' + s.height + 'px');
                parts.push('键盘钉住 ' + (s.pinKeyboard ? '开' : '关'));
                parts.push('快回 ' + (s.quickCollapse ? '开' : '关'));
                parts.push('自动调节 ' + (s.autoAdjust ? '开' : '关'));
                parts.push('发送聚焦 ' + (s.focusAfterSend ? '开' : '关'));
            } else {
                parts.push('已停用');
            }
            parts.push('热重载补丁 ' + (compatActive ? '生效' : (s.listenerCompat ? '待生效' : '关')));
            parts.push('60度守卫 ' + (s.guard60du ? '开' : '关'));
            summary.textContent = parts.join(' · ');
            var logEl = document.getElementById('stif-statuslog');
            if (logEl) logEl.textContent = lastLog ? ('最近检测：' + lastLog) : '最近检测：等待中';
        }

        function bumpHeight(delta) {
            s.height = Math.max(24, Math.min(120, s.height + delta));
            save();
            applyAll();
            refreshUI();
        }

        function selfCheck() {
            var ta = document.getElementById('send_textarea');
            if (!ta) {
                logStatus('找不到输入框元素');
                refreshUI();
                return;
            }
            var computed = window.getComputedStyle(ta);
            var want = s.height + 'px';
            var parts = ['扩展 ' + (s.enabled ? '启用' : '停用')];
            if (s.enabled) {
                if (!IS_TOUCH) {
                    parts.push('桌面端保持原生');
                } else if (computed.height === want) {
                    parts.push('高度正常');
                } else {
                    parts.push('高度被主题锁定');
                }
                parts.push('键盘 ' + (keyboardOpen ? '弹起中' : '收起'));
                parts.push('钉住 ' + (root.classList.contains('st-input-fix-keyboard') ? '生效' : '待命'));
            }
            logStatus(parts.join(' · '));
            refreshUI();
        }

        drawer.addEventListener('inline-drawer-toggle', function () {
            s.collapsed = !icon.classList.contains('up');
            save();
        });
        upd.addEventListener('click', function () {
            if (upd.textContent.indexOf('点击更新') !== -1) doUpdate();
            else checkUpdate();
        });
        cbEnable.addEventListener('change', function () {
            s.enabled = cbEnable.checked;
            save();
            applyAll();
            refreshUI();
        });
        numHeight.addEventListener('change', function () {
            var value = parseInt(numHeight.value, 10);
            s.height = isNaN(value) ? 44 : Math.max(24, Math.min(120, value));
            save();
            applyAll();
            refreshUI();
        });
        cbPin.addEventListener('change', function () {
            s.pinKeyboard = cbPin.checked;
            save();
            applyAll();
            refreshUI();
        });
        cbQuick.addEventListener('change', function () {
            s.quickCollapse = cbQuick.checked;
            save();
            refreshUI();
        });
        cbAuto.addEventListener('change', function () {
            s.autoAdjust = cbAuto.checked;
            save();
            applyAll();
            logStatus(s.autoAdjust ? '自动检测已开启' : '自动检测已关闭');
            refreshUI();
        });
        cbFocus.addEventListener('change', function () {
            s.focusAfterSend = cbFocus.checked;
            save();
            applyAll();
            refreshUI();
        });
        cbCompat.addEventListener('change', function () {
            s.listenerCompat = cbCompat.checked;
            save();
            if (s.listenerCompat) installGlobalListenerCompatibility();
            else if (!uninstallGlobalListenerCompatibility()) logStatus('补丁关闭将在下次刷新生效');
            else logStatus('热重载兼容补丁已关闭');
            refreshUI();
        });
        cb60du.addEventListener('change', function () {
            s.guard60du = cb60du.checked;
            save();
            if (s.guard60du) installSixtyDuGuard();
            else uninstallSixtyDuGuard();
            refreshUI();
        });
        document.getElementById('stif-dec').addEventListener('click', function () { bumpHeight(-4); });
        document.getElementById('stif-inc').addEventListener('click', function () { bumpHeight(4); });
        document.getElementById('stif-check').addEventListener('click', selfCheck);
        document.getElementById('stif-reset').addEventListener('click', function () {
            Object.assign(s, DEFAULTS);
            save();
            applyAll();
            logStatus('已恢复默认设置');
            refreshUI();
        });

        refreshUI();
        checkUpdate();
        setInterval(checkUpdate, 30 * 60 * 1000);
        return true;
    }

    installGlobalListenerCompatibility();
    installFocusGuard();
    installThemeObserverGuard();
    installSixtyDuGuard();
    applyAll();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyAll, { once: true });
    }
    window.addEventListener('load', applyAll, { once: true });
    window.addEventListener('resize', schedulePin, { passive: true });
    window.addEventListener('orientationchange', onOrientationChange, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, true);
    if (!window.PointerEvent) {
        document.addEventListener('touchstart', onPointerDown, { capture: true, passive: true });
        document.addEventListener('mousedown', onPointerDown, true);
    }
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', schedulePin, { passive: true });
        window.visualViewport.addEventListener('scroll', schedulePin, { passive: true });
    }

    var uiObserver = null;
    function ensureUI() {
        if (buildUI()) {
            if (uiObserver) uiObserver.disconnect();
            return true;
        }
        return false;
    }
    if (!ensureUI() && window.MutationObserver) {
        uiObserver = new MutationObserver(ensureUI);
        uiObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
})();
