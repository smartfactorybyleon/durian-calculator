/* =========================================================
   安装为 App：注册 Service Worker + 「添加到主屏幕」提示
   ========================================================= */
(function () {
  'use strict';

  var DISMISS_KEY = 'durian.pwa.dismiss.v1';
  var deferred = null;          // beforeinstallprompt 事件
  var banner = null;

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
           window.navigator.standalone === true;
  }
  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
           (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function dismissedRecently() {
    try {
      var t = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return t && (Date.now() - t < 7 * 24 * 3600 * 1000);   // 7 天内不再提示
    } catch (e) { return false; }
  }
  function rememberDismiss() {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) {}
  }

  /* ---------- Service Worker ---------- */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' &&
        location.hostname !== '127.0.0.1') return;
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  }

  /* ---------- 提示条 ---------- */
  function build(text, actionLabel, onAction) {
    if (banner) return;
    banner = document.createElement('div');
    banner.id = 'pwaBanner';
    banner.style.cssText =
      'position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));' +
      'z-index:99999;background:#fff;border:1px solid #D8DBD6;border-radius:14px;' +
      'box-shadow:0 12px 34px rgba(8,20,35,.22);padding:12px 14px;' +
      'display:flex;align-items:center;gap:11px;' +
      'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",system-ui,sans-serif;' +
      'animation:pwaIn .22s ease both;max-width:520px;margin:0 auto';

    var st = document.createElement('style');
    st.textContent = '@keyframes pwaIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}';
    document.head.appendChild(st);

    var ic = document.createElement('img');
    ic.src = './icon-192.png';
    ic.style.cssText = 'width:42px;height:42px;border-radius:10px;flex:0 0 auto';
    banner.appendChild(ic);

    var body = document.createElement('div');
    body.style.cssText = 'flex:1;min-width:0';
    body.innerHTML =
      '<div style="font-size:13.5px;font-weight:800;color:#0F4C81;line-height:1.35">' +
        '添加到手机桌面</div>' +
      '<div style="font-size:11.5px;color:#6b7785;line-height:1.5;margin-top:2px">' +
        text + '</div>';
    banner.appendChild(body);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = actionLabel;
    btn.style.cssText =
      'flex:0 0 auto;font-family:inherit;font-size:12.5px;font-weight:700;cursor:pointer;' +
      'padding:9px 14px;border-radius:9px;border:none;background:#0F4C81;color:#fff';
    btn.onclick = onAction;
    banner.appendChild(btn);

    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.setAttribute('aria-label', '关闭');
    close.style.cssText =
      'flex:0 0 auto;width:28px;height:28px;border-radius:8px;border:1px solid #E4E7E2;' +
      'background:#F7F7F4;color:#8b98a5;font-size:12px;cursor:pointer;line-height:1';
    close.onclick = function () { hide(); rememberDismiss(); };
    banner.appendChild(close);

    document.body.appendChild(banner);
  }

  function hide() {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
  }

  /* ---------- 安装流程 ---------- */
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    if (isStandalone() || dismissedRecently()) return;
    setTimeout(function () {
      if (isStandalone() || dismissedRecently()) return;
      build('装到桌面后，像 App 一样一点就开，不用每次找网址。', '添加', function () {
        hide();
        if (!deferred) return;
        deferred.prompt();
        deferred.userChoice.then(function (r) {
          if (r && r.outcome === 'dismissed') rememberDismiss();
          deferred = null;
        }).catch(function () {});
      });
    }, 2600);
  });

  window.addEventListener('appinstalled', function () {
    hide();
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) {}
  });

  /* ---------- iOS Safari 没有安装事件，给操作指引 ---------- */
  function iosHint() {
    if (!isIOS() || isStandalone() || dismissedRecently()) return;
    setTimeout(function () {
      if (isStandalone() || dismissedRecently() || banner) return;
      build('点底部 <b>分享</b> 按钮，选择「添加到主屏幕」。', '知道了', function () {
        hide(); rememberDismiss();
      });
    }, 3200);
  }

  /* ---------- 启动 ---------- */
  function start() {
    registerSW();
    if (isStandalone()) return;
    iosHint();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
