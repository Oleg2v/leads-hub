/* Koranga Leads: first-party campaign attribution + WhatsApp click tracking. No third-party requests. */
(function () {
  "use strict";
  var C = window.klcConfig || {};
  var DAY = 86400;
  var secure = location.protocol === "https:" ? "; Secure" : "";

  function setCookie(name, value, maxAge) {
    document.cookie = name + "=" + encodeURIComponent(value) + "; path=/; max-age=" + maxAge + "; SameSite=Lax" + secure;
  }
  function getCookie(name) {
    var m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    if (!m) return null;
    try {
      return decodeURIComponent(m[1]);
    } catch (e) {
      return null;
    }
  }
  function cut(v, n) {
    return v ? String(v).slice(0, n) : "";
  }

  // ---- attribution: last campaign (or external) touch, kept 90 days
  try {
    var q = new URLSearchParams(location.search);
    var keys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid"];
    var fresh = {};
    var tagged = false;
    for (var i = 0; i < keys.length; i++) {
      var v = q.get(keys[i]);
      if (v) {
        fresh[keys[i]] = cut(v, 150);
        tagged = true;
      }
    }
    var ref = "";
    try {
      if (document.referrer && new URL(document.referrer).host !== location.host) ref = document.referrer;
    } catch (e) {}
    var cur = null;
    try {
      cur = JSON.parse(getCookie("klc_attr") || "null");
    } catch (e) {}
    // a tagged visit always wins; an untagged external visit replaces only an untagged record
    if (tagged || !cur || (ref && !cur.utm_source && !cur.gclid)) {
      fresh.landing_page = cut(location.href, 400);
      fresh.referrer = cut(ref, 200);
      fresh.ts = Date.now();
      setCookie("klc_attr", JSON.stringify(fresh), 90 * DAY);
    }
    if (q.get("klc_test") === "1") setCookie("klc_test", "1", DAY);

    var ua = navigator.userAgent || "";
    var dev = /iPad|Tablet|PlayBook|Silk|Kindle|Android(?!.*Mobile)/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? "tablet"
      : /Mobi|iPhone|iPod|Android|BlackBerry|IEMobile|Opera Mini/i.test(ua) ? "mobile" : "desktop";
    if (getCookie("klc_dev") !== dev) setCookie("klc_dev", dev, 30 * DAY);
  } catch (e) {}

  // ---- WhatsApp clicks
  if (!C.wa || !C.ajax) return;
  var WA = /^(?:https?:\/\/(?:wa\.me|(?:api|web)\.whatsapp\.com)\/|whatsapp:\/\/)/i;
  var last = { href: "", t: 0 };

  function rid() {
    var a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    for (var s = "", i = 0; i < a.length; i++) s += ("0" + a[i].toString(16)).slice(-2);
    return "wa-" + s;
  }

  function track(href) {
    var now = Date.now();
    if (href === last.href && now - last.t < 2000) return; // double tap
    last = { href: href, t: now };
    var fd = new FormData();
    fd.append("action", "klc_click");
    fd.append("event_id", rid());
    fd.append("link", cut(href, 500));
    fd.append("page_url", cut(location.href, 1000));
    fd.append("page_title", cut(document.title, 200));
    fd.append("clicked_at", new Date(now).toISOString());
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(C.ajax, fd)) return;
    } catch (e) {}
    try {
      fetch(C.ajax, { method: "POST", body: fd, credentials: "same-origin", keepalive: true })["catch"](function () {});
    } catch (e) {}
  }

  function onClick(e) {
    try {
      var el = e.target;
      while (el && el.nodeType === 1 && el.tagName !== "A") el = el.parentNode;
      if (!el || el.tagName !== "A") return;
      var href = el.href || el.getAttribute("href") || "";
      if (WA.test(href)) track(href);
    } catch (err) {}
  }
  // capture phase: still counted when another script stops the click
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", function (e) {
    if (e.button === 1) onClick(e);
  }, true);
})();
