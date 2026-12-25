// Where desks go and how people walk between them. Pure geometry: no rendering, no page.
(function () {
  const K = window.Office,
    { clamp } = K;
  const SPACING = 2.95,
    PITCH = 4.05,
    AISLE = 2.2,
    BEHIND = 1.62, // just clear of the chairs of a row, even rolled back
    LANE = 0.3,
    USER_Z = -12.2,
    ROOT_Z = -6.8,
    MIN_Z = -16,
    MAX_PER_ROW = 9,
    HALLWAY = -8.15; // HALLWAY: between the glass screens and the first row
  const SCREENS = { x: 3.75, w: 2.7, z: -9.05 };
  const half = (big) => (big ? 1.05 : 0.8);

  // tree: {root, kids: {id: [ids in order]}}. Returns desks {id: {x, z, big, row}}, rows and room limits.
  function plan(tree) {
    const { root, kids } = tree,
      levels = [],
      seen = new Set([root]),
      width = {};
    const leaves = (id, d) =>
      (width[id] =
        d > 20 || !(kids[id] || []).length
          ? 1
          : kids[id].reduce((s, k) => (seen.has(k) ? s : (seen.add(k), s + leaves(k, d + 1))), 0) || 1);
    const total = leaves(root, 0),
      desks = {},
      rows = [{ z: USER_Z, ids: ["user"] }],
      placed = new Set();
    const walk = (id, x0, d) => {
      if (d > 20 || placed.has(id)) return;
      placed.add(id);
      (levels[d] = levels[d] || []).push({ id, x: x0 + (width[id] * SPACING) / 2 });
      let x = x0;
      (kids[id] || []).forEach((k) => {
        if (placed.has(k)) return;
        walk(k, x, d + 1);
        x += (width[k] || 1) * SPACING;
      });
    };
    walk(root, (-total * SPACING) / 2, 0);
    let z = ROOT_Z;
    levels.forEach((level) => {
      // Desks sit under their parent while that fits; a crowded level wraps onto several rows instead of stretching the room.
      const roomy = total <= MAX_PER_ROW,
        per = roomy ? level.length : clamp(Math.ceil(Math.sqrt(level.length * 2.2)), 5, MAX_PER_ROW);
      for (let i = 0; i < level.length; i += per) {
        const part = level.slice(i, i + per),
          r = rows.length;
        part.forEach(
          (n, k) =>
            (desks[n.id] = { x: roomy ? n.x : (k - (part.length - 1) / 2) * SPACING, z, row: r, big: n.id === root }),
        );
        rows.push({ z, ids: part.map((n) => n.id) });
        z += PITCH;
      }
    });
    desks.user = { x: 0, z: USER_Z, row: 0, big: true };
    let reach = 5.5;
    Object.values(desks).forEach((d) => (reach = Math.max(reach, Math.abs(d.x) + half(d.big) + 0.6)));
    const last = rows[rows.length - 1].z,
      L = { minX: -reach - 1.9, maxX: reach + 1.7, minZ: MIN_Z, maxZ: Math.max(last + AISLE + 0.95, -1) };
    rows.forEach((r) => {
      const xs = r.ids.map((id) => desks[id].x);
      r.x0 = Math.min(...xs);
      r.x1 = Math.max(...xs);
    });
    return { desks, rows, L, door: doorway(rows, desks, L) };
  }
  // The way in: a gap in the last row, as close to the right as possible without hugging the edge.
  function doorway(rows, desks, L) {
    const f = free(obstacles({ rows, desks }, rows.length - 1), L),
      g = f[f.length - 1];
    return { x: clamp(L.maxX - 3, g[0] + 0.2, g[1] - 0.2), z: L.maxZ };
  }
  // Free x intervals of a row of obstacles {x, half}.
  function free(list, L) {
    const cut = list.map((d) => [d.x - d.half - 0.32, d.x + d.half + 0.32]).sort((a, b) => a[0] - b[0]),
      out = [];
    let x = L.minX + 1.1;
    cut.forEach(([a, b]) => {
      if (a - x > 0.45) out.push([x, a]);
      x = Math.max(x, b);
    });
    if (L.maxX - 1.3 - x > 0.2) out.push([x, L.maxX - 1.3]);
    return out.length ? out : [[L.minX + 1.1, L.minX + 1.6]];
  }
  const obstacles = (P, r) => P.rows[r].ids.map((id) => ({ x: P.desks[id].x, half: half(P.desks[id].big) }));
  const screens = [-1, 1].map((s) => ({ x: s * SCREENS.x, half: SCREENS.w / 2 }));

  // Shortest way from aisle to aisle: cross every row in between through one of its gaps (dynamic programming over gaps).
  function crossings(P, rowA, xa, rowB, xb) {
    const step = rowB > rowA ? 1 : -1,
      bars = [];
    for (let r = rowA; r !== rowB; r += step) {
      const lower = step > 0 ? r + 1 : r,
        desks = {
          z: P.rows[lower].z,
          to: step > 0 ? P.rows[lower].z + AISLE : lower === 1 ? HALLWAY : P.rows[lower - 1].z + AISLE,
          gaps: free(obstacles(P, lower), P.L),
        },
        here = [desks],
        glass = { z: SCREENS.z, to: step > 0 ? HALLWAY : USER_Z + AISLE, gaps: free(screens, P.L) };
      if (lower === 1) {
        if (step > 0) here.unshift(glass);
        else here.push(glass);
      }
      bars.push(...here);
    }
    let states = [{ x: xa, cost: 0, path: [] }];
    bars.forEach((b) => {
      const next = [];
      b.gaps.forEach(([g0, g1]) => {
        let best = null;
        states.forEach((s) =>
          [s.x, xb, (g0 + g1) / 2].forEach((want) => {
            const m = Math.min(0.4, (g1 - g0) / 2),
              x = clamp(want, g0 + m, g1 - m),
              c = s.cost + Math.abs(x - s.x);
            if (!best || c + Math.abs(x - xb) * 0.999 < best.cost + Math.abs(best.x - xb) * 0.999)
              best = { x, cost: c, path: s.path.concat([{ x, to: b.to, lo: g0 + m, hi: g1 - m }]) };
          }),
        );
        if (best) next.push(best);
      });
      states = next;
    });
    let best = null;
    states.forEach((s) => {
      const c = s.cost + Math.abs(s.x - xb);
      if (!best || c < best.c) best = { c, path: s.path };
    });
    // Of all the ways of the same length, the one that moves aside at once: no weaving from aisle to aisle.
    const way = best.path;
    for (let i = way.length - 1; i >= 0; i--) {
      const from = i ? way[i - 1].x : xa,
        next = i < way.length - 1 ? way[i + 1].x : xb,
        x = clamp(next, way[i].lo, way[i].hi),
        cost = (v) => Math.abs(v - from) + Math.abs(next - v);
      if (cost(x) < cost(way[i].x) + 0.01) way[i].x = x;
    }
    return way;
  }
  // Turns a list of corner points into a path that keeps to the right and rounds its corners.
  function lanes(pts) {
    const q = pts.filter((p, i) => !i || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.02),
      n = q.length;
    if (n < 3) return q;
    return q.map((p, i) => {
      if (!i || i === n - 1 || p.fixed) return p;
      const a = q[i - 1],
        b = q[i + 1],
        d1 = Math.hypot(p.x - a.x, p.z - a.z),
        d2 = Math.hypot(b.x - p.x, b.z - p.z),
        o1 = [-(p.z - a.z) / d1, (p.x - a.x) / d1],
        o2 = [-(b.z - p.z) / d2, (b.x - p.x) / d2],
        dot = o1[0] * o2[0] + o1[1] * o2[1],
        k = LANE / Math.max(0.5, 1 + dot);
      return { x: p.x + (o1[0] + o2[0]) * k, z: p.z + (o1[1] + o2[1]) * k };
    });
  }
  function round(pts, radius = 0.6) {
    const keep = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = keep[keep.length - 1],
        b = pts[i],
        c = pts[i + 1];
      if (
        Math.hypot(b.x - a.x, b.z - a.z) > 0.04 &&
        Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) > 2e-3
      )
        keep.push(b);
    }
    keep.push(pts[pts.length - 1]);
    if (keep.length < 3) return keep;
    const out = [keep[0]];
    for (let i = 1; i < keep.length - 1; i++) {
      const a = keep[i - 1],
        b = keep[i],
        c = keep[i + 1],
        l1 = Math.hypot(b.x - a.x, b.z - a.z),
        l2 = Math.hypot(c.x - b.x, c.z - b.z),
        r = Math.min(radius, l1 * 0.48, l2 * 0.48),
        p = { x: b.x + ((a.x - b.x) / l1) * r, z: b.z + ((a.z - b.z) / l1) * r },
        q = { x: b.x + ((c.x - b.x) / l2) * r, z: b.z + ((c.z - b.z) / l2) * r };
      for (let k = 0; k <= 8; k++) {
        const u = k / 8,
          v = 1 - u;
        out.push({ x: v * v * p.x + 2 * u * v * b.x + u * u * q.x, z: v * v * p.z + 2 * u * v * b.z + u * u * q.z });
      }
    }
    out.push(keep[keep.length - 1]);
    return out;
  }
  // Leaves the desk sideways, so nobody walks through their own chair.
  const seat = (d) => ({ x: d.x, z: d.z + K.SEAT + 0.1 });
  function exit(P, d, towards, level = AISLE) {
    const h = 0.72,
      right = d.x + h < P.L.maxX - 0.8,
      s = towards < d.x - 0.05 || !right ? -1 : 1;
    return [seat(d), { x: d.x + s * h, z: d.z + 1.12, fixed: true }, { x: d.x + s * h, z: d.z + level }];
  }
  // from: a desk. to: a desk plus the spot where the visitor stands.
  // The aisle of a row lies behind it. Someone heading for the rows in front, or coming from them, has no business
  // going all the way there: that would be a walk to the middle of the aisle and a turn on the heel.
  function route(P, from, to, spot) {
    const cross = crossings(P, from.row, from.x, to.row, spot.x),
      first = cross.length ? cross[0].x : spot.x,
      // which side of the chair to leave by: that of the first gap or, when it lies straight ahead, that of the lane
      side = Math.abs(first - from.x) > 0.5 || !cross.length ? first : from.x + (to.row > from.row ? -1 : 1),
      forth = to.row < from.row,
      beside = forth && Math.abs(first - from.x) < 1.9,
      level = beside ? 1.2 : forth ? BEHIND : AISLE,
      pts = exit(P, from, side, level).slice(0, beside ? 2 : 3);
    let z = from.z + level;
    cross.forEach((c, i) => {
      pts.push({ x: c.x, z });
      z = c.to;
      if (to.row > from.row && i === cross.length - 1) {
        if (Math.abs(c.x - spot.x) < 0.9) return;
        z = Math.max(spot.z, to.z + BEHIND);
        pts.push({ x: c.x, z }, { x: spot.x, z });
      } else pts.push({ x: c.x, z });
    });
    if (to.row <= from.row) pts.push({ x: spot.x, z: to.z + AISLE });
    pts.push({ x: spot.x, z: spot.z });
    return track(round(lanes(pts)));
  }
  function enter(P, d) {
    const last = P.rows.length - 1,
      z0 = P.rows[last].z + AISLE,
      cross = crossings(P, last, P.door.x, d.row, d.x),
      pts = [
        { x: P.door.x, z: P.L.maxZ + 13 },
        { x: P.door.x, z: z0 },
      ];
    let z = z0;
    cross.forEach((c) => {
      pts.push({ x: c.x, z });
      z = c.to;
      pts.push({ x: c.x, z });
    });
    const back = exit(P, d, cross.length ? cross[cross.length - 1].x : P.door.x).reverse();
    return track(round(lanes(pts.concat(back))));
  }
  function track(pts) {
    const L = [0];
    for (let i = 1; i < pts.length; i++)
      L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    return { pts, L, len: L[L.length - 1], s: 0 };
  }
  const reversed = (t) => track(t.pts.slice().reverse());
  function along(t, s) {
    const L = t.L;
    let i = 1;
    while (i < L.length - 1 && L[i] < s) i++;
    const f = clamp((s - L[i - 1]) / Math.max(L[i] - L[i - 1], 1e-6), 0, 1),
      a = t.pts[i - 1],
      b = t.pts[i];
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, dx: b.x - a.x, dz: b.z - a.z };
  }
  // Where a visitor can stand at someone's desk: right, left, then behind either shoulder.
  const spots = (d) => {
    const w = half(d.big) + 0.22;
    return [
      { x: d.x + w, z: d.z + 0.72 },
      { x: d.x - w, z: d.z + 0.72 },
      { x: d.x + 0.85, z: d.z + 1.75 },
      { x: d.x - 0.85, z: d.z + 1.75 },
    ];
  };

  K.plan = { make: plan, route, enter, reversed, along, spots, seat, track, half, SCREENS, AISLE, SPACING, USER_Z };
})();
