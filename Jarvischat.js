/* Jarvis chat bubble — self-contained, no dependencies.
 *
 * <script src="/jarvischat.js" defer
 *   data-api="https://jarvis-site-chat.<account>.workers.dev/chat"
 *   data-sitekey="<Turnstile site key>"></script>
 */
(function () {
  "use strict";
  var me = document.currentScript;
  var API = me && me.getAttribute("data-api");
  var SITEKEY = me && me.getAttribute("data-sitekey");
  if (!API || window.__jarvisChat) return;
  window.__jarvisChat = true;

  var MAX = 500;
  var history = []; // {rol, metin}
  var session = null;
  var busy = false;
  var tsWidget = null;
  var tsToken = null;
  var tsWaiters = [];

  var ERR = {
    yavas: "You're sending messages quickly — please wait a moment.",
    uzun: "That message is a bit long. Please keep it under " + MAX + " characters.",
    kota: "The assistant is resting for today. Please try again tomorrow.",
    ip_kota: "You've reached today's message limit. Please try again tomorrow.",
    kapali: "The assistant is offline right now.",
    dogrulama: "Couldn't verify you're human. Please reload the page and try again.",
    _: "Something went wrong. Please try again."
  };

  var css =
    ".tvc-btn{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;" +
    "background:#0b1220;color:#7ee0ff;box-shadow:0 6px 24px rgba(0,0,0,.35),0 0 0 1px rgba(126,224,255,.35);display:flex;align-items:center;justify-content:center}" +
    ".tvc-btn:focus-visible{outline:2px solid #7ee0ff;outline-offset:3px}" +
    ".tvc-panel{position:fixed;right:20px;bottom:88px;z-index:2147483000;width:360px;max-width:calc(100vw - 32px);height:520px;max-height:calc(100vh - 120px);" +
    "background:#0b1220;color:#e6edf6;border:1px solid rgba(126,224,255,.25);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.45);" +
    "display:none;flex-direction:column;overflow:hidden;font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}" +
    ".tvc-panel.open{display:flex}" +
    ".tvc-head{padding:12px 14px;border-bottom:1px solid rgba(126,224,255,.15);display:flex;align-items:center;gap:8px}" +
    ".tvc-head b{flex:1;letter-spacing:.04em}.tvc-x{background:none;border:0;color:#9fb0c3;font-size:20px;cursor:pointer;line-height:1}" +
    ".tvc-log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}" +
    ".tvc-m{max-width:85%;padding:8px 11px;border-radius:12px;white-space:pre-wrap;word-wrap:break-word}" +
    ".tvc-u{align-self:flex-end;background:#1b6ef3;color:#fff;border-bottom-right-radius:4px}" +
    ".tvc-b{align-self:flex-start;background:#152036;border-bottom-left-radius:4px}" +
    ".tvc-b a{color:#7ee0ff}.tvc-e{align-self:center;color:#ffb4a8;font-size:12px;text-align:center}" +
    ".tvc-note{font-size:11px;color:#8a9bb0;padding:0 12px 6px}.tvc-note a{color:#9fb0c3}" +
    ".tvc-form{display:flex;gap:6px;padding:10px;border-top:1px solid rgba(126,224,255,.15)}" +
    ".tvc-in{flex:1;resize:none;height:40px;max-height:96px;background:#111a2c;color:#e6edf6;border:1px solid #24324a;border-radius:10px;padding:9px 10px;font:inherit}" +
    ".tvc-in:focus{outline:none;border-color:#7ee0ff}" +
    ".tvc-send{background:#7ee0ff;color:#0b1220;border:0;border-radius:10px;padding:0 14px;font-weight:600;cursor:pointer}" +
    ".tvc-send:disabled{opacity:.5;cursor:default}.tvc-ts{display:flex;justify-content:center}" +
    ".tvc-dots span{display:inline-block;width:6px;height:6px;margin:0 2px;border-radius:50%;background:#7ee0ff;animation:tvc 1s infinite}" +
    ".tvc-dots span:nth-child(2){animation-delay:.15s}.tvc-dots span:nth-child(3){animation-delay:.3s}" +
    "@keyframes tvc{0%,80%,100%{opacity:.25}40%{opacity:1}}" +
    "@media (max-width:480px){.tvc-panel{right:16px;left:16px;width:auto;max-width:none;bottom:84px}.tvc-btn{right:16px;bottom:16px}}";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Bot text: plain text, links made clickable (built with DOM, never innerHTML).
  function botText(node, text) {
    var re = /(https?:\/\/[^\s<>"')]+[^\s<>"').,;:!?])|(\b[\w.+-]+@[\w-]+\.[\w.]+\b)/g;
    var last = 0, m;
    while ((m = re.exec(text))) {
      node.appendChild(document.createTextNode(text.slice(last, m.index)));
      var a = el("a", null, m[0]);
      a.href = m[1] ? m[1] : "mailto:" + m[2];
      if (m[1]) { a.target = "_blank"; a.rel = "noopener"; }
      node.appendChild(a);
      last = m.index + m[0].length;
    }
    node.appendChild(document.createTextNode(text.slice(last)));
  }

  var style = el("style");
  style.textContent = css;
  document.head.appendChild(style);

  var btn = el("button", "tvc-btn");
  btn.setAttribute("aria-label", "Chat with the Jarvis assistant");
  btn.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

  var panel = el("div", "tvc-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Jarvis assistant");
  var head = el("div", "tvc-head");
  head.appendChild(el("b", null, "JARVIS ASSISTANT"));
  var close = el("button", "tvc-x", "×");
  close.setAttribute("aria-label", "Close");
  head.appendChild(close);
  var log = el("div", "tvc-log");
  log.setAttribute("aria-live", "polite");
  var note = el("div", "tvc-note");
  note.appendChild(document.createTextNode("An AI answers here; it can make mistakes. Don't share personal data. "));
  var pl = el("a", null, "Privacy");
  pl.href = "/chat-privacy/";
  note.appendChild(pl);
  var tsBox = el("div", "tvc-ts");
  var form = el("form", "tvc-form");
  var input = el("textarea", "tvc-in");
  input.placeholder = "Ask about Jarvis…";
  input.maxLength = MAX;
  input.rows = 1;
  input.setAttribute("aria-label", "Your message");
  var send = el("button", "tvc-send", "Send");
  send.type = "submit";
  form.appendChild(input);
  form.appendChild(send);
  panel.appendChild(head);
  panel.appendChild(log);
  panel.appendChild(tsBox);
  panel.appendChild(note);
  panel.appendChild(form);
  document.body.appendChild(btn);
  document.body.appendChild(panel);

  function add(cls, text) {
    var m = el("div", "tvc-m " + cls);
    if (cls === "tvc-b") botText(m, text); else m.textContent = text;
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
    return m;
  }
  function error(text) {
    var e = el("div", "tvc-e", text);
    log.appendChild(e);
    log.scrollTop = log.scrollHeight;
  }

  var greeted = false;
  function open() {
    panel.classList.add("open");
    if (!greeted) {
      greeted = true;
      add("tvc-b", "Hi! I can answer questions about Jarvis — what it does, features, and setup. What would you like to know?");
      loadTurnstile();
    }
    input.focus();
  }
  btn.addEventListener("click", function () { panel.classList.contains("open") ? panel.classList.remove("open") : open(); });
  close.addEventListener("click", function () { panel.classList.remove("open"); btn.focus(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && panel.classList.contains("open")) panel.classList.remove("open"); });

  // --- Turnstile (loaded only when the chat opens) ---
  function loadTurnstile() {
    if (!SITEKEY || window.turnstile) { renderTs(); return; }
    var s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = renderTs;
    document.head.appendChild(s);
  }
  function renderTs() {
    if (!SITEKEY || !window.turnstile || tsWidget !== null) return;
    tsWidget = window.turnstile.render(tsBox, {
      sitekey: SITEKEY,
      size: "flexible",
      appearance: "interaction-only",
      callback: function (t) { tsToken = t; var w = tsWaiters; tsWaiters = []; w.forEach(function (f) { f(t); }); },
      "expired-callback": function () { tsToken = null; },
      "error-callback": function () { tsToken = null; }
    });
  }
  function getToken() {
    if (!SITEKEY) return Promise.resolve(null);
    if (tsToken) return Promise.resolve(tsToken);
    return new Promise(function (res) {
      tsWaiters.push(res);
      setTimeout(function () { res(null); }, 15000);
    });
  }

  function typing() {
    var m = el("div", "tvc-m tvc-b tvc-dots");
    m.innerHTML = "<span></span><span></span><span></span>";
    m.setAttribute("aria-label", "Typing");
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
    return m;
  }

  function submit(text) {
    if (busy) return;
    text = text.trim();
    if (!text) return;
    if (text.length > MAX) { error(ERR.uzun); return; }
    busy = true;
    send.disabled = true;
    add("tvc-u", text);
    history.push({ rol: "user", metin: text });
    input.value = "";
    var dots = typing();

    var tokenP = session ? Promise.resolve(null) : getToken();
    tokenP.then(function (token) {
      return fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gecmis: history.slice(-10), oturum: session, turnstile: token })
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
    }).then(function (x) {
      dots.remove();
      if (x.ok && x.d.yanit) {
        session = x.d.oturum || session;
        history.push({ rol: "bot", metin: x.d.yanit });
        add("tvc-b", x.d.yanit);
      } else {
        history.pop();
        if (x.d.hata === "dogrulama") {
          session = null; tsToken = null;
          if (window.turnstile && tsWidget !== null) window.turnstile.reset(tsWidget);
        }
        error(ERR[x.d.hata] || ERR._);
      }
    }).catch(function () {
      dots.remove();
      history.pop();
      error(ERR._);
    }).then(function () {
      busy = false;
      send.disabled = false;
      if (tsToken && session) { tsToken = null; if (window.turnstile && tsWidget !== null) window.turnstile.reset(tsWidget); }
    });
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); submit(input.value); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(input.value); }
  });
})();
