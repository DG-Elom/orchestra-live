// Shared by both views: connection, ids, labels, i18n, theme, opening a session.
(function () {
  const TOKEN = (document.querySelector('meta[name="orchestra-token"]') || {}).content || "";
  const params = new URLSearchParams(location.search);
  const LANG = (params.get("lang") || navigator.language || "en").toLowerCase().startsWith("fr") ? "fr" : "en";
  const DICT = {
    fr: {
      "You": "Toi", "Root session": "Session racine", "connecting…": "connexion…", "live": "en direct",
      "reconnecting…": "reconnexion…", "sessions": "sessions", "messages": "messages", "active": "actives",
      "user": "toi", "launch": "lancement", "message": "message", "report": "rapport", "activity": "réflexion",
      "working": "au travail", "needs you": "t'attend", "done": "terminée", "proposed": "proposée", "idle": "en pause",
      "archived": "archivée", "All": "Tout", "Show thinking": "Voir la réflexion", "Hide thinking": "Masquer la réflexion",
      "decides, approves": "décide, valide", "this session": "session racine", "3D office": "Bureau 3D", "Graph": "Graphe",
      "Other reply…": "Autre réponse…", "Send": "Envoyer", "Open ↗": "Ouvrir ↗", "Reopen session ↗": "Rouvrir la session ↗",
      "Change reply": "Changer de réponse", "decision waiting": "décision t'attend", "decisions waiting": "décisions t'attendent",
      "Reply copied": "Réponse copiée", "paste it (⌘V / Ctrl+V) and press Enter in the session; the card goes away once it arrives.":
        "colle-la (⌘V) puis Entrée dans la session ; la carte disparaît dès qu'elle la reçoit.",
      "Reply received by the session": "Réponse reçue par la session", "Write your reply first": "Écris ta réponse d'abord",
      "Copied for": "Copié pour", "paste, then Enter in the opened session": "colle puis Entrée dans la session ouverte",
      "opened in the app": "ouverte dans l'app", "Could not open the session": "Impossible d'ouvrir la session",
      "Server unreachable": "Serveur injoignable", "Instruction for": "Consigne pour", "spotted in its message": "repéré dans son message",
      "ago": "", "s": "s", "min": "min", "h": "h", "Theme": "Thème", "auto": "auto", "light": "clair", "dark": "sombre",
      "Replay": "Rejouer", "replay": "historique", "Stop": "Arrêter", "Overview": "Vue d'ensemble", "Present": "Présenter", "Exit": "Quitter",
      "Last exchange": "Dernier échange", "No exchange yet.": "Aucun échange pour l'instant.", "Open session ↗": "Ouvrir la session ↗",
      "Agents office": "Bureau des agents", "drag = rotate · wheel = zoom · right-drag = move · click a person = details":
        "glisser = tourner · molette = zoom · clic droit glissé = déplacer · clic sur quelqu'un = détails",
      "Exchanges": "Échanges", "Nobody hired yet": "Personne pour l'instant", "needs you (several)": "t'attendent", "done (several)": "terminées", "proposed (several)": "proposées", "Pause": "Pause", "Resume": "Reprendre",
      "3D office: each session is a person at a desk; people walk over to hand in reports and messages.":
        "Bureau 3D : chaque session est une personne à son bureau ; on se déplace pour remettre rapports et messages.",
      "This view needs WebGL. The graph shows the same sessions without it.": "Cette vue a besoin de WebGL. Le graphe montre les mêmes sessions sans lui.", "Close": "Fermer", "speed": "vitesse",
      "sub-agent": "sous-agent", "Waiting for a session…": "En attente d'une session…", "launches": "lancements",
      "reports": "rapports", "legend": "légende", "click = filter": "clic = filtrer", "you": "toi",
    },
  };
  const t = (s) => (LANG === "fr" && DICT.fr[s] !== undefined ? DICT.fr[s] : s);
  document.documentElement.lang = LANG;

  // Who does what to whom. The person at the screen is spoken to ("You brief…"), sessions are spoken about.
  const SAY = {
    en: {
      report: ["report to", "reports to"], message: ["visit", "visits"], launch: ["hire", "hires"], user: ["brief", "briefs"],
      you: { subject: "You", report: "reports to you", message: "visits you" },
    },
    fr: {
      report: ["remets ton rapport à", "remet son rapport à"], message: ["vas voir", "va voir"], launch: ["embauches", "embauche"], user: ["donnes une consigne à", "donne une consigne à"],
      you: { subject: "Tu", report: "te remet son rapport", message: "vient te voir" },
    },
  }[LANG];
  // [subject, verb, object]; the object is empty when the verb already says "you".
  function say(kind, from, to, name = label) {
    const mine = res(from) === "user", toMe = res(to) === "user" && SAY.you[kind];
    return [mine ? SAY.you.subject : name(from), toMe || SAY[kind][mine ? 0 : 1], toMe ? "" : name(to)];
  }

  // Theme: auto → light → dark, remembered per browser when storage is available.
  const THEMES = ["auto", "light", "dark"];
  const ICONS = {
    auto: '<circle cx="8" cy="8" r="5.2"/><path d="M8 2.8a5.2 5.2 0 0 1 0 10.4z" fill="currentColor"/>', dark: '<path d="M13 9.6A5.4 5.4 0 1 1 6.4 3a4.4 4.4 0 0 0 6.6 6.6z"/>',
    light: '<circle cx="8" cy="8" r="2.7"/><path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1"/>',
  };
  let theme = "auto";
  try { theme = localStorage.getItem("orchestra-theme") || "auto"; } catch (_) {}
  function applyTheme() {
    if (theme === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    document.querySelectorAll("[data-theme-btn]").forEach((b) => { b.innerHTML = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${ICONS[theme]}</svg><span>${t(theme)}</span>`; b.title = t("Theme") + ": " + t(theme); b.setAttribute("aria-label", t("Theme") + ": " + t(theme)); });
    window.dispatchEvent(new Event("orchestra-theme"));
  }
  function cycleTheme() { theme = THEMES[(THEMES.indexOf(theme) + 1) % 3]; try { localStorage.setItem("orchestra-theme", theme); } catch (_) {} applyTheme(); }
  const isDark = () => theme === "dark" || (theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => window.dispatchEvent(new Event("orchestra-theme")));
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Graph model shared by both views.
  const M = { N: {}, ALIAS: {}, EV: [], PULSE: {}, root: null, order: [], lastSeq: -1 };
  const res = (id) => { let n = 0; while (M.ALIAS[id] && n++ < 20) id = M.ALIAS[id]; return id; };
  function number(n) { if (n.num || n.id === M.root || n.kind === "subagent") return; if (M.order.indexOf(n.id) < 0) M.order.push(n.id); n.num = M.order.indexOf(n.id) + 1; }
  function stateOf(id) {
    id = res(id);
    if (id === "user" || id === M.root) return "working";
    const n = M.N[id] || {}, s = (n.state || "").toLowerCase(), p = M.PULSE[id] || {};
    const recent = p.at && Date.now() / 1000 - p.at < 25;
    if (s.startsWith("prop")) return "proposed";
    if (s.startsWith("needs")) return "needs";
    if (s.startsWith("archiv")) return "done";
    if (n.kind === "subagent") return recent ? "working" : "done";
    if (s.startsWith("done")) return recent ? "working" : "done";
    if (s.startsWith("work") || recent) return "working";
    return "idle";
  }
  // Archived sessions are hidden; their children hang on the nearest visible ancestor.
  const archived = (id) => ((M.N[res(id)] || {}).state || "").toLowerCase().startsWith("archiv");
  const shown = () => Object.values(M.N).filter((n) => !M.ALIAS[n.id] && (n.id === M.root || !archived(n.id)));
  function parentOf(n) { let p = res(n.parent || M.root), k = 0; while (p !== M.root && archived(p) && M.N[p] && k++ < 20) p = res(M.N[p].parent || M.root); return M.N[p] || p === M.root ? p : M.root; }
  const STATE_TXT = { working: "working", needs: "needs you", done: "done", proposed: "proposed", idle: "idle" };
  function label(id, long) {
    id = res(id);
    if (id === "user") return t("You");
    const n = M.N[id];
    if (!n) return String(id).replace(/^local_/, "").slice(0, 8);
    if (id === M.root) return long ? n.title || t("Root session") : t("Root session");
    if (n.kind === "subagent") return "⚙ " + (n.name || "agent");
    return (n.num ? n.num + " · " : "") + (n.name || n.id.slice(6, 14));
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (ts) => (ts ? new Date(ts) : new Date()).toLocaleTimeString(LANG === "fr" ? "fr-FR" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const ago = (sec) => (sec < 60 ? `${Math.round(sec)} ${t("s")}` : sec < 3600 ? `${Math.round(sec / 60)} ${t("min")}` : `${Math.round(sec / 3600)} ${t("h")}`) + (LANG === "fr" ? "" : " ago");
  const isSession = (id) => /^local_[0-9a-f-]{36}$/.test(id);

  function connect(on) {
    const es = new EventSource("/events?token=" + encodeURIComponent(TOKEN));
    es.onopen = () => { try { sessionStorage.removeItem("orchestra-reloads"); } catch (_) {} if (on.status) on.status(true); };
    es.onerror = () => {
      if (on.status) on.status(false);
      // A restarted server has a new token: the stream is refused for good, so reload the page.
      // Bounded, so a server that keeps failing does not cause an endless reload loop.
      if (es.readyState === 2) {
        let n = 0;
        try { n = +sessionStorage.getItem("orchestra-reloads") || 0; sessionStorage.setItem("orchestra-reloads", n + 1); } catch (_) {}
        if (n < 3) setTimeout(() => location.reload(), 3000);
      }
    };
    es.onmessage = (m) => {
      const e = JSON.parse(m.data);
      if (e.seq !== undefined) { if (e.seq <= M.lastSeq) return; M.lastSeq = e.seq; }
      if (e.kind === "hello") { M.root = e.root; }
      else if (e.kind === "node") { const n = e.node; M.N[n.id] = Object.assign(M.N[n.id] || {}, n); if (n.kind === "root") M.root = n.id; }
      else if (e.kind === "alias") { M.ALIAS[e.from] = e.to; const i = M.order.indexOf(e.from); if (i >= 0) { M.order[i] = e.to; if (M.N[e.to]) M.N[e.to].num = i + 1; } delete M.N[e.from]; }
      else if (e.kind === "pulse") { Object.assign(M.PULSE, e.nodes); }
      else if (e.kind === "launch") { const to = res(e.to); if (M.N[to]) number(M.N[to]); else M.order.push(to); }
      if (e.kind === "node") { const n = M.N[e.node.id]; if (M.order.indexOf(n.id) >= 0) n.num = M.order.indexOf(n.id) + 1; }
      on.event(e);
    };
    return es;
  }

  async function openSession(id, text) {
    try {
      const r = await fetch("/open", { method: "POST", headers: { "Content-Type": "application/json", "X-Orchestra-Token": TOKEN }, body: JSON.stringify({ id, text: text || "" }) });
      return await r.json();
    } catch (_) { return null; }
  }

  window.O = { t, LANG, say, M, res, archived, shown, parentOf, label, stateOf, STATE_TXT, esc, fmt, ago, connect, openSession, isSession, applyTheme, cycleTheme, isDark, reducedMotion };
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll("[data-theme-btn]").forEach((b) => b.addEventListener("click", cycleTheme));
    applyTheme();
  });
})();
