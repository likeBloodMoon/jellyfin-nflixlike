/* =====================================================================
   NFlixLike — optional JavaScript enhancement
   Not required: every skin works with CSS alone.
   Load with a JS-injection plugin (e.g. "JavaScript Injector").

   What it adds
   - Classes on <html>:
       nf-js            the script is running
       nf-route-home    on the Home screen (enables the transparent header)
       nf-route-details on item detail pages
       nf-scrolled      page scrolled away from the top
   - Themes the admin dashboard: Jellyfin 10.11+/12 does not load
     Custom CSS there, so the script re-applies /Branding/Css on those pages.
   ===================================================================== */
(function () {
  "use strict";
  if (window.__nflixlike) return;
  window.__nflixlike = true;

  var BRANDING_ID = "nf-branding-css";
  var brandingCss = null;

  function root() { return document.documentElement; }

  function isDashboard() {
    return /^#\/(dashboard|configurationpage)/i.test(location.hash) || /\/dashboard/i.test(location.pathname);
  }

  function syncDashboardCss() {
    var existing = document.getElementById(BRANDING_ID);
    if (!isDashboard()) {
      if (existing) existing.disabled = true;
      return;
    }
    // Always apply our own copy here: the page being left may still have its
    // branding <style> in the DOM for a moment, then jellyfin-web removes it.
    if (existing) { existing.disabled = false; return; }
    var apply = function (css) {
      if (!css || document.getElementById(BRANDING_ID)) return;
      var s = document.createElement("style");
      s.id = BRANDING_ID;
      s.textContent = css;
      document.head.appendChild(s);
    };
    if (brandingCss !== null) return apply(brandingCss);
    var base = (window.ApiClient && window.ApiClient.serverAddress && window.ApiClient.serverAddress()) || "";
    fetch(base + "/Branding/Css", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (css) { brandingCss = css; apply(css); })
      .catch(function () { brandingCss = ""; });
  }

  function route() {
    var h = location.hash || "#/home";
    var el = root();
    el.classList.toggle("nf-route-home", /^#\/(home(\.html)?)?(\?|$)/i.test(h));
    el.classList.toggle("nf-route-details", /^#\/details/i.test(h));
    syncDashboardCss();
    onScroll();
  }

  var ticking = false;
  function onScroll(e) {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var t = e && e.target && e.target.nodeType === 1 ? e.target : null;
      var y = Math.max(window.scrollY || 0, root().scrollTop || 0, t ? t.scrollTop : 0);
      root().classList.toggle("nf-scrolled", y > 24);
    });
  }

  function start() {
    root().classList.add("nf-js");
    window.addEventListener("hashchange", route);
    window.addEventListener("popstate", route);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });

    // jellyfin-web navigates with history.pushState as well as hash changes
    ["pushState", "replaceState"].forEach(function (fn) {
      var orig = history[fn];
      history[fn] = function () {
        var r = orig.apply(this, arguments);
        setTimeout(route, 0);
        return r;
      };
    });
    route();
  }

  if (document.head && document.documentElement) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
