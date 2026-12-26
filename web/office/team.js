// The team at work: who sits where, who walks to whom, and what each person is doing right now.
// Everything runs on its own clock, so pausing or speeding up a replay affects walks and pauses alike.
(function () {
  const K = window.Office,
    F = K.plan,
    { clamp, lerp, smooth } = K,
    SPEED = 1.95,
    MAX_QUEUE = 3;
  const heading = (dx, dz) => Math.atan2(-dx, -dz),
    wrap = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

  K.Team = class {
    // hooks: state(id), robot(id), bubble(actor, visit), arrived(visit)
    constructor(stage, hooks) {
      this.stage = stage;
      this.hooks = hooks;
      this.all = {};
      this.leaving = [];
      this.now = 0;
      this.speed = 1;
      this.paused = false;
      this.tasks = [];
      this.P = null;
      this.follow = null;
      this.still = false;
    }
    after(sec, fn) {
      this.tasks.push({ at: this.now + sec, fn });
    }
    list() {
      return Object.values(this.all);
    }
    walking() {
      return this.list().some((a) => a.path) || this.leaving.length > 0;
    }

    // ---------- floor plan ----------
    layout(tree) {
      const P = (this.P = F.make(tree)),
        key = JSON.stringify([P.L, P.rows]),
        first = !this.key;
      if (key !== this.key) {
        this.key = key;
        this.stage.room.build(P);
        this.stage.fit(P.L);
      }
      Object.keys(this.all).forEach((id) => {
        if (!P.desks[id]) this.drop(id);
      });
      Object.entries(P.desks).forEach(([id, d]) => {
        let a = this.all[id];
        if (!a) {
          a = this.hire(id, d);
          if (!first && !this.instant) a.grow = 0;
          // Someone new comes in through the door, or stays out until the launch if only proposed.
          a.fresh = !this.still && !this.instant && (!first || this.hooks.state(id) === "proposed");
        }
        const moved = a.home && (a.home.x !== d.x || a.home.z !== d.z);
        a.home = d;
        if (moved && !this.still && !first)
          a.glide = {
            x: a.at.x - d.x,
            z: a.at.z - d.z,
            k: 0,
            hop: Math.abs(a.at.z - d.z) > 0.5 || Math.abs(a.at.x - d.x) > F.SPACING * 1.1,
          };
        if (first || this.still || !moved) a.at = { x: d.x, z: d.z };
        if (!a.path && !a.busy) this.seat(a);
      });
      this.stage.shadowDirty = true;
      this.stage.probeIn = first ? 1 : 80;
    }
    hire(id, d) {
      const role = id === "user" ? "you" : d.big ? "root" : "",
        bot = this.hooks.robot(id),
        S = this.stage.S,
        room = this.stage.room,
        person = new K.Person(room.M, id, role, bot),
        desk = room.makeDesk(id, d.big),
        chair = bot ? null : room.makeChair(id, d.big);
      this.stage.people.add(person.root);
      S.add(desk);
      if (chair) S.add(chair);
      const a = (this.all[id] = {
        id,
        person,
        desk,
        chair,
        bot,
        big: d.big,
        at: { x: d.x, z: d.z },
        pos: { x: d.x, z: d.z + K.SEAT },
        yaw: 0,
        sit: 1,
        roll: 0,
        swivel: 0,
        queue: [],
        busy: false,
        path: null,
        face: null,
        present: true,
        grow: 1,
        size: 1,
        slots: [null, null, null, null],
        code: Math.random() * 5,
        sheets: [],
      });
      return a;
    }
    drop(id) {
      const a = this.all[id];
      if (!a) return;
      delete this.all[id];
      if (this.follow === a) this.follow = null;
      a.gone = true;
      this.freeSlot(a);
      const S = this.stage.S;
      S.remove(a.desk);
      if (a.chair) S.remove(a.chair);
      a.desk.traverse((o) => {
        if (o.isMesh && !o.userData.shared) o.geometry.dispose();
      });
      this.clearSheets(a);
      this.hooks.dropped(a);
      if (a.present && !this.still && !this.instant && this.P) {
        a.path = F.reversed(
          F.enter(this.P, Object.assign({}, a.home, { row: Math.min(a.home.row, this.P.rows.length - 1) })),
        );
        a.sit = 0;
        a.carry = false;
        this.leaving.push(a);
      } else this.remove(a);
    }
    remove(a) {
      this.stage.people.remove(a.person.root);
      a.person.dispose();
    }
    seat(a) {
      a.sit = 1;
      a.roll = 0;
      a.pos.x = a.at.x;
      a.pos.z = a.at.z + K.SEAT;
      a.yaw = 0;
    }
    clearSheets(a) {
      a.sheets.forEach((s) => this.stage.S.remove(s.mesh));
      a.sheets = [];
    }
    // Everyone back to their desk, nothing pending. `present(id)` says who is already hired.
    reset(present) {
      this.tasks = [];
      this.leaving.forEach((a) => this.remove(a));
      this.leaving = [];
      this.follow = null;
      this.list().forEach((a) => {
        a.queue = [];
        a.busy = false;
        a.path = a.face = a.visitor = a.hold = null;
        a.carry = a.give = a.talk = false;
        a.slots.fill(null);
        a.present = present ? present(a.id) : true;
        a.fresh = false;
        a.size = a.present ? 1 : 0;
        a.grow = a.size;
        this.seat(a);
        this.clearSheets(a);
        this.hooks.dropped(a);
      });
    }

    // ---------- visits ----------
    visit(v) {
      const a = this.all[v.walker],
        d = this.all[v.to];
      if (!a || !d || a === d) return;
      if (v.kind === "launch" && (d.fresh || !d.present) && !this.still) this.arrive(d, 1.2);
      else d.present = true;
      if (a.fresh) this.arrive(a);
      if (!a.present) {
        a.present = true;
        a.size = 1;
      }
      if (a.queue.length >= MAX_QUEUE) a.queue.shift();
      a.queue.push(v);
      if (!a.busy) this.next(a);
    }
    arrive(a, delay = 0) {
      a.present = true;
      a.busy = true;
      a.fresh = false;
      a.waited = 0;
      a.size = 0;
      this.after(delay, () => {
        if (a.gone) return;
        a.sit = 0;
        a.path = F.enter(this.P, a.home);
        const p = a.path.pts[0];
        a.pos = { x: p.x, z: p.z };
        a.yaw = heading(a.path.pts[1].x - p.x, a.path.pts[1].z - p.z);
        a.size = 1;
        a.done = () => this.sitDown(a);
      });
    }
    freeSlot(a) {
      this.list()
        .concat(this.leaving)
        .forEach((h) =>
          h.slots.forEach((s, i) => {
            if (s === a) h.slots[i] = null;
          }),
        );
    }
    next(a) {
      const v = a.queue.shift();
      if (!v) {
        a.busy = false;
        if (this.follow === a) this.follow = null;
        return;
      }
      const host = this.all[v.to];
      if (!host || a.gone) return this.next(a);
      a.busy = true;
      // Nobody leaves while someone is on the way to see them. Visitors never wait, so two people cannot block each other.
      if (!this.still && a.slots.some(Boolean) && (a.held = a.held || 0) < 12) {
        a.held += 0.3;
        a.queue.unshift(v);
        return this.after(0.3, () => {
          if (!a.gone) this.next(a);
        });
      }
      a.held = 0;
      const spots = F.spots(host.home),
        order = (a.home.x < host.home.x - 0.1 ? [1, 0, 3, 2] : [0, 1, 2, 3]).filter(
          (i) => spots[i].x > this.P.L.minX + 0.9 && spots[i].x < this.P.L.maxX - 0.9,
        );
      let slot = order.find((i) => !host.slots[i]);
      // Nobody stands in the same place as someone else: with every spot taken, wait at one's own desk.
      if (slot === undefined) {
        if (this.follow === a) this.follow = null;
        a.tries = (a.tries || 0) + 1;
        if (a.tries < 40) {
          a.queue.unshift(v);
          return this.after(0.7, () => {
            if (!a.gone) this.next(a);
          });
        }
        slot = order[0] || 0;
      }
      a.tries = 0;
      host.slots[slot] = a;
      this.follow = a;
      this.hooks.start(v);
      const spot = spots[slot];
      a.carry = true;
      const arrive = () => {
        if (host.gone) {
          a.carry = false;
          return this.goBack(a);
        }
        // Someone at the desk turns round and takes the sheet from the visitor's hands; an empty desk gets it laid down.
        const side = spot.x < host.home.x ? -1 : 1,
          drop = this.landing(host, side),
          here = () => !host.gone && host.present && !host.path && host.sit > 0.95;
        a.face = here()
          ? { x: host.home.x, z: host.home.z + K.SEAT }
          : { x: host.home.x + drop.dx, z: host.home.z + drop.dz };
        if (here()) host.visitor = a;
        a.talk = true;
        this.hooks.bubble(a, v);
        this.after(0.5, () => {
          a.give = true;
        });
        this.after(0.75, () => {
          if (here() && !a.gone) host.hold = { p: new THREE.Vector3(), k: 0, on: true, from: a };
        });
        this.after(1.3, () => {
          if (!a.gone && !host.gone) this.handOver(a, host, drop, here() && host.hold ? host : a);
        });
        this.after(1.7, () => {
          a.give = false;
        });
        this.after(4.1, () => {
          a.face = null;
          a.talk = false;
          if (host.visitor === a) host.visitor = null;
          host.slots[slot] = null;
          if (a.gone) return;
          this.goBack(a);
        });
      };
      if (this.still) {
        a.sit = 0;
        a.pos = { x: spot.x, z: spot.z };
        a.yaw = heading(host.home.x - spot.x, host.home.z + K.SEAT - spot.z);
        a.roll = 1;
        return arrive();
      }
      a.away = F.route(this.P, a.home, host.home, spot);
      a.path = a.away;
      a.done = arrive;
    }
    goBack(a) {
      if (this.still) {
        this.seat(a);
        return this.next(a);
      }
      const p = a.away;
      a.path = F.reversed(p);
      a.done = () => this.sitDown(a);
    }
    sitDown(a) {
      a.pos = { x: a.home.x, z: a.home.z + K.SEAT + 0.1 };
      a.settle = true;
    }
    // Where a sheet ends up: on the free side of the keyboard, next to whoever brought it.
    landing(host, side) {
      const n = host.sheets.filter((s) => s.side === side).length;
      return {
        side,
        dx: (side > 0 ? 0.42 : host.big ? -0.45 : -0.36) + Math.sin(n * 2.1) * 0.02,
        dz: (side > 0 ? 0.14 : 0.05) + Math.cos(n * 1.7) * 0.02,
        y: 0.777 + Math.min(n, 9) * 0.004,
        r: Math.sin(n * 3.7) * 0.18,
      };
    }
    // The sheet leaves the visitor: `by` holds it for a moment, then puts it down.
    handOver(a, host, drop, by) {
      a.carry = false;
      const m = a.person.paper.clone();
      m.visible = true;
      m.matrixAutoUpdate = true;
      m.scale.setScalar(1);
      a.person.paper.getWorldPosition(m.position);
      a.person.paper.getWorldQuaternion(m.quaternion);
      this.stage.S.add(m);
      const sheet = Object.assign(
        { mesh: m, k: 0, wait: by === a ? 0.1 : 0.32, from: m.position.clone(), q: m.quaternion.clone() },
        drop,
      );
      host.sheets.push(sheet);
      if (by === a) a.hold = { p: m.position.clone(), k: 0, on: true, sheet };
      else host.hold.sheet = sheet;
      if (host.sheets.length > 10) this.stage.S.remove(host.sheets.shift().mesh);
    }
    // Keeps the hand of `a` on the edge of the sheet it takes, carries and puts down.
    holding(a, k) {
      const h = a.hold;
      if (!h) return null;
      if (h.sheet && h.sheet.k >= 1) h.on = false;
      if (h.from && !h.sheet && (h.from.gone || !h.from.carry)) h.on = false;
      if (h.on) {
        if (h.sheet) h.p.copy(h.sheet.mesh.position);
        else h.from.person.paper.getWorldPosition(h.p);
        const dx = a.pos.x - h.p.x,
          dz = a.pos.z - h.p.z,
          d = Math.hypot(dx, dz) || 1,
          grip = 0.13 * (1 - (h.sheet ? h.sheet.k : 0) * 0.7);
        h.p.x += (dx / d) * grip;
        h.p.z += (dz / d) * grip;
        h.p.y += h.sheet ? 0.03 * h.sheet.k : 0;
      }
      h.k += ((h.on ? 1 : 0) - h.k) * k(h.on ? 6.5 : 4);
      if (!h.on && h.k < 0.02) a.hold = null;
      return a.hold;
    }

    // ---------- time ----------
    update(real) {
      const dt = this.paused ? 0 : Math.min(real, 0.25) * this.speed;
      this.now += dt;
      const due = this.tasks.filter((t) => t.at <= this.now);
      if (due.length) {
        this.tasks = this.tasks.filter((t) => t.at > this.now);
        due.sort((a, b) => a.at - b.at).forEach((t) => t.fn());
      }
      const all = this.list();
      all.forEach((a) => this.step(a, dt, real));
      this.leaving = this.leaving.filter((a) => {
        this.step(a, dt, real);
        if (a.path) return true;
        this.remove(a);
        return false;
      });
    }
    step(a, dt, real) {
      const ease = (v, t = dt) => 1 - Math.exp(-v * t),
        home = a.home,
        spun = a.spin || 0,
        // A body has weight: it starts to turn, turns at a human pace and stops, without swinging past.
        turn = (to) => {
          const wish = clamp(wrap(to - a.yaw) * 6, -4.4, 4.4);
          a.spin = spun + (wish - spun) * ease(16);
          a.yaw += a.spin * dt;
        };
      a.spin = 0;
      if (a.glide && !a.gone) {
        a.glide.k = Math.min(1, a.glide.k + real / 1.1);
        const q = a.glide.hop ? (a.glide.k < 0.5 ? 1 : 0) : 1 - smooth(0, 1, a.glide.k);
        const nx = home.x + a.glide.x * q,
          nz = home.z + a.glide.z * q;
        if (!a.path && a.sit > 0.5) {
          a.pos.x += nx - a.at.x;
          a.pos.z += nz - a.at.z;
        }
        a.at.x = nx;
        a.at.z = nz;
        if (a.glide.k >= 1) a.glide = null;
      }
      // A long move would cross other desks: fold up here, unfold there.
      const fold = a.glide && a.glide.hop ? smooth(0, 1, Math.abs(a.glide.k - 0.5) * 2) : 1;
      // getting up: the chair rolls back, the person rises, then walks; the reverse on the way back
      const wantSeat = !a.path && !a.busy ? true : a.settle;
      a.roll += ((a.path || (a.busy && !a.settle && a.sit < 0.5) ? 1 : 0) - a.roll) * ease(a.settle ? 4.5 : 6);
      if (a.path && a.sit > 0) {
        a.sit = Math.max(0, a.sit - dt / 0.6);
        a.pos.z = lerp(a.at.z + K.SEAT + 0.1, a.at.z + K.SEAT, smooth(0, 1, a.sit));
        turn(0);
      } else if (wantSeat && a.sit < 1) {
        turn(0);
        if (Math.abs(wrap(a.yaw)) < 0.35) a.sit = Math.min(1, a.sit + dt / 0.65);
        a.pos.x = lerp(a.pos.x, a.at.x, ease(8));
        a.pos.z = lerp(a.pos.z, a.at.z + lerp(K.SEAT + 0.1, K.SEAT, a.sit), ease(8));
        if (a.sit >= 1 && a.settle) {
          a.settle = false;
          this.next(a);
        }
      }
      let moved = 0;
      if (a.path && a.sit <= 0) {
        const p = a.path,
          rush = a.queue.length ? 1.25 : 1,
          way = F.along(p, Math.min(p.len, p.s + 0.3)),
          // one turns first and walks afterwards, not sideways
          facing = Math.hypot(way.dx, way.dz) > 1e-4 ? Math.abs(wrap(heading(way.dx, way.dz) - a.yaw)) : 0,
          target =
            SPEED *
            rush *
            this.yield(a, dt) *
            clamp((p.len - p.s + 0.06) / 0.55, 0.12, 1) *
            clamp(1.35 - facing, 0.12, 1);
        a.v = (a.v || 0) + (target - (a.v || 0)) * ease(5);
        const s0 = p.s;
        p.s = Math.min(p.len, p.s + a.v * dt);
        moved = p.s - s0;
        const q = F.along(p, p.s),
          ahead = F.along(p, Math.min(p.len, p.s + 0.3));
        this.pass(a, q, dt);
        a.pos.x = q.x + a.side * Math.cos(a.yaw);
        a.pos.z = q.z - a.side * Math.sin(a.yaw);
        if (Math.hypot(ahead.dx, ahead.dz) > 1e-4) turn(heading(ahead.dx, ahead.dz));
        if (p.s >= p.len) {
          a.path = null;
          a.v = 0;
          const f = a.done;
          a.done = null;
          if (f) f();
        }
      } else a.v = 0;
      if (a.face && !a.path) turn(heading(a.face.x - a.pos.x, a.face.z - a.pos.z));
      if (a.gone && !a.path) return;
      // turn the chair towards a visitor, without spinning all the way round
      const g = a.visitor,
        seated = a.sit > 0.95,
        sat = smooth(0.55, 1, a.sit);
      let look = 0;
      if (g && seated) {
        const w = wrap(heading(g.pos.x - a.pos.x, g.pos.z - a.pos.z));
        a.swivel += (clamp(w, -0.95, 0.95) - a.swivel) * ease(4);
        look = clamp(w - a.swivel, -1, 1);
      } else a.swivel += (0 - a.swivel) * ease(3.2);
      const state = this.hooks.state(a.id);
      a.state = state;
      const r = a.person.root,
        y = this.height(a.pos.z),
        vis = a.present && !a.fresh && (state !== "proposed" || a.busy);
      if (a.fresh && state !== "proposed" && (a.waited = (a.waited || 0) + dt) > 1.6) this.arrive(a);
      r.visible = vis && a.size > 0.01;
      r.position.set(a.pos.x, y, a.pos.z);
      r.rotation.y = a.yaw + a.swivel * sat;
      a.person.update(dt, {
        sit: smooth(0, 1, a.sit),
        // turning on the spot takes small steps too
        moved: a.sit > 0 ? moved : Math.max(moved, Math.abs(a.spin) * dt * 0.13),
        state: a.id === "user" ? "idle" : state,
        look,
        carry: a.carry,
        give: a.give ? 1 : 0,
        talk: a.talk || (g && seated),
        hold: this.holding(a, ease),
        reduced: this.still,
      });
      if (a.gone) return;
      a.grow = a.present ? Math.min(1, a.grow + real / 0.5) : Math.max(0, a.grow - real / 0.3);
      a.desk.visible = a.grow > 0.01;
      if (a.chair) a.chair.visible = a.desk.visible;
      const q = smooth(0, 1, a.grow) * fold;
      a.desk.position.set(a.at.x, 0, a.at.z);
      a.desk.scale.set(1, Math.max(0.001, q), 1);
      r.scale.setScalar(a.person.rig.tall * (a.sit > 0.5 ? Math.max(0.001, fold) : 1));
      a.sheets.forEach((s) => (s.mesh.visible = fold > 0.6));
      if (a.chair) {
        a.chair.position.set(a.at.x, 0, a.at.z + K.SEAT + a.roll * 0.46);
        a.chair.rotation.y = a.swivel * sat + a.roll * 0.5 * (1 - sat);
        a.chair.scale.setScalar(Math.max(0.001, q));
      }
      const u = a.desk.userData.screen,
        on = vis && state === "working";
      u.uCode.value += ((on ? 1 : 0) - u.uCode.value) * ease(4, real);
      if (on && !this.still) {
        a.code += dt;
        const line = a.code * 1.1;
        u.uScroll.value = ((Math.floor(line) + smooth(0.6, 1, line % 1)) * 16) / 1024;
      }
      const sign = (v, yes) => {
        v.value += ((yes ? 1 : 0) - v.value) * ease(5, real);
      };
      sign(u.uDone, state === "done");
      sign(u.uNeeds, state === "needs");
      u.uTint.value.setHex(state === "needs" ? 0x8a3324 : state === "done" ? 0x1d4034 : 0x18222f).convertSRGBToLinear();
      u.uGain.value = this.stage.m.screen;
      a.sheets.forEach((s) => {
        if (s.k >= 1 && !a.glide) return;
        if (s.wait > 0) {
          s.wait -= dt;
          return;
        }
        s.k = Math.min(1, s.k + dt / 0.75);
        const e = smooth(0, 1, s.k);
        s.mesh.position.set(
          lerp(s.from.x, a.at.x + s.dx, e),
          lerp(s.from.y, s.y, e) + Math.sin(Math.PI * e) * 0.05,
          lerp(s.from.z, a.at.z + s.dz, e),
        );
        s.mesh.quaternion.copy(s.q).slerp(FLAT.setFromEuler(EUL.set(0, s.r, 0)), e);
      });
    }
    height(z) {
      const m = this.P.L.maxZ;
      return z < m + 0.25 ? 0 : z > m + 1.1 ? K.LAWN + 0.03 : lerp(0, K.LAWN + 0.03, smooth(m + 0.25, m + 1.1, z));
    }
    // Two people walking towards each other both step to their right.
    pass(a, q, dt) {
      let want = 0;
      const rest = a.path.len - a.path.s;
      this.list().forEach((b) => {
        if (b === a || !b.path || b.sit > 0 || rest < 0.5 || a.path.s < 0.5) return;
        const d = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z),
          f = F.along(b.path, b.path.s);
        if (d < 1.9 && f.dx * q.dx + f.dz * q.dz < 0) want = 0.24;
      });
      a.side = (a.side || 0) + (want - (a.side || 0)) * (1 - Math.exp(-5 * dt));
      if (rest < 0.5) a.side *= rest / 0.5;
    }
    // Slows down behind someone, or lets the other go first at a crossing; never for long, so nobody gets stuck.
    yield(a, dt) {
      const q = F.along(a.path, a.path.s),
        l = Math.hypot(q.dx, q.dz) || 1;
      let k = 1;
      this.list().forEach((b) => {
        if (b === a || !b.path || b.sit > 0) return;
        const dx = b.pos.x - a.pos.x,
          dz = b.pos.z - a.pos.z,
          d = Math.hypot(dx, dz);
        if (d > 1.15 || d < 0.01) return;
        if ((dx * q.dx + dz * q.dz) / (d * l) > 0.45 && !(b.waits > 0.05 && a.id < b.id))
          k = Math.min(k, clamp((d - 0.5) / 0.65, 0.05, 1));
      });
      a.waits = k < 0.7 ? (a.waits || 0) + dt : Math.max(0, (a.waits || 0) - dt * 0.5);
      return a.waits > 1.6 ? 1 : k;
    }
  };
  const FLAT = new THREE.Quaternion(),
    EUL = new THREE.Euler();
})();
