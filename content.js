(() => {
  const DEFAULT_SETTINGS = {
    prefix: "doubao_",
    startNumber: 1,
    digits: 3,
    minSize: 400
  };

  const state = {
    urls: [],
    urlSet: new Set(),
    selected: new Set(),
    settings: { ...DEFAULT_SETTINGS },
    dirHandle: null,
    overlayOpen: false,
    refreshTimer: null
  };

  function normalizeUrl(url) {
    if (!url || typeof url !== "string") return "";
    try {
      const parsed = new URL(url);
      const watermarkParams = [
        "watermark",
        "watermark_size",
        "watermark_type",
        "watermark_position",
        "watermark_text",
        "watermark_text_size",
        "watermark_text_color",
        "watermark_transparency"
      ];
      watermarkParams.forEach((param) => parsed.searchParams.delete(param));
      return parsed.toString();
    } catch (error) {
      return url;
    }
  }

  function isNumber(value) {
    return Number.isFinite(value) && !Number.isNaN(value);
  }

  function getMinSize() {
    return isNumber(state.settings.minSize) ? state.settings.minSize : DEFAULT_SETTINGS.minSize;
  }

  function shouldKeepBySize(url) {
    const minSize = Math.max(0, getMinSize());
    if (!minSize) return Promise.resolve(true);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve(img.naturalWidth >= minSize && img.naturalHeight >= minSize);
      };
      img.onerror = () => resolve(true);
      img.src = url;
    });
  }

  async function addUrls(urls, source) {
    let added = false;
    await Promise.all(urls.map(async (url) => {
      const cleaned = normalizeUrl(url);
      if (!cleaned || state.urlSet.has(cleaned)) return;
      const keep = await shouldKeepBySize(cleaned);
      if (!keep) return;
      state.urlSet.add(cleaned);
      state.urls.push({ url: cleaned, source });
      added = true;
    }));
    return added;
  }

  async function collectDomImages() {
    const container = document.querySelector('div[data-testid="message-list"]');
    const scope = container || document;
    const images = Array.from(scope.querySelectorAll("img"));
    const urls = images
      .filter((img) => isElementVisible(img))
      .map((img) => img.currentSrc || img.src || img.dataset?.src || "")
      .filter((src) => src.startsWith("http"));
    return addUrls(urls, "dom");
  }

  function isElementVisible(element) {
    if (!element) return false;
    if (element.offsetParent === null) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = window.getComputedStyle(element);
    if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) {
      return false;
    }
    return true;
  }

  function resetCollectedImages() {
    state.urlSet.clear();
    state.urls = [];
    state.selected.clear();
    window.postMessage({ source: "dwbd", type: "reset" }, "*");
  }

  function injectPageScript() {
    if (!isExtensionActive()) return;
    if (document.getElementById("dwbd-inject")) return;
    const script = document.createElement("script");
    script.id = "dwbd-inject";
    script.src = chrome.runtime.getURL("page-inject.js");
    script.async = true;
    document.documentElement.appendChild(script);
  }

  function scheduleRefresh() {
    if (!state.overlayOpen) return;
    if (state.refreshTimer) window.clearTimeout(state.refreshTimer);
    state.refreshTimer = window.setTimeout(() => {
      collectDomImages().then((added) => {
        if (added) renderGallery();
      });
    }, 200);
  }

  function loadSettings() {
    if (!isExtensionActive()) return;
    chrome.storage.sync.get(["dwbdSettings"], (data) => {
      if (data.dwbdSettings) {
        state.settings = { ...DEFAULT_SETTINGS, ...data.dwbdSettings };
      }
      updateSettingsFields();
    });
  }

  function saveSettings() {
    if (!isExtensionActive()) return;
    chrome.storage.sync.set({ dwbdSettings: state.settings });
    updateSampleName();
  }

  function padNumber(num, digits) {
    const safeDigits = Math.max(1, Math.min(8, Number(digits) || 1));
    return String(num).padStart(safeDigits, "0");
  }

  function getSampleName() {
    const prefix = state.settings.prefix || "";
    const number = padNumber(state.settings.startNumber || 1, state.settings.digits || 3);
    return `${prefix}${number}.png`;
  }

  function createUI() {
    const fab = document.createElement("button");
    fab.className = "dwbd-fab";
    fab.textContent = "运行去水印下载";
    fab.addEventListener("click", () => {
      openPanel();
    });

    const backdrop = document.createElement("div");
    backdrop.className = "dwbd-backdrop";
    backdrop.addEventListener("click", closePanel);

    const panel = document.createElement("div");
    panel.className = "dwbd-panel";
    panel.innerHTML = `
      <div class="dwbd-header">
        <div class="dwbd-header-text">
          <div class="dwbd-title">豆包批量去水印下载</div>
          <div class="dwbd-subtitle">自动识别图片，支持批量下载与统一命名</div>
          <div class="dwbd-author">作者：橙家厨子　联系：tomography2308@163.com</div>
        </div>
        <button class="dwbd-close">关闭</button>
      </div>
      <div class="dwbd-body">
        <div class="dwbd-controls">
          <div class="dwbd-row dwbd-row-align">
            <div class="dwbd-dir" id="dwbd-dir">下载目录：未选择</div>
            <button class="dwbd-btn ghost" id="dwbd-pick-dir">选择下载目录</button>
          </div>
          <div>
            <label>文件前缀</label>
            <input type="text" id="dwbd-prefix" placeholder="doubao_" />
          </div>
          <div class="dwbd-row">
            <div>
              <label>起始序号</label>
              <input type="number" id="dwbd-start" min="0" />
            </div>
            <div>
              <label>位数</label>
              <input type="number" id="dwbd-digits" min="1" max="8" />
            </div>
          </div>
          <div class="dwbd-footer">
            <span>示例文件名：</span>
            <strong id="dwbd-sample"></strong>
          </div>
          <div>
            <label>过滤图片的最小尺寸 (px)</label>
            <input type="number" id="dwbd-minsize" min="0" />
          </div>
          <div class="dwbd-actions">
            <button class="dwbd-btn ghost" id="dwbd-refresh">刷新图片</button>
            <button class="dwbd-btn ghost" id="dwbd-select-all">全选</button>
            <button class="dwbd-btn ghost" id="dwbd-clear">取消</button>
          </div>
          <div class="dwbd-actions dwbd-actions-center">
            <button class="dwbd-btn orange" id="dwbd-download">下载已选</button>
          </div>
        </div>
        <div class="dwbd-gallery">
          <div class="dwbd-gallery-header">
            <span id="dwbd-count">已识别 0 张</span>
            <span id="dwbd-selected">已选 0 张</span>
          </div>
          <div class="dwbd-grid" id="dwbd-grid"></div>
        </div>
      </div>
    `;

    const progress = document.createElement("div");
    progress.className = "dwbd-progress";
    progress.innerHTML = `
      <div class="dwbd-progress-card">
        <div class="dwbd-progress-spinner"></div>
        <div id="dwbd-progress-text">准备下载...</div>
      </div>
    `;

    document.body.appendChild(fab);
    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    document.body.appendChild(progress);

    panel.querySelector(".dwbd-close").addEventListener("click", closePanel);
    panel.querySelector("#dwbd-refresh").addEventListener("click", () => {
      resetCollectedImages();
      collectDomImages().then((added) => {
        if (added) renderGallery();
      });
    });
    panel.querySelector("#dwbd-select-all").addEventListener("click", () => {
      state.urls.forEach((item) => state.selected.add(item.url));
      renderGallery();
    });
    panel.querySelector("#dwbd-clear").addEventListener("click", () => {
      state.selected.clear();
      renderGallery();
    });
    panel.querySelector("#dwbd-pick-dir").addEventListener("click", async () => {
      await pickDirectory();
      updateDirLabel();
    });
    panel.querySelector("#dwbd-download").addEventListener("click", handleDownload);

    panel.querySelector("#dwbd-prefix").addEventListener("input", (event) => {
      state.settings.prefix = event.target.value;
      saveSettings();
    });
    panel.querySelector("#dwbd-start").addEventListener("input", (event) => {
      state.settings.startNumber = Number(event.target.value || 0);
      saveSettings();
    });
    panel.querySelector("#dwbd-digits").addEventListener("input", (event) => {
      state.settings.digits = Number(event.target.value || 1);
      saveSettings();
    });
    panel.querySelector("#dwbd-minsize").addEventListener("input", (event) => {
      state.settings.minSize = Number(event.target.value || 0);
      saveSettings();
      resetCollectedImages();
      collectDomImages().then(() => renderGallery());
    });
  }

  function updateSettingsFields() {
    const prefix = document.getElementById("dwbd-prefix");
    if (!prefix) return;
    prefix.value = state.settings.prefix || "";
    document.getElementById("dwbd-start").value = state.settings.startNumber;
    document.getElementById("dwbd-digits").value = state.settings.digits;
    document.getElementById("dwbd-minsize").value = state.settings.minSize ?? DEFAULT_SETTINGS.minSize;
    updateSampleName();
  }

  function updateSampleName() {
    const sample = document.getElementById("dwbd-sample");
    if (sample) sample.textContent = getSampleName();
  }

  function updateDirLabel() {
    const label = document.getElementById("dwbd-dir");
    if (!label) return;
    if (state.dirHandle && state.dirHandle.name) {
      label.textContent = `下载目录：${state.dirHandle.name}`;
    } else {
      label.textContent = "下载目录：未选择";
    }
  }

  function renderGallery() {
    const grid = document.getElementById("dwbd-grid");
    const count = document.getElementById("dwbd-count");
    const selected = document.getElementById("dwbd-selected");
    if (!grid) return;

    grid.innerHTML = "";
    state.urls.forEach((item, index) => {
      const card = document.createElement("div");
      card.className = "dwbd-card";
      if (state.selected.has(item.url)) card.classList.add("selected");
      card.style.animationDelay = `${Math.min(index * 20, 240)}ms`;

      const img = document.createElement("img");
      img.src = item.url;
      img.loading = "lazy";

      const check = document.createElement("div");
      check.className = "dwbd-check";
      check.textContent = "已选";

      card.appendChild(img);
      card.appendChild(check);
      card.addEventListener("click", () => {
        if (state.selected.has(item.url)) {
          state.selected.delete(item.url);
        } else {
          state.selected.add(item.url);
        }
        renderGallery();
      });
      grid.appendChild(card);
    });

    if (count) count.textContent = `已识别 ${state.urls.length} 张`;
    if (selected) selected.textContent = `已选 ${state.selected.size} 张`;
  }

  function openPanel() {
    state.overlayOpen = true;
    document.querySelector(".dwbd-backdrop").classList.add("show");
    document.querySelector(".dwbd-panel").classList.add("show");
    collectDomImages().then(() => renderGallery());
  }

  function closePanel() {
    state.overlayOpen = false;
    document.querySelector(".dwbd-backdrop").classList.remove("show");
    document.querySelector(".dwbd-panel").classList.remove("show");
  }

  function setProgress(visible, text) {
    const overlay = document.querySelector(".dwbd-progress");
    if (!overlay) return;
    overlay.classList.toggle("show", visible);
    const label = document.getElementById("dwbd-progress-text");
    if (label && text) label.textContent = text;
  }

  function isExtensionActive() {
    return typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id;
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("dwbd-storage", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("handles");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveHandle(handle) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readwrite");
      tx.objectStore("handles").put(handle, "downloadDir");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function loadHandle() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readonly");
      const request = tx.objectStore("handles").get("downloadDir");
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async function verifyPermission(handle, write) {
    const options = { mode: write ? "readwrite" : "read" };
    if ((await handle.queryPermission(options)) === "granted") return true;
    if ((await handle.requestPermission(options)) === "granted") return true;
    return false;
  }

  async function pickDirectory() {
    if (!window.showDirectoryPicker) {
      alert("当前浏览器不支持目录选择器，请升级到最新版 Chrome/Edge。");
      return null;
    }
    try {
      const handle = await window.showDirectoryPicker();
      state.dirHandle = handle;
      await saveHandle(handle);
      return handle;
    } catch (error) {
      return null;
    }
  }


  function buildFilenameForDownload(index, url) {
    const prefix = (state.settings.prefix || "").trim();
    const startNumber = Number.isFinite(state.settings.startNumber)
      ? state.settings.startNumber
      : DEFAULT_SETTINGS.startNumber;
    const digits = Number.isFinite(state.settings.digits)
      ? state.settings.digits
      : DEFAULT_SETTINGS.digits;
    const number = padNumber(startNumber + index, digits);
    const extMatch = url.match(/\.([a-zA-Z0-9]{2,5})(?:$|[?#])/);
    const ext = extMatch ? extMatch[1].toLowerCase() : "png";
    return `${prefix}${number}.${ext}`;
  }

  async function handleDownload() {
    if (state.selected.size === 0) return;

    const urls = state.urls
      .map((item) => item.url)
      .filter((url) => state.selected.has(url));

    if (!state.dirHandle) {
      state.dirHandle = await loadHandle();
    }

    if (!state.dirHandle || !(await verifyPermission(state.dirHandle, true))) {
      const picked = await pickDirectory();
      if (!picked || !(await verifyPermission(picked, true))) {
        alert("需要选择下载目录才能继续。\n后续会复用该目录，无需重复选择。");
        return;
      }
      state.dirHandle = picked;
    }

    updateDirLabel();
    setProgress(true, `正在下载 ${urls.length} 张图片...`);

    let failed = 0;
    for (let i = 0; i < urls.length; i += 1) {
      const url = urls[i];
      const filename = buildFilenameForDownload(i, url);
      try {
        const response = await fetch(url, { credentials: "omit", mode: "cors" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        const fileHandle = await state.dirHandle.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
      } catch (error) {
        failed += 1;
      }
      setProgress(true, `正在下载 ${i + 1}/${urls.length}...`);
    }

    setProgress(false);
    const message = failed > 0 ? `完成下载，但有 ${failed} 张失败` : "下载完成";
    setTimeout(() => {
      alert(message);
    }, 50);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (!event.data || event.data.source !== "dwbd" || event.data.type !== "images") return;
    if (!Array.isArray(event.data.urls)) return;

    addUrls(event.data.urls, "api").then((added) => {
      if (added && state.overlayOpen) renderGallery();
    });
  });

  function initObserver() {
    const observer = new MutationObserver(() => {
      if (!state.overlayOpen) return;
      scheduleRefresh();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function init() {
    injectPageScript();
    createUI();
    loadSettings();
    loadHandle().then((handle) => {
      state.dirHandle = handle;
      updateDirLabel();
    });
    collectDomImages();
    initObserver();
    watchLocationChanges();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  function watchLocationChanges() {
    let lastUrl = location.href;
    const handleChange = () => {
      if (location.href === lastUrl) return;
      lastUrl = location.href;
      resetCollectedImages();
      collectDomImages().then(() => renderGallery());
    };

    const wrapHistory = (method) => {
      const original = history[method];
      history[method] = function (...args) {
        const result = original.apply(this, args);
        handleChange();
        return result;
      };
    };

    wrapHistory("pushState");
    wrapHistory("replaceState");
    window.addEventListener("popstate", handleChange);
  }
})();
