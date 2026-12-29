/* 即时导航滚动和首页弹窗。二维码只在对应面板首次打开时请求。 */

/* ===== 站点根路径 =====
   支持部署在子路径下（例如 GitHub Pages 项目站点 /ujn-guide/）。
   本文件由模板以 <script src="<站点根>/javascripts/ujn-ui.js"> 引入，
   因此从脚本自身的地址反推站点根，加载时固定下来；
   即使 navigation.instant 之后页面深度变了，资源地址也不会错。 */
var UJN_SITE_ROOT = (function () {
  try {
    var self = document.currentScript && document.currentScript.src;
    if (!self) return "/";
    // 脚本位于 <站点根>/javascripts/ujn-ui.js，上一级就是站点根
    return new URL("../", self).pathname;
  } catch (error) {
    return "/";
  }
})();

document.addEventListener("DOMContentLoaded", function () {
  var usingCopy = false;
  // 某些浏览器的隐私设置会让读取 serviceWorker 本身抛出 SecurityError。
  var worker;
  try { worker = navigator.serviceWorker; } catch { /* 其余入口照常使用 */ }
  function tellWorker(message) {
    try { worker?.controller?.postMessage(message); } catch { /* 控制器可能刚刚被移除 */ }
  }
  function connectivity() {
    var hint = document.querySelector(".ujn-connectivity");
    if (!hint) return;
    hint.hidden = navigator.onLine !== false && !usingCopy;
    hint.textContent = navigator.onLine === false ? "当前离线 · 查看离线包" : "正在使用离线副本 · 检查更新";
  }
  connectivity();
  window.addEventListener("online", function () {
    usingCopy = false;
    connectivity();
    tellWorker("ujn-online");
  });
  window.addEventListener("offline", connectivity);
  if (worker) {
    worker.addEventListener("message", function (event) {
      if (event.source !== worker.controller || event.data?.type !== "ujn-cache-status") return;
      usingCopy = Boolean(event.data.active);
      connectivity();
    });
    tellWorker("ujn-cache-status");
  }

  /* ===== 修复 navigation.instant 滚动位置问题 ===== */
  if (typeof document$ !== "undefined") {
    var visiblePath = location.pathname;
    var destination;
    // 换页期间，主题可能根据旧页面的滚动位置改写新网址的锚点和历史坐标。
    // 保留导航开始时的目标，等新正文加载完再定位。
    window.addEventListener("popstate", function (event) {
      destination = location.pathname !== visiblePath
        ? { path: location.pathname, hash: location.hash, offset: event.state?.y }
        : null;
    }, true);
    // 普通站内链接走 pushState，不一定触发 popstate。没有锚点也是明确的导航目标。
    window.location$?.subscribe(function (url) {
      if (url.pathname !== visiblePath && destination?.path !== url.pathname) {
        destination = { path: url.pathname, hash: url.hash };
      } else if (url.pathname === visiblePath) {
        // 同页链接也可能只经 pushState 更新，浏览器不会为它触发 hashchange。
        queueMicrotask(function () {
          if (location.pathname === visiblePath) window.dispatchEvent(new Event("ujn-fragment"));
        });
      }
    });
    var unlock;
    function positionPage(path, hash, offset) {
      // 在异步检索组件读取筛选项之前，旧目录可能已把 #colleges 改写为某个标题。
      // 先把本次入口交给新正文，滚动解锁、地址栏复位的时机不再决定打开哪个分类。
      var finder = document.querySelector("[data-ujn-finder]");
      if (finder && !finder.dataset.ready) finder.dataset.finderFragment = hash;
      // 专业查询由页面控件消费一次。不要在控件清除查询后把它写回网址或覆盖其定位。
      if (hash.startsWith("#find=") && document.querySelector("[data-program-search], [data-transfer-finder]")) {
        if (hash !== location.hash) history.replaceState(history.state, "", hash);
        return;
      }
      function scroll() {
        if (location.pathname !== path) return;
        if (hash !== location.hash) {
          var url = new URL(location.href);
          url.hash = hash;
          history.replaceState(history.state, "", url);
        }
        if (typeof offset === "number") {
          window.scrollTo(0, offset);
          return;
        }
        if (/^#date-\d{4}-\d{2}-\d{2}$/.test(hash) && document.querySelector("[data-week-view]")) {
          // 缓存命中时校历可能先完成挂载。等导航解锁后定位，不再让主题滚到页首。
          if (document.querySelector("[data-week-view][data-campus-component]")) {
            window.dispatchEvent(new Event("ujn-fragment"));
          }
          return;
        }
        if (hash.startsWith("#find=") && document.querySelector("[data-club-finder]")) {
          // 弹层解除滚动锁定后再让社团检索器定位结果，弱网时也能回到原汇总入口。
          var ready = document.querySelector("[data-club-finder][data-campus-component]");
          if (ready) window.dispatchEvent(new Event("ujn-fragment"));
          else document.getElementById("directory")?.scrollIntoView();
          return;
        }
        var id = hash.slice(1);
        try { id = decodeURIComponent(id); } catch (error) { /* 保留原始片段 */ }
        var anchor = id && document.getElementById(id);
        if (anchor) {
          anchor.scrollIntoView();
          // 长文换用阅读字体后，前面数百段的行数变化可能让标题偏移一整屏。
          // 只在当前标题仍有效且读者没有滚动时校正。原生滚动锚定成功则无需处理。
          var styles = anchor.closest(".ujn-page")?.parentElement?.querySelectorAll('link[rel="stylesheet"]');
          var pending = Array.from(styles || []).filter(function (style) { return !style.sheet; });
          if (document.fonts?.status === "loading" || pending.length) {
            var y = window.scrollY;
            var top = anchor.getBoundingClientRect().top;
            function align() {
              // Firefox 完成原生片段定位时，可能再把子像素坐标舍入一像素。
              if (anchor.isConnected && location.pathname === path && location.hash === hash &&
                  Math.abs(window.scrollY - y) <= 2 && !document.body.hasAttribute("data-md-scrolllock") &&
                  Math.abs(anchor.getBoundingClientRect().top - top) > 2) {
                anchor.scrollIntoView();
                y = window.scrollY;
              }
            }
            if (document.fonts?.status === "loading") document.fonts.ready.then(align);
            pending.forEach(function (style) {
              style.addEventListener("load", align, { once: true });
            });
          }
        } else {
          window.scrollTo(0, 0);
        }
      }
      // 移动端全屏搜索会暂时固定 body。等主题解除锁定并恢复旧坐标后
      // 再定位新页面，不依赖动画时长、设备速度或网络延迟。
      unlock?.disconnect();
      if (document.body.hasAttribute("data-md-scrolllock")) {
        unlock = new MutationObserver(function () {
          if (document.body.hasAttribute("data-md-scrolllock")) return;
          unlock.disconnect();
          scroll();
        });
        unlock.observe(document.body, { attributes: true, attributeFilter: ["data-md-scrolllock"] });
      } else {
        setTimeout(scroll, 0);
      }
    }
    document$.subscribe(function () {
      // 返回时优先使用历史坐标，避免跳到自动跟踪的章节开头。
      var path = location.pathname;
      var target = destination?.path === path ? destination : null;
      destination = null;
      visiblePath = path;
      positionPage(path, target?.hash ?? location.hash, target?.offset);
    });
    window.addEventListener("hashchange", function () {
      if (location.pathname === visiblePath && location.hash && document.body.hasAttribute("data-md-scrolllock")) {
        positionPage(visiblePath, location.hash);
      }
    });
  }

  // ==================== 弹窗创建（仅执行一次）====================
  var MODALS_CREATED = false;
  var openDonateModal;
  var closeDonateModal;
  var openFleaModal;
  var closeFleaModal;

  function createModals() {
    if (MODALS_CREATED) return;
    MODALS_CREATED = true;

    /* 赞助弹窗 */
    var overlay = document.createElement("dialog");
    overlay.id = "donate-modal-overlay";
    overlay.className = "ujn-overlay donate-overlay";
    overlay.setAttribute("aria-labelledby", "donate-title");
    closeDonateModal = function () {
      overlay.classList.remove("donate-overlay--open");
      if (overlay.open) overlay.close();
    };
    overlay.addEventListener("close", closeDonateModal);
    overlay.addEventListener("keydown", function (e) { e.stopPropagation(); });
    overlay.onclick = function (e) {
      if (e.target === overlay) closeDonateModal();
    };

    var card = document.createElement("div");
    card.className = "ujn-modal donate-card";

    var closeBtn = document.createElement("button");
    closeBtn.className = "donate-close";
    closeBtn.textContent = "\u2715";
    closeBtn.title = "关闭";
    closeBtn.setAttribute("aria-label", "关闭赞助窗口");
    closeBtn.onclick = closeDonateModal;
    card.appendChild(closeBtn);

    var title = document.createElement("div");
    title.id = "donate-title";
    title.className = "donate-title";
    title.textContent = "\u2615 \u8BF7\u7AD9\u957F\u559D\u676F\u5976\u8336";
    card.appendChild(title);

    var desc = document.createElement("div");
    desc.className = "donate-desc";
    desc.innerHTML = "\u611F\u8C22\u4F60\u4F7F\u7528\u672C\u6307\u5357 \uD83D\uDC4F<br>\u5982\u679C\u672C\u7AD9\u5BF9\u4F60\u6709\u6240\u5E2E\u52A9<br>\u53EF\u4EE5\u652F\u6301\u4E00\u4E0B\u7AD9\u957F \u2764\uFE0F";
    card.appendChild(desc);

    var img = document.createElement("img");
    img.className = "donate-qrcode";
    openDonateModal = function () {
      if (!img.hasAttribute("src")) img.src = UJN_SITE_ROOT + "assets/images/收款码/收款码.webp";
      overlay.classList.add("donate-overlay--open");
      if (!overlay.open) overlay.showModal?.();
    };
    img.alt = "\u6536\u6B3E\u7801";
    card.appendChild(img);

    var tip = document.createElement("div");
    tip.className = "donate-tip";
    tip.textContent = "\u626B\u7801\u540E\u8BF7\u5907\u6CE8\u300C\u6821\u56ED\u901A\u300D\uFF0C\u4E07\u5206\u611F\u8C22\uFF01";
    card.appendChild(tip);

    overlay.appendChild(card);
    document.body.appendChild(overlay);

    /* One QR at a time, with a fixed header and a scrollable body on small screens. */
    var fleaOverlay = document.createElement("div");
    fleaOverlay.id = "flea-modal-overlay";
    fleaOverlay.className = "ujn-overlay flea-overlay";
    var fleaCard = document.createElement("div");
    fleaCard.className = "ujn-modal flea-card";
    fleaCard.setAttribute("role", "dialog");
    fleaCard.setAttribute("aria-modal", "true");
    fleaCard.setAttribute("aria-labelledby", "flea-title");
    fleaCard.setAttribute("aria-describedby", "flea-description");
    fleaCard.innerHTML = `
      <header class="flea-header" role="presentation">
        <div><h2 id="flea-title">校园跳蚤市场</h2><p id="flea-description">选择常用平台，加入校园闲置交流。</p></div>
        <button type="button" class="flea-close" aria-label="关闭跳蚤市场" title="关闭">×</button>
      </header>
      <div class="flea-tabs" role="tablist" aria-label="加入平台">
        <button type="button" id="flea-tab-wechat" role="tab" aria-controls="flea-panel-wechat" aria-selected="true" tabindex="0">微信 · 腾讯频道</button>
        <button type="button" id="flea-tab-qq" role="tab" aria-controls="flea-panel-qq" aria-selected="false" tabindex="-1">QQ 频道</button>
      </div>
      <div class="flea-body">
        <section id="flea-panel-wechat" class="flea-panel" role="tabpanel" aria-labelledby="flea-tab-wechat" tabindex="0">
          <div class="flea-qr-frame"><img alt="微信腾讯频道二维码" draggable="false"></div>
          <p class="flea-caption">用微信扫一扫，或长按保存二维码后识别。</p>
        </section>
        <section id="flea-panel-qq" class="flea-panel" role="tabpanel" aria-labelledby="flea-tab-qq" tabindex="0" hidden>
          <div class="flea-qr-frame"><img alt="QQ频道二维码" draggable="false"></div>
          <a class="flea-join" href="https://pd.qq.com/s/a41e8nsi6?b=5" target="_blank" rel="noopener noreferrer">打开 QQ 频道 ↗</a>
        </section>
      </div>
      <p class="flea-tip">闲置流转，让校园生活轻一点。</p>`;
    var images = fleaCard.querySelectorAll(".flea-qr-frame img");
    var codes = ["跳蚤市场-微信小程序版.webp", "跳蚤市场-QQ频道.webp"];
    var tabs = Array.prototype.slice.call(fleaCard.querySelectorAll('[role="tab"]'));
    var panels = Array.prototype.slice.call(fleaCard.querySelectorAll('[role="tabpanel"]'));
    var fleaClose = fleaCard.querySelector(".flea-close");
    var opener = null;
    var previousOverflow = "";
    function selectPlatform(index, focus) {
      if (!images[index].hasAttribute("src")) {
        images[index].src = UJN_SITE_ROOT + "assets/images/跳蚤市场/" + codes[index];
      }
      tabs.forEach(function (tab, i) {
        tab.setAttribute("aria-selected", String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
        panels[i].hidden = i !== index;
      });
      fleaCard.querySelector(".flea-body").scrollTop = 0;
      if (focus) tabs[index].focus();
    }
    tabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () { selectPlatform(index, true); });
      tab.addEventListener("keydown", function (event) {
        var target;
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") target = 1 - index;
        else if (event.key === "Home") target = 0;
        else if (event.key === "End") target = 1;
        else return;
        event.preventDefault();
        selectPlatform(target, true);
      });
    });
    closeFleaModal = function () {
      if (!fleaOverlay.classList.contains("flea-overlay--open")) return;
      fleaOverlay.classList.remove("flea-overlay--open");
      document.body.style.overflow = previousOverflow;
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
    openFleaModal = function () {
      if (fleaOverlay.classList.contains("flea-overlay--open")) return;
      opener = document.activeElement;
      previousOverflow = document.body.style.overflow;
      selectPlatform(0, false);
      document.body.style.overflow = "hidden";
      fleaOverlay.classList.add("flea-overlay--open");
      fleaClose.focus({ preventScroll: true });
    };
    fleaClose.addEventListener("click", closeFleaModal);
    fleaOverlay.addEventListener("click", function (event) {
      if (event.target === fleaOverlay) closeFleaModal();
    });
    fleaOverlay.addEventListener("keydown", function (event) {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); closeFleaModal(); return; }
      if (event.key !== "Tab") return;
      var focusable = Array.prototype.slice.call(fleaCard.querySelectorAll('button, a[href], [tabindex="0"]')).filter(function (node) {
        return node.tabIndex >= 0 && !node.closest('[hidden]');
      });
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    fleaOverlay.appendChild(fleaCard);
    document.body.appendChild(fleaOverlay);
  }

/** 打开首页卡片对应的弹窗：任何带 data-ujn-modal 的元素都能触发。 */
function openModalByName(name) {
  if (name !== "flea" && name !== "donate") return false;
  createModals();
  if (name === "flea") openFleaModal();
  else openDonateModal();
  return true;
}

function onModalTriggerClick(event) {
  var trigger = event.target && event.target.closest ? event.target.closest("[data-ujn-modal]") : null;
  if (!trigger) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (typeof event.button === "number" && event.button !== 0) return;
  if (openModalByName(trigger.getAttribute("data-ujn-modal"))) {
    event.preventDefault();
  }
}

// 用事件代理处理即时导航后的新入口，首次点击时才创建弹窗。
document.addEventListener("click", onModalTriggerClick);

// 即时导航后关闭弹窗，释放滚动锁。
if (typeof document$ !== "undefined") {
  document$.subscribe(function () {
    if (closeFleaModal) closeFleaModal();
    if (closeDonateModal) closeDonateModal();
  });
}
});
