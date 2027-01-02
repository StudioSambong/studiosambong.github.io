(() => {
  const STORAGE_KEY = "ssb_site_ctx_v1";

  function readStorage() {
    try {
      const raw = window.sessionStorage ? window.sessionStorage.getItem(STORAGE_KEY) : null;
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function writeStorage(ctx) {
    try {
      if (!window.sessionStorage) return;
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          from: ctx.from || "",
          tab: ctx.tab || "",
          rating: ctx.ratingRaw || "",
          lang: ctx.lang || ""
        })
      );
    } catch (_) {
      // Ignore storage quota or privacy-mode errors.
    }
  }

  function normalizeLang(input) {
    const v = String(input || "").trim().toLowerCase().replace(/_/g, "-");
    if (!v) return null;
    if (v.startsWith("ja") || v === "jp") return "ja";
    if (v.startsWith("zh")) return "zh-TW";
    if (v.startsWith("de")) return "de";
    if (v.startsWith("fr")) return "fr";
    if (v.startsWith("es")) return "es";
    if (v.startsWith("pt")) return "pt-BR";
    if (v.startsWith("id") || v.startsWith("in") || v.startsWith("vi")) return "en";
    if (v.startsWith("en")) return "en";
    if (v.startsWith("ko")) return "ko";
    return null;
  }

  function normalizeTab(input) {
    const v = String(input || "").trim().toLowerCase();
    if (v === "apps" || v === "utils") return "apps";
    if (v === "games") return "games";
    return "";
  }

  function safeSlug(input) {
    return String(input || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "");
  }

  function normalizeRating(input) {
    const v = String(input || "").trim().toLowerCase();
    if (!v) return null;
    if (v === "all" || v === "0") {
      return { maxRating: 0, ratingLocked: true, raw: "0" };
    }
    if (v === "12") {
      return { maxRating: 12, ratingLocked: true, raw: "12" };
    }
    if (v === "15") {
      return { maxRating: 15, ratingLocked: true, raw: "15" };
    }
    if (v === "18") {
      return { maxRating: 18, ratingLocked: false, raw: "18" };
    }
    return null;
  }

  function initContext(search) {
    const params = new URLSearchParams(
      typeof search === "string" ? search : window.location.search
    );
    const stored = readStorage();

    const urlFrom = safeSlug(params.get("from") || params.get("src"));
    const storedFrom = safeSlug(stored.from);
    const from = urlFrom || storedFrom || "";

    const urlRating = normalizeRating(params.get("rating"));
    const storedRating = normalizeRating(stored.rating);
    const effectiveRating = urlRating || storedRating;

    const urlTab = normalizeTab(params.get("tab"));
    const storedTab = normalizeTab(stored.tab);
    const tab = urlTab || storedTab || "";

    const urlLang = normalizeLang(params.get("lang"));
    const storedLang = normalizeLang(stored.lang);
    const lang = urlLang || storedLang || normalizeLang(navigator.language) || "ko";

    const ctx = {
      from,
      tab,
      ratingRaw: effectiveRating ? effectiveRating.raw : "",
      maxRating: effectiveRating ? effectiveRating.maxRating : 12,
      ratingLocked: effectiveRating ? effectiveRating.ratingLocked : false,
      lang
    };

    if (ctx.from || ctx.ratingRaw || Object.keys(stored).length > 0) {
      writeStorage(ctx);
    }
    return ctx;
  }

  function saveContext(ctx) {
    if (!ctx) return;
    if (ctx.from || ctx.ratingRaw || Object.keys(readStorage()).length > 0 || ctx.tab || ctx.lang) {
      writeStorage(ctx);
    }
  }

  function buildUrl(targetPath, ctx, overrides) {
    const raw = String(targetPath || "");
    if (
      !raw ||
      raw.startsWith("mailto:") ||
      raw.startsWith("tel:") ||
      raw.startsWith("http://") ||
      raw.startsWith("https://") ||
      raw.startsWith("#") ||
      raw.endsWith("app-ads.txt")
    ) {
      return raw;
    }

    const hashIdx = raw.indexOf("#");
    const basePart = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
    const hashPart = hashIdx >= 0 ? raw.slice(hashIdx) : "";
    const qIdx = basePart.indexOf("?");
    const pathname = qIdx >= 0 ? basePart.slice(0, qIdx) : basePart;
    const merged = {
      from: ctx && ctx.from ? ctx.from : "",
      rating: ctx && ctx.ratingRaw ? ctx.ratingRaw : "",
      tab: ctx && ctx.tab ? ctx.tab : "",
      lang: ctx && ctx.lang ? ctx.lang : "",
      ...(overrides || {})
    };

    const qs = new URLSearchParams();
    if (merged.from) qs.set("from", merged.from);
    if (merged.rating) qs.set("rating", merged.rating);
    if (merged.tab) qs.set("tab", merged.tab);
    if (merged.lang) qs.set("lang", merged.lang);
    const queryStr = qs.toString();
    return `${pathname}${queryStr ? "?" + queryStr : ""}${hashPart}`;
  }

  let catalogPromise = null;
  function loadCatalog() {
    if (!catalogPromise) {
      catalogPromise = fetch("./lineup.json", { cache: "no-store" }).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      });
    }
    return catalogPromise;
  }

  function findItem(catalog, slug) {
    const target = safeSlug(slug);
    if (!target || !catalog) return null;
    const all = [...(catalog.games || []), ...(catalog.apps || []), ...(catalog.hiddenSources || [])];
    return all.find((item) => safeSlug(item.slug) === target) || null;
  }

  function pickText(obj, lang) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return obj[lang] || obj.ko || obj.en || "";
  }

  function isContextTargetHref(href) {
    if (!href) return false;
    const clean = href.split("#")[0].split("?")[0];
    return (
      clean === "./index.html" ||
      clean === "index.html" ||
      clean === "./lineup.html" ||
      clean === "lineup.html" ||
      clean === "./terms.html" ||
      clean === "terms.html" ||
      clean === "./privacy.html" ||
      clean === "privacy.html" ||
      clean === "./delete-account.html" ||
      clean === "delete-account.html" ||
      /^\.?\/?probabilities(-[a-z0-9_-]+)?\.html$/i.test(clean)
    );
  }

  function rewriteInternalLinks(ctx, item) {
    const links = document.querySelectorAll("a[href]");
    links.forEach((a) => {
      const orig = a.getAttribute("data-orig-href") || a.getAttribute("href");
      if (!orig) return;
      if (!a.getAttribute("data-orig-href")) {
        a.setAttribute("data-orig-href", orig);
      }
      if (!isContextTargetHref(orig)) return;
      let target = orig;
      if (
        item &&
        item.support &&
        item.support.probabilitiesUrl &&
        /^\.?\/?probabilities\.html$/i.test(orig.split("#")[0].split("?")[0])
      ) {
        target = item.support.probabilitiesUrl;
      }
      a.setAttribute("href", buildUrl(target, ctx));
    });
  }

  function applySubpageContext(options) {
    const opts = options || {};
    const ctx = initContext();
    rewriteInternalLinks(ctx, null);

    return loadCatalog()
      .then((catalog) => {
        const item = findItem(catalog, ctx.from);
        if (!item) return { ctx, item: null };

        if (!ctx.tab && item.category) {
          ctx.tab = normalizeTab(item.category);
        }
        if (!ctx.ratingRaw && typeof item.minRating === "number") {
          const r = normalizeRating(String(item.minRating));
          if (r) {
            ctx.ratingRaw = r.raw;
            ctx.maxRating = r.maxRating;
            ctx.ratingLocked = r.ratingLocked;
          }
        }
        saveContext(ctx);
        rewriteInternalLinks(ctx, item);

        const support = item.support || {};
        const probNavs = document.querySelectorAll('nav a[href*="probabilities"]');
        probNavs.forEach((el) => {
          if (opts.page !== "probabilities" && support.hasProbabilities !== true) {
            el.hidden = true;
            el.style.display = "none";
          }
        });

        const delNavs = document.querySelectorAll('nav a[href*="delete-account"]');
        delNavs.forEach((el) => {
          if (opts.page !== "delete-account" && support.hasCloudAccount === false) {
            el.hidden = true;
            el.style.display = "none";
          }
        });

        const scopeEls = document.querySelectorAll("#scopeTarget, [data-scope-target]");
        scopeEls.forEach((scopeEl) => {
          const targetLang = scopeEl.getAttribute("data-scope-lang") || ctx.lang;
          const title = pickText(item.title, targetLang) || item.slug;
          const commonSuffix =
            targetLang === "en"
              ? "StudioSambong Common Policy"
              : targetLang === "ja"
                ? "StudioSambong 共通ポリシー"
                : targetLang === "zh-TW"
                  ? "StudioSambong 共通規範"
                  : targetLang === "de"
                    ? "StudioSambong Allgemeine Richtlinie"
                    : targetLang === "fr"
                      ? "Politique commune StudioSambong"
                      : targetLang === "es"
                        ? "Política común de StudioSambong"
                        : targetLang === "pt-BR"
                          ? "Política comum do StudioSambong"
                          : "삼봉스튜디오 공통 정책";
          scopeEl.textContent = `${title} (${item.packageId}) · ${commonSuffix}`;
        });

        const deleteEmailCta = document.getElementById("deleteEmailCta");
        if (deleteEmailCta) {
          const enTitle = pickText(item.title, "en") || item.slug;
          const subject = `[StudioSambong] Account & Cloud Data Deletion Request`;
          const body = `App/Game Title: ${enTitle} (${item.packageId})\nLinked Google Email or UID: \nRequest: Please permanently delete my Firebase account and Cloud Firestore data.`;
          deleteEmailCta.href = `mailto:official@studiosambong.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        }

        return { ctx, item };
      })
      .catch(() => ({ ctx, item: null }));
  }

  window.StudioSambongSite = {
    STORAGE_KEY,
    normalizeLang,
    normalizeTab,
    normalizeRating,
    safeSlug,
    initContext,
    saveContext,
    buildUrl,
    loadCatalog,
    findItem,
    pickText,
    applySubpageContext
  };
})();
