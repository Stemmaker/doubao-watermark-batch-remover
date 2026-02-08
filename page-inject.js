(() => {
  if (window.__dwbdInjected) return;
  window.__dwbdInjected = true;

  function findAllKeysInJson(obj, key) {
    const results = [];
    function search(current) {
      if (current && typeof current === "object") {
        if (!Array.isArray(current) && Object.prototype.hasOwnProperty.call(current, key)) {
          results.push(current[key]);
        }
        const items = Array.isArray(current) ? current : Object.values(current);
        for (const item of items) {
          search(item);
        }
      }
    }
    search(obj);
    return results;
  }

  function emitImages(urls) {
    window.postMessage(
      {
        source: "dwbd",
        type: "images",
        urls
      },
      "*"
    );
  }

  const prevUrls = new Set();
  const originalParse = JSON.parse;

  JSON.parse = function (data, reviver) {
    const parsed = originalParse(data, reviver);
    try {
      if (typeof data === "string" && data.includes("creations")) {
        const creations = findAllKeysInJson(parsed, "creations");
        if (creations.length > 0) {
          const images = [];
          creations.forEach((creation) => {
            if (!Array.isArray(creation)) return;
            creation.forEach((item) => {
              const rawUrl = item?.image?.image_ori_raw?.url;
              if (rawUrl) {
                if (item.image?.image_ori) item.image.image_ori.url = rawUrl;
                if (item.image?.image_preview) item.image.image_preview.url = rawUrl;
                if (item.image?.image_thumb) item.image.image_thumb.url = rawUrl;
                if (!prevUrls.has(rawUrl)) images.push(rawUrl);
              }
            });
          });
          if (images.length > 0) {
            images.forEach((url) => prevUrls.add(url));
            emitImages(images);
          }
        }
      }
    } catch (error) {
      // Swallow errors to avoid breaking the host app.
    }
    return parsed;
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (!event.data || event.data.source !== "dwbd" || event.data.type !== "reset") return;
    prevUrls.clear();
  });
})();
