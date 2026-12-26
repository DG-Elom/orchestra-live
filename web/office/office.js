// The office page: connects the live events to the team in the room, and drives camera, panels and replay.
(function () {
  const K = window.Office,
    F = K.plan,
    { t, M, res, stateOf, esc } = O,
    { clamp, lerp, angLerp } = K,
    $ = (id) => document.getElementById(id),
    Q = new URLSearchParams(location.search),
    CAPTURE = Q.has("capture");
  const TOLD = ["report", "message", "launch", "user"],
    STATES = ["needs", "working", "idle", "done", "proposed"];
  const label = (id) => {
      id = res(id);
      const name = id === M.root ? (M.N[id] || {}).title || t("Root session") : O.label(id);
      // the number stays with its dot and the first word after it
      return name.replace(/ · /, "\u00a0·\u00a0");
    },
    cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s),
    // On one line; a title followed by its text stays readable ("Performance audit. Profile the list…").
    flat = (s) =>
      String(s || "")
        .replace(/([\p{L}\p{N})])[ \t]*\n\s*\n/gu, "$1. ")
        .replace(/\s+/g, " ")
        .trim();
  const replay = { on: false, i: 0, wait: 0, list: [], states: null };
  // During a replay a session is in the state it had at that point of the story, not in today's.
  const stateNow = (id) =>
    replay.states ? (id === "user" || id === M.root ? "working" : replay.states[id] || "idle") : stateOf(id);
  let loaded = false,
    dirty = true,
    dirtySince = 0,
    selected = null,
    present = false;

  // ---------- scene ----------
  let stage;
  try {
    stage = new K.Stage($("view"), { keep: CAPTURE, shadow: innerWidth < 700 ? 2048 : 4096 });
  } catch (err) {
    document.body.classList.add("no-webgl");
    $("nogl").hidden = false;
    console.warn(err);
  }
  if (!stage) {
    O.connect({
      event: (e) => {
        if (TOLD.includes(e.kind)) {
          M.EV.push(e);
          feed(e);
        }
        roster();
      },
      status,
    });
    return;
  }
  const cv = stage.R.domElement;
  cv.id = "c";
  cv.setAttribute("role", "img");
  cv.setAttribute(
    "aria-label",
    t("3D office: each session is a person at a desk; people walk over to hand in reports and messages."),
  );
  cv.tabIndex = 0;
  const overlay = $("ov"),
    labels = new Map();
  const team = new K.Team(stage, {
    state: stateNow,
    robot: (id) => (M.N[id] || {}).kind === "subagent",
    start: (v) => caption(v.line),
    bubble: (a, v) => bubble(a, v),
    dropped: (a) => {
      if (a.bub) {
        a.bub.remove();
        a.bub = null;
      }
      if (a.gone) {
        const l = labels.get(a.id);
        if (l) {
          l.remove();
          labels.delete(a.id);
        }
      }
    },
  });
  function applyMood() {
    stage.mood(O.isDark() ? "dark" : "light");
  }
  team.still = O.reducedMotion();
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => {
    team.still = e.matches;
  });

  function layout() {
    if (!M.root) return;
    const kids = {};
    O.shown().forEach((n) => {
      if (n.id !== M.root) {
        const p = O.parentOf(n);
        (kids[p] = kids[p] || []).push(n.id);
      }
    });
    Object.values(kids).forEach((a) =>
      a.sort(
        (x, y) =>
          (M.N[x].kind === "subagent") - (M.N[y].kind === "subagent") || (M.N[x].num || 99) - (M.N[y].num || 99),
      ),
    );
    const first = !team.P,
      old = team.P && JSON.stringify(team.P.L);
    team.layout({ root: M.root, kids });
    dirty = false;
    dirtySince = 0;
    if (first) {
      applyMood();
      fit(true);
    } else if (!userMoved && old !== JSON.stringify(team.P.L)) fit();
  }

  // ---------- visits ----------
  function visit(e) {
    const to = res(e.to),
      walker = e.kind === "user" ? "user" : res(e.from);
    if (document.hidden && !CAPTURE) return;
    if (dirty && (!team.P || !team.P.desks[to] || !team.P.desks[walker])) layout();
    team.visit({ kind: e.kind, walker, to, text: e.text, line: O.say(e.kind, walker, to, label).join(" ").trim() });
  }
  let spoken = 0;
  function bubble(a, v) {
    if (a.bub) a.bub.remove();
    const b = (a.bub = document.createElement("div"));
    b.className = "bub " + v.kind;
    b._n = ++spoken;
    const said = flat(v.text);
    b.classList.toggle("bare", !said);
    b.innerHTML = `<b>${esc(v.line)}</b>${esc(cut(said, small() ? 64 : 150))}`;
    overlay.appendChild(b);
    requestAnimationFrame(() => b.classList.add("on"));
    team.after(4.4, () => {
      if (a.bub !== b) return;
      a.bub = null;
      b.classList.remove("on");
      b.addEventListener("transitionend", () => b.remove(), { once: true });
      setTimeout(() => b.remove(), 600);
    });
  }
  // On a projector the caption says who goes to see whom, and the bubble what is said.
  function caption(line) {
    $("caption").textContent = line;
  }

  // ---------- camera ----------
  const cam = stage.cam,
    target = new THREE.Vector3(),
    goal = { target: new THREE.Vector3(), dist: 30, yaw: 0, pitch: 0.5 },
    view = { dist: 30, yaw: 0, pitch: 0.5, ox: 0, oy: 0 },
    off = { x: 0, y: 0 };
  let userMoved = false,
    W = 1,
    H = 1,
    orbit = 0;
  const clampDist = (d) => clamp(d, 3.2, 120),
    clampPitch = (p) => clamp(p, 0.1, 1.45);
  // Panels the room must not hide behind, and the bare window limits.
  function obstacles() {
    const box = (id) => {
        const e = $(id),
          r = e && e.getBoundingClientRect();
        return r && r.width && r.height ? r : null;
      },
      area = { l: 14, r: W - 14, t: 14, b: H - 14 },
      list = [];
    if (present) return { area: Object.assign(area, { t: 60, b: H - 150 }), list };
    const head = box("top"),
      bar = box("bar"),
      ro = box("roster"),
      fe = box(W > 900 || $("info").hidden ? "side" : "info");
    if (head) area.t = head.bottom + 8;
    if (W > 900) {
      if (ro) list.push(ro);
      if (fe) list.push(fe);
      if (bar) list.push(bar);
    } else {
      if (ro && ro.height < 80) area.t = ro.bottom + 8;
      if (fe) area.b = fe.top - 10;
      if (bar) area.b = bar.top - 10;
    }
    if (area.b - area.t < H * 0.3) area.b = Math.min(H, area.t + H * 0.3);
    return { area, list };
  }
  // The closest view that shows the whole room without a corner behind a panel: for each distance, try to slide the picture.
  function fit(now) {
    if (!team.P) return;
    userMoved = false;
    const L = team.P.L,
      { area, list } = obstacles(),
      tall = (area.r - area.l) / (area.b - area.t),
      turn = tall < 0.8 && (L.maxX - L.minX) / (L.maxZ - L.minZ) > tall * 1.15;
    goal.yaw = turn ? 0.62 : 0.2;
    // the narrower the space, the more from above: the floor then fills the height that the width cannot use
    goal.pitch = lerp(0.8, 0.46, clamp((tall - 0.7) / 0.7, 0, 1));
    cam.fov = 36;
    cam.updateProjectionMatrix();
    const px = H / (2 * Math.tan((cam.fov * Math.PI) / 360)),
      sp = Math.sin(goal.pitch),
      cp = Math.cos(goal.pitch),
      sy = Math.sin(goal.yaw),
      cy = Math.cos(goal.yaw),
      c = { x: (L.minX + L.maxX) / 2, z: (L.minZ + L.maxZ) / 2 },
      pts = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      [
        [lerp(L.minX, L.maxX, u), 0, L.maxZ],
        [lerp(L.minX, L.maxX, u), K.WALL * 0.9, L.minZ],
        [L.maxX, 0, lerp(L.minZ, L.maxZ, u)],
        [L.minX, K.WALL * 0.55, lerp(L.minZ, L.maxZ, u)],
        [L.minX, 0, lerp(L.minZ, L.maxZ, u)],
      ].forEach((p) => pts.push(p));
    }
    const mx = (area.l + area.r) / 2,
      my = (area.t + area.b) / 2;
    let best = null;
    for (let d = 8; d < 190 && !best; d *= 1.02) {
      const q = pts.map(([x, y, z]) => {
          const dx = x - c.x,
            dz = z - c.z,
            f = d - (dx * sy + dz * cy) * cp - y * sp;
          return [((dx * cy - dz * sy) * px) / f, -((y * cp - (dx * sy + dz * cy) * sp) * px) / f];
        }),
        x0 = Math.min(...q.map((p) => p[0])),
        x1 = Math.max(...q.map((p) => p[0])),
        y0 = Math.min(...q.map((p) => p[1])),
        y1 = Math.max(...q.map((p) => p[1]));
      if (x1 - x0 > area.r - area.l || y1 - y0 > area.b - area.t) continue;
      for (let i = 0; i <= 10; i++)
        for (let k = 0; k <= 8; k++) {
          const ox = lerp(area.l - x0, area.r - x1, i / 10),
            oy = lerp(area.t - y0, area.b - y1, k / 8);
          if (
            q.some(([x, y]) =>
              list.some(
                (b) => x + ox > b.left - 10 && x + ox < b.right + 10 && y + oy > b.top - 10 && y + oy < b.bottom + 10,
              ),
            )
          )
            continue;
          const cost = Math.hypot(ox + (x0 + x1) / 2 - mx, (oy + (y0 + y1) / 2 - my) * 1.4);
          if (!best || cost < best.cost) best = { cost, d, ox, oy };
        }
    }
    best = best || { d: 60, ox: W / 2, oy: H / 2 };
    goal.dist = best.d;
    goal.target.set(c.x, 0, c.z);
    off.x = (best.ox - W / 2) / W;
    off.y = (best.oy - H / 2) / H;
    if (now === true) {
      target.copy(goal.target);
      view.dist = goal.dist;
      view.yaw = goal.yaw;
      view.pitch = goal.pitch;
      view.ox = off.x;
      view.oy = off.y;
    }
  }
  function focus(a, close) {
    goal.target.set(a.at.x, 0.8, a.at.z + 0.4);
    goal.dist = Math.min(goal.dist, close || 9);
    goal.pitch = Math.min(goal.pitch, 0.42);
    userMoved = true;
    const { area } = obstacles();
    off.x = 0;
    off.y = W > 900 ? 0 : ((area.t + area.b) / 2 - H / 2) / H;
  }
  function moveCamera(dt) {
    if (present) {
      orbit += dt * 0.045;
      const a = team.follow;
      if (a && (a.path || a.busy)) {
        goal.target.set(a.pos.x, 0.9, a.pos.z);
        // wide while walking, closer once they talk: that is where the paper changes hands
        goal.dist = a.talk ? 7.2 : 11;
        goal.pitch = a.talk ? 0.28 : 0.36;
        goal.yaw = 0.1 + Math.sin(orbit) * 0.4;
        off.x = 0;
        // the bubble and the people below it, as one group, in the middle of what the title and the caption leave free
        off.y = a.talk ? 45 / H : 0;
      } else {
        const y = Math.sin(orbit) * 0.35;
        fit();
        goal.yaw = y;
      }
    }
    for (const axis of ["x", "y", "z"]) target[axis] = follow(axis, target[axis], goal.target[axis], dt);
    view.dist = follow("dist", view.dist, goal.dist, dt);
    view.yaw = follow("yaw", view.yaw, angLerp(view.yaw, goal.yaw, 1), dt);
    view.pitch = follow("pitch", view.pitch, goal.pitch, dt);
    view.ox = follow("ox", view.ox, off.x, dt);
    view.oy = follow("oy", view.oy, off.y, dt);
    place();
  }
  // Under the hand the camera answers at once. In presentation it hangs on a damped spring: it gathers speed and
  // slows down, where a plain follow starts with a jerk each time somebody sets off.
  const speed = {};
  function follow(key, from, to, dt) {
    if (!present) {
      speed[key] = 0;
      return lerp(from, to, 1 - Math.exp(-dt * 6));
    }
    const w = 2.8,
      gap = from - to,
      push = (speed[key] || 0) + w * gap,
      fade = Math.exp(-w * dt);
    speed[key] = (speed[key] || 0) * fade - w * push * dt * fade;
    return to + (gap + push * dt) * fade;
  }
  function place() {
    const c = Math.cos(view.pitch);
    cam.position.set(
      target.x + view.dist * c * Math.sin(view.yaw),
      target.y + view.dist * Math.sin(view.pitch),
      target.z + view.dist * c * Math.cos(view.yaw),
    );
    const floor = K.ground(cam.position.x, cam.position.z) + 0.9;
    if (cam.position.y < Math.max(floor, K.WATER + 1)) cam.position.y = Math.max(floor, K.WATER + 1);
    cam.lookAt(target);
    cam.setViewOffset(W, H, -view.ox * W, -view.oy * H, W, H);
  }

  const pointers = new Map();
  let drag = null,
    pinch = 0;
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    getSelection().removeAllRanges();
    document.body.classList.add("drag");
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag = { moved: 0, pan: e.button === 2 || e.shiftKey };
    pinch = 0;
  });
  cv.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return hover(e);
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved < 5) return;
    userMoved = true;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()],
        d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) goal.dist = clampDist((goal.dist * pinch) / d);
      pinch = d;
      pan(dx / 2, dy / 2);
      return;
    }
    if (drag.pan) return pan(dx, dy);
    goal.yaw -= dx * 0.005;
    goal.pitch = clampPitch(goal.pitch + dy * 0.004);
  });
  function pan(dx, dy) {
    const s = (2 * view.dist * Math.tan((cam.fov * Math.PI) / 360)) / H,
      fw = s / Math.max(0.35, Math.sin(view.pitch)),
      L = team.P.L;
    goal.target.x = clamp(
      goal.target.x - dx * s * Math.cos(view.yaw) - dy * fw * Math.sin(view.yaw),
      L.minX - 4,
      L.maxX + 4,
    );
    goal.target.z = clamp(
      goal.target.z + dx * s * Math.sin(view.yaw) - dy * fw * Math.cos(view.yaw),
      L.minZ - 8,
      L.maxZ + 4,
    );
  }
  const release = (e) => {
    if (drag && drag.moved < 6 && pointers.size === 1 && e.type === "pointerup") {
      const a = pick(e);
      if (a) showInfo(a.id);
      else closeInfo();
    }
    pointers.delete(e.pointerId);
    pinch = 0;
    if (!pointers.size) document.body.classList.remove("drag");
    if (!pointers.size) drag = null;
  };
  cv.addEventListener("pointerup", release);
  cv.addEventListener("pointercancel", release);
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      userMoved = true;
      goal.dist = clampDist(goal.dist * Math.exp(clamp(e.deltaY, -120, 120) * 0.0014));
    },
    { passive: false },
  );
  const ray = new THREE.Raycaster();
  let hoverAt = 0;
  function pick(e) {
    ray.setFromCamera({ x: (e.clientX / innerWidth) * 2 - 1, y: 1 - (e.clientY / innerHeight) * 2 }, cam);
    let best = null;
    team.list().forEach((a) => {
      if (!a.person.root.visible) return;
      const p = ray.ray.distanceSqToPoint(tmp.set(a.pos.x, a.sit > 0.5 ? 0.95 : 1.1, a.pos.z)),
        d = tmp.distanceTo(cam.position),
        reach = Math.max(0.42, d * 0.012);
      if (p < reach * reach && (!best || d < best.d)) best = { a, d };
    });
    return best && best.a;
  }
  function hover(e) {
    if (e.pointerType !== "mouse" || performance.now() - hoverAt < 80) return;
    hoverAt = performance.now();
    cv.style.cursor = pick(e) ? "pointer" : "";
  }

  addEventListener("keydown", (e) => {
    if (e.target.closest("input,textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key,
      onButton = e.target.closest("button,a");
    if (k === "ArrowLeft") goal.yaw += 0.15;
    else if (k === "ArrowRight") goal.yaw -= 0.15;
    else if (k === "ArrowUp") goal.pitch = clampPitch(goal.pitch + 0.08);
    else if (k === "ArrowDown") goal.pitch = clampPitch(goal.pitch - 0.08);
    else if (k === "+" || k === "=") goal.dist = clampDist(goal.dist * 0.88);
    else if (k === "-") goal.dist = clampDist(goal.dist * 1.13);
    else if (k === "f") fit();
    else if (k === "p") togglePresent();
    else if (k === "r") toggleReplay();
    else if (k === " " && replay.on && !onButton) pauseReplay();
    else if (k === "Escape") {
      if (present) togglePresent();
      else closeInfo();
    } else return;
    if (/^Arrow|^[+=-]$/.test(k)) userMoved = true;
    e.preventDefault();
  });
  function resize() {
    W = innerWidth;
    H = innerHeight;
    quality.apply();
    if (team.P && !userMoved) fit(true);
  }
  addEventListener("resize", resize);

  // ---------- rendering quality: steps down when frames take too long, and rests when nothing moves ----------
  const quality = {
    level: 4,
    sum: 0,
    n: 0,
    slow: 0,
    last: 0,
    apply() {
      const q = this.level,
        cap = [0.5, 0.75, 1, 1.5, 2][q];
      stage.size(W, H, CAPTURE ? devicePixelRatio : Math.min(devicePixelRatio || 1, cap));
      stage.every = [12, 6, 2, 1, 1][q];
    },
    // Judged on 45 frames, or on two seconds when the machine cannot even draw that many.
    note(dt) {
      if (CAPTURE || document.hidden || dt > 4) return;
      this.sum += dt;
      if (++this.n < 45 && (this.sum < 2 || this.n < 3)) return;
      const avg = this.sum / this.n;
      this.sum = this.n = 0;
      this.slow = avg > 0.026 ? this.slow + 1 : 0;
      const drop = avg > 0.15 ? 2 : avg > 0.05 || this.slow > 1 ? 1 : 0;
      if (drop && this.level > 0) {
        this.level = Math.max(0, this.level - drop);
        this.slow = 0;
        this.apply();
      }
    },
    rest(now) {
      const busy =
        team.walking() ||
        drag ||
        Math.abs(view.dist - goal.dist) > 0.02 ||
        Math.abs(view.yaw - goal.yaw) > 0.002 ||
        target.distanceTo(goal.target) > 0.02;
      if (busy || now - this.last > 31) {
        this.last = now;
        return false;
      }
      return true;
    },
  };

  // ---------- frame ----------
  const tmp = new THREE.Vector3();
  let time = 0,
    since = 0,
    prev = 0;
  function advance(dt) {
    since += dt;
    if (dirty && M.root) {
      dirtySince += dt;
      if (!team.P || !team.walking() || dirtySince > 4) layout();
    }
    if (!team.P) return false;
    const n = Math.min(8, Math.ceil(dt / 0.034));
    for (let i = 0; i < n; i++) team.update(dt / n);
    if (!team.still) time += Math.min(dt, 0.1);
    moveCamera(dt);
    return true;
  }
  function draw() {
    stage.frame(time);
    annotate();
  }
  function tick(now) {
    requestAnimationFrame(tick);
    if (!team.P && !(dirty && M.root)) return;
    if (team.P && quality.rest(now)) return;
    const dt = (now - prev) / 1000 || 0.016;
    prev = now;
    quality.note(dt > 0.05 || team.walking() ? dt : 0.016);
    if (advance(Math.min(dt, 0.3))) draw();
  }

  // ---------- names and speech bubbles ----------
  function annotate() {
    const placed = [];
    const seen = team
      .list()
      .map((a) => {
        const p = tmp.set(
            lerp(a.pos.x, a.at.x, a.sit),
            lerp(a.bot ? 1.2 : 1.93, 1.4, a.sit),
            lerp(a.pos.z, a.at.z - 0.3, a.sit),
          ),
          d = p.distanceTo(cam.position);
        p.project(cam);
        return {
          a,
          d,
          x: ((p.x + 1) / 2) * W,
          y: ((1 - p.y) / 2) * H,
          on: p.z < 1 && a.person.root.visible && a.size > 0.5,
        };
      })
      .sort((p, q) => p.d - q.d);
    // Neighbours in a row share the space between them: a name is only cut when two would overlap.
    seen.forEach((q) => {
      const { a } = q;
      let l = labels.get(a.id);
      if (!l) {
        l = document.createElement("div");
        l.innerHTML = "<i></i><span></span>";
        overlay.appendChild(l);
        labels.set(a.id, l);
      }
      q.l = l;
      const text = label(a.id),
        p = tmp.set(a.at.x, 1.4, a.at.z - 0.3).project(cam);
      q.hx = ((p.x + 1) / 2) * W;
      q.hy = ((1 - p.y) / 2) * H;
      if (l._text !== text) {
        l._text = text;
        l._full = 0;
      }
      if (!l._full) {
        l.style.maxWidth = "none";
        l.style.display = "";
        l.lastChild.textContent = text;
        l._full = Math.min(280, l.offsetWidth + 1);
        l._h = l.offsetHeight;
        l._max = l._w = 0;
      }
    });
    // Lowest name first: each one sits just high enough to clear its neighbours in the row, so names stay whole.
    const rowsOf = {};
    seen.forEach((q) => {
      const key = Math.round(q.a.home.z * 10);
      (rowsOf[key] = rowsOf[key] || []).push(q);
    });
    Object.values(rowsOf).forEach((row) => {
      row.sort((p, q) => q.hy - p.hy || p.hx - q.hx);
      row.forEach((q, i) => {
        const step = q.l._h + 3,
          near = row
            .slice(0, i)
            .filter((o) => Math.abs(o.hx - q.hx) < (o.l._full + q.l._full) / 2 + (q.l._to ? 12 : 4)),
          clear = (y) => near.every((o) => Math.abs(o.hy - y) >= step - 0.5);
        let to = 0;
        if (!clear(q.hy)) {
          const free = near
            .map((o) => q.hy - o.hy + step)
            .filter((up) => up > 0 && up < step * 2.2 && clear(q.hy - up));
          to = free.length ? Math.min(...free) : 0;
        }
        q.l._to = to;
        q.l._lift = q.l._lift === undefined || CAPTURE ? to : lerp(q.l._lift, to, 0.16);
        q.lift = q.l._lift;
        q.hy -= to;
      });
    });
    // The root session keeps its whole name, the others share what is left.
    const first = (q) => q.a.id === M.root,
      share = (q) => {
        q.max = 280;
        seen.forEach((o) => {
          if (o === q || Math.abs(o.hy - q.hy) > q.l._h - 2) return;
          const gap = Math.abs(o.hx - q.hx),
            need = wide(q) + wide(o);
          if (need / 2 + 5 > gap)
            q.max = Math.min(
              q.max,
              first(o) ? 2 * gap - wide(o) - 10 : first(q) ? 280 : (2 * gap * wide(q)) / need - 5,
            );
        });
      },
      wide = (q) => (q.brief ? 32 : q.l._full);
    seen.forEach((q) => (q.brief = ""));
    seen.forEach(share);
    seen.forEach((q) => {
      const n = M.N[q.a.id];
      if (q.max < 92 && q.l._full > q.max && n && q.a.id !== M.root)
        q.brief = n.num ? String(n.num) : q.a.bot ? "⚙" : "";
    });
    seen.forEach(share);
    // Speech bubbles first, the latest one before the others: names give way to them.
    seen
      .filter((q) => q.a.bub)
      .sort((p, q) => q.a.bub._n - p.a.bub._n)
      .forEach(({ a, d, x, y, on }) => speech(a.bub, a, x, y, d, on, placed));
    seen.forEach(({ a, x, y: foot, on, l, max, brief, lift }) => {
      const y = foot - lift;
      const s = a.id === "user" || a.id === M.root ? "lead" : a.state || "idle",
        text = brief || l._text;
      const cls = "lbl " + s + (brief ? " mini" : "") + (selected === a.id ? " sel" : "");
      if (l.className !== cls) l.className = cls;
      if (l.lastChild.textContent !== text) {
        l.lastChild.textContent = text;
        l._w = 0;
      }
      max = Math.max(brief ? 32 : 46, max);
      if (Math.abs(l._max - max) > 3) {
        l.style.maxWidth = max.toFixed(0) + "px";
        l._max = max;
        l._w = 0;
      }
      if (!l._w) l._w = l.offsetWidth;
      const near = x > -20 && x < W + 20,
        mid = near ? clamp(x, Math.min(W / 2, l._w / 2 + 10), Math.max(W / 2, W - l._w / 2 - 10)) : x,
        box = { x0: mid - l._w / 2, x1: mid + l._w / 2, y0: y - l._h, y1: y },
        // a name on show puts up with a slight touch, a hidden one waits for real room: no blinking in between
        m = l._on ? 2 : -4,
        clash = placed.some((q) => box.x0 < q.x1 - m && box.x1 > q.x0 + m && box.y0 < q.y1 - m && box.y1 > q.y0 + m),
        show = on && !clash && !a.bub && x > -60 && x < W + 60 && y > 0 && y < H + 20;
      l._on = show;
      l._o = l._o === undefined ? +show : clamp(l._o + (show ? 1 : -1) * since * 6, 0, 1);
      l.style.opacity = l._o.toFixed(2);
      l.style.visibility = l._o > 0.01 ? "" : "hidden";
      if (show) placed.push(box);
      if (l._o > 0.01) l.style.transform = `translate(${mid.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    });
    since = 0;
  }
  // The bubble floats above the head; without room up there it moves beside it, so it never hides the face.
  function speech(b, a, x, y, d, on, placed) {
    if (!b._w) {
      b._w = b.offsetWidth;
      b._h = b.offsetHeight;
    }
    const w = b._w / 2 + 10,
      ceiling = present ? 14 : W > 900 ? 64 : 120,
      above = y - 10 - b._h >= ceiling,
      by = above ? y - 10 : clamp(y + b._h * 0.6, ceiling + b._h, H - 20);
    // the panels on either side stay clear
    let left = 0,
      right = W;
    if (W > 900 && !present)
      ["roster", "side", "info"].forEach((id) => {
        const p = $(id).getBoundingClientRect();
        if (!p.width || by < p.top - 6 || by - b._h > p.bottom + 6) return;
        if (p.left < W / 2) left = Math.max(left, p.right);
        else right = Math.min(right, p.left);
      });
    const head = (0.34 * H) / (2 * Math.tan((cam.fov * Math.PI) / 360) * d),
      s = x + head + b._w + 20 < right ? 1 : -1,
      bx = clamp(above ? x : x + s * (head + b._w / 2 + 12), left + w, Math.max(left + w, right - w));
    // two people talking side by side: the older bubble moves up, or waits for its turn when there is no room
    let top = by;
    const over = () =>
        placed.find(
          (q) => bx - b._w / 2 < q.x1 + 4 && bx + b._w / 2 > q.x0 - 4 && top - b._h < q.y1 && top + 6 > q.y0 - 4,
        ),
      hit = on && over();
    if (hit) top = hit.y0 - 10;
    const shown = on && (!hit || (top - b._h >= ceiling && !over()));
    b.classList.toggle("beside", !above || !!hit);
    b.style.visibility = shown ? "" : "hidden";
    b.style.setProperty("--tail", clamp(x - bx, -w + 26, w - 26).toFixed(1) + "px");
    b.style.transform = `translate(${bx.toFixed(1)}px,${top.toFixed(1)}px) translate(-50%,-100%)`;
    b.style.zIndex = 5000 - Math.round(d * 10);
    if (shown) placed.push({ x0: bx - b._w / 2, x1: bx + b._w / 2, y0: top - b._h, y1: top + 6 });
  }

  // ---------- panels ----------
  function showInfo(id) {
    selected = id;
    const n = M.N[id] || {},
      s = stateNow(id),
      lead = id === "user" || id === M.root;
    $("info").hidden = false;
    $("it").textContent = label(id);
    $("is").innerHTML = [
      lead ? "" : `<span class="st ${s}"><i></i>${esc(t(O.STATE_TXT[s] || ""))}</span>`,
      n.kind === "subagent" ? esc(t("sub-agent")) : "",
      id === M.root ? esc(t("Root session")) : n.title && flat(n.title) !== label(id) ? esc(n.title) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const back = [...M.EV].reverse(),
      last =
        back.find((e) => res(e.from) === id && e.kind === "report") ||
        back.find((e) => res(e.to) === id || res(e.from) === id);
    $("ir").innerHTML = last
      ? `<b>${esc(t("Last exchange"))}</b> · ${esc(O.fmt(last.ts))}<br>${esc(cut(last.text || "", 900))}`
      : esc(t("No exchange yet."));
    $("io").hidden = !O.isSession(id);
    roster();
  }
  function closeInfo() {
    if ($("info").hidden) return;
    $("info").hidden = true;
    selected = null;
    roster();
  }
  $("ix").onclick = closeInfo;
  $("io").onclick = () => O.openSession(selected, "");
  const many = (text) => {
    const key = text + " (several)",
      out = t(key);
    return out === key ? t(text) : out;
  };
  let rosterKey = "";
  function roster() {
    document.querySelectorAll("#feed [data-who]").forEach((b) => {
      const name = label(b.dataset.who);
      if (b.textContent !== name) b.textContent = name;
    });
    const here = (id) => !replay.on || !team.all[id] || team.all[id].present,
      rows = O.shown()
        .filter((n) => n.id !== M.root && here(n.id))
        .sort(
          (a, b) => STATES.indexOf(stateNow(a.id)) - STATES.indexOf(stateNow(b.id)) || (a.num || 99) - (b.num || 99),
        ),
      count = {};
    rows.forEach((n) => {
      const s = stateNow(n.id);
      count[s] = (count[s] || 0) + 1;
    });
    const root = M.N[M.root],
      all = root ? [root].concat(rows) : rows,
      html = all
        .map((n) => {
          const s = n.id === M.root ? "lead" : stateNow(n.id);
          return `<li><button type="button" data-id="${esc(n.id)}" class="${s}" aria-pressed="${selected === n.id}"><i></i><span>${esc(label(n.id))}</span><em>${s === "lead" ? "" : esc(t(O.STATE_TXT[s]))}</em></button></li>`;
        })
        .join("");
    if (html === rosterKey) return;
    rosterKey = html;
    $("rlist").innerHTML = html;
    $("rsum").innerHTML =
      STATES.filter((s) => count[s])
        .map(
          (s) =>
            `<span class="st ${s}"><i></i>${count[s]} ${esc(count[s] > 1 ? many(O.STATE_TXT[s]) : t(O.STATE_TXT[s]))}</span>`,
        )
        .join("") || `<span class="st lead">${esc(t("Nobody hired yet"))}</span>`;
    if (selected && !$("info").hidden && $("info").dataset.s !== stateNow(selected)) {
      $("info").dataset.s = stateNow(selected);
      showInfo(selected);
    }
  }
  const small = () => innerWidth <= 900 || innerHeight < 560;
  function shut(v) {
    $("roster").classList.toggle("shut", v);
    $("rtoggle").setAttribute("aria-expanded", String(!v));
  }
  $("rtoggle").onclick = () => shut(!$("roster").classList.contains("shut"));
  if (small()) shut(true);
  setInterval(roster, 2000);
  $("rlist").onclick = (e) => {
    const b = e.target.closest("[data-id]");
    if (!b) return;
    if (small()) shut(true);
    showInfo(b.dataset.id);
    const a = team.all[b.dataset.id];
    if (a) focus(a);
  };
  function feed(e) {
    const li = document.createElement("li");
    li.className = e.kind;
    const from = e.kind === "user" ? "user" : e.from,
      [who, does, whom] = O.say(e.kind, from, e.to, label),
      // a replay goes through a session in seconds: there the minutes alone would all look the same
      at = O.fmt(e.ts).slice(0, replay.on ? 8 : 5);
    li.innerHTML = `<p><time>${esc(at)}</time><b data-who="${esc(from)}">${esc(who)}</b> ${esc(does)}${whom && ` <b data-who="${esc(e.to)}">${esc(whom)}</b>`}</p><span>${esc(cut(flat(e.text), 240))}</span>`;
    $("feed").prepend(li);
    while ($("feed").children.length > 40) $("feed").lastChild.remove();
  }

  function refeed(list) {
    $("feed").textContent = "";
    list.slice(-40).forEach(feed);
  }

  // ---------- replay: the whole history in chronological order ----------
  const SPEEDS = [1, 2, 4, 8];
  function toggleReplay() {
    if (replay.on) return stopReplay();
    userMoved = false;
    closeInfo();
    if (small()) shut(true);
    startReplay(0);
  }
  function startReplay(from) {
    replay.on = true;
    team.paused = false;
    $("replay").setAttribute("aria-pressed", "true");
    status(online);
    $("bar").hidden = false;
    playIcon();
    replay.list = M.EV.filter((e) => TOLD.includes(e.kind))
      .slice()
      .sort((a, b) => ((a.ts || "") < (b.ts || "") ? -1 : (a.ts || "") > (b.ts || "") ? 1 : a.seq - b.seq));
    $("rs").max = Math.max(0, replay.list.length - 1);
    const hired = new Set(["user", M.root]),
      launched = new Set();
    replay.list.forEach((e, i) => {
      if (e.kind === "launch") {
        launched.add(res(e.to));
        if (i < from) hired.add(res(e.to));
      }
    });
    if (dirty) layout();
    replay.states = {};
    replay.list.slice(0, from).forEach(tell);
    team.reset((id) => hired.has(id) || !launched.has(id));
    roster();
    refeed(replay.list.slice(0, from));
    replay.i = from;
    replay.wait = 0.4;
    if (!userMoved) fit();
  }
  // What an event changes: a brief or a message puts someone to work, a report ends their task.
  function tell(e) {
    const to = res(e.to),
      from = res(e.from);
    if (e.kind === "report") replay.states[from] = "done";
    else if (e.kind === "launch" || e.kind === "user" || e.kind === "message") replay.states[to] = "working";
  }
  // Called with simulated time, so pause and speed also hold the script back.
  function playReplay(dt) {
    if (!replay.on || team.paused) return;
    replay.wait -= dt;
    if (replay.wait > 0) return;
    if (replay.i >= replay.list.length) {
      if (!team.walking() && replay.wait < -3) stopReplay();
      return;
    }
    const e = replay.list[replay.i],
      w = team.all[e.kind === "user" ? "user" : res(e.from)];
    if (w && w.busy && replay.wait > -14) return;
    if (team.list().filter((a) => a.busy).length > 4 && replay.wait > -14) return;
    $("rs").value = replay.i;
    $("rt").textContent = O.fmt(e.ts);
    visit(e);
    feed(e);
    tell(e);
    roster();
    replay.i++;
    const n = replay.list[replay.i],
      gap = n && e.ts && n.ts ? (new Date(n.ts) - new Date(e.ts)) / 1000 : 1;
    replay.wait = clamp(gap, 1.1, 2.8);
  }
  function stopReplay() {
    replay.on = false;
    replay.states = null;
    team.paused = false;
    $("replay").setAttribute("aria-pressed", "false");
    status(online);
    $("bar").hidden = true;
    team.reset();
    refeed(M.EV.filter((e) => TOLD.includes(e.kind)));
    roster();
    dirty = true;
    if (!userMoved) fit();
  }
  function pauseReplay() {
    team.paused = !team.paused;
    playIcon();
  }
  function playIcon() {
    $("rp").innerHTML = team.paused
      ? '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></svg>'
      : '<svg viewBox="0 0 16 16"><path d="M4 3h3v10H4zM9 3h3v10H9z"/></svg>';
    $("rp").setAttribute("aria-label", t(team.paused ? "Resume" : "Pause"));
  }
  $("replay").onclick = toggleReplay;
  $("rp").onclick = pauseReplay;
  $("rs").oninput = () => startReplay(+$("rs").value);
  $("rx").onclick = stopReplay;
  $("rspd").onclick = () => {
    team.speed = SPEEDS[(SPEEDS.indexOf(team.speed) + 1) % SPEEDS.length];
    $("rspd").textContent = team.speed + "×";
  };
  const update = team.update.bind(team);
  team.update = (dt) => {
    update(dt);
    playReplay(dt * team.speed);
  };

  // ---------- presentation ----------
  function togglePresent() {
    present = !present;
    document.body.classList.toggle("present", present);
    userMoved = false;
    if (present) {
      closeInfo();
      caption(t("Agents office"));
    } else fit();
    if (present && document.documentElement.requestFullscreen && !CAPTURE)
      document.documentElement.requestFullscreen().catch(() => {});
    else if (!present && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && present) togglePresent();
  });
  $("present").onclick = togglePresent;
  $("exit").onclick = togglePresent;
  $("fit").onclick = () => fit();

  // ---------- events ----------
  function handle(e) {
    if (e.kind === "node") {
      dirty = true;
      if (selected === e.node.id) showInfo(e.node.id);
      return;
    }
    if (e.kind === "alias") {
      const a = team.all[e.from];
      if (a) {
        const was = team.instant;
        team.instant = true;
        team.drop(e.from);
        team.instant = was;
      }
      dirty = true;
      return;
    }
    if (!TOLD.includes(e.kind)) return;
    M.EV.push(e);
    if (!replay.on) {
      feed(e);
      if (loaded) visit(e);
    }
  }
  // The past is not live: during a replay the light says so.
  let online = false;
  function status(on) {
    online = on;
    $("live").className = replay.on ? "past" : on ? "on" : "";
    $("live").lastChild.textContent = t(replay.on ? "replay" : on ? "live" : "reconnecting…");
  }
  window.addEventListener("orchestra-theme", () => {
    if (team.P) applyMood();
  });
  if (+Q.get("speed") > 0) {
    team.speed = +Q.get("speed");
    $("rspd").textContent = team.speed + "×";
  }
  resize();
  O.connect({ event: handle, status });
  setTimeout(() => {
    loaded = true;
    roster();
    if (Q.has("present")) togglePresent();
    if (Q.has("replay")) startReplay(0);
  }, 1500);
  // ?capture: no animation loop, the caller moves time by hand and gets the same frames every run.
  if (CAPTURE)
    window.office = {
      team,
      stage,
      goal,
      view,
      target,
      fit,
      focus,
      startReplay,
      visit,
      advance,
      step(dt, n = 1) {
        for (let i = 0; i < n; i++) advance(dt);
        draw();
      },
      look(yaw, pitch, dist, x, y, z) {
        userMoved = true;
        goal.yaw = view.yaw = yaw;
        goal.pitch = view.pitch = pitch;
        goal.dist = view.dist = dist;
        goal.target.set(x, y, z);
        target.copy(goal.target);
        off.x = off.y = view.ox = view.oy = 0;
        place();
        draw();
      },
    };
  else requestAnimationFrame(tick);
})();
