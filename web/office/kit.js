// Small modelling kit shared by the office modules: seeded random numbers, colours, procedural
// textures, and a "bag" that merges many small shapes into one mesh so the room stays cheap to draw.
(function () {
  const K = (window.Office = window.Office || {});

  K.hash = (s) => {
    let h = 0;
    for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return (h ^ (h >>> 16)) >>> 1;
  };
  K.rng = (seed) => {
    let a = seed >>> 0 || 1;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  K.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  K.lerp = (a, b, k) => a + (b - a) * k;
  K.smooth = (a, b, v) => {
    const t = K.clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  K.angLerp = (a, b, k) => {
    const d = ((((b - a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    return a + d * k;
  };

  // Colours are written as sRGB hex and used in linear space.
  const colours = {};
  K.C = (hex) => colours[hex] || (colours[hex] = new THREE.Color(hex).convertSRGBToLinear());

  K.canvas = (w, h, draw) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    return c;
  };
  K.texture = (canvas, o = {}) => {
    const t = new THREE.CanvasTexture(canvas);
    if (o.srgb !== false) t.encoding = THREE.sRGBEncoding;
    if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = o.anisotropy || 8;
    return t;
  };
  // A cut-out texture whose colour continues under the transparent pixels: a 2D canvas stores
  // premultiplied colour, so its transparent pixels are black and leave dark fringes once mipmapped.
  K.cutout = (size, base, draw) => {
    const colour = K.canvas(size, size, (g) => {
      g.fillStyle = base;
      g.fillRect(0, 0, size, size);
      draw(g, size, true);
    })
      .getContext("2d")
      .getImageData(0, 0, size, size).data;
    const mask = K.canvas(size, size, (g) => draw(g, size, false))
      .getContext("2d")
      .getImageData(0, 0, size, size).data;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const s = (y * size + x) * 4,
          d = ((size - 1 - y) * size + x) * 4;
        data[d] = colour[s];
        data[d + 1] = colour[s + 1];
        data[d + 2] = colour[s + 2];
        data[d + 3] = mask[s + 3];
      }
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.encoding = THREE.sRGBEncoding;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };

  // Tileable value noise, 0..1, as a Float32Array of size*size.
  K.noise = (size, cells, seed, octaves = 4) => {
    const out = new Float32Array(size * size);
    let amp = 1,
      sum = 0;
    for (let o = 0; o < octaves; o++) {
      const n = cells << o,
        r = K.rng(seed + o * 977),
        g = new Float32Array(n * n);
      for (let i = 0; i < g.length; i++) g[i] = r();
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * n,
            fy = (y / size) * n,
            ix = fx | 0,
            iy = fy | 0,
            u = fx - ix,
            v = fy - iy,
            a = u * u * (3 - 2 * u),
            b = v * v * (3 - 2 * v),
            jx = (ix + 1) % n,
            jy = (iy + 1) % n;
          out[y * size + x] +=
            amp *
            ((g[iy * n + ix] * (1 - a) + g[iy * n + jx] * a) * (1 - b) +
              (g[jy * n + ix] * (1 - a) + g[jy * n + jx] * a) * b);
        }
      sum += amp;
      amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i] /= sum;
    return out;
  };

  // ---------- shapes ----------
  const cache = {};
  const memo = (key, make) => cache[key] || (cache[key] = make());
  K.box = (w, h, d) => memo(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
  K.cyl = (rt, rb, h, seg = 16, open = false) =>
    memo(`c${rt}|${rb}|${h}|${seg}|${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
  K.ball = (r, ws = 16, hs = 12) => memo(`s${r}|${ws}|${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
  K.rbox = (w, h, d, r = 0.02, seg = 1) =>
    memo(`r${w}|${h}|${d}|${r}|${seg}`, () => {
      const s = seg * 2 + 1,
        g = new THREE.BoxGeometry(1, 1, 1, s, s, s),
        p = g.attributes.position,
        n = g.attributes.normal,
        half = 0.5 / s,
        v = new THREE.Vector3();
      r = Math.min(r, w / 2, h / 2, d / 2);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const sx = Math.sign(v.x),
          sy = Math.sign(v.y),
          sz = Math.sign(v.z);
        v.set(v.x - sx * half, v.y - sy * half, v.z - sz * half).normalize();
        p.setXYZ(i, sx * (w / 2 - r) + v.x * r, sy * (h / 2 - r) + v.y * r, sz * (d / 2 - r) + v.z * r);
        n.setXYZ(i, v.x, v.y, v.z);
      }
      return g;
    });
  // Surface of revolution from [radius, y] pairs.
  K.lathe = (pts, seg = 20) =>
    memo(`l${JSON.stringify(pts)}|${seg}`, () => {
      const g = new THREE.LatheGeometry(
        pts.map(([x, y]) => new THREE.Vector2(x, y)),
        seg,
      );
      g.computeVertexNormals();
      weld(g, seg, pts.length);
      return g;
    });
  // LatheGeometry duplicates its seam; average the two normals so no line shows there.
  function weld(g, seg, rows) {
    const n = g.attributes.normal;
    for (let j = 0; j < rows; j++) {
      const a = j,
        b = seg * rows + j,
        x = n.getX(a) + n.getX(b),
        y = n.getY(a) + n.getY(b),
        z = n.getZ(a) + n.getZ(b),
        l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
  }
  // Limb segment hanging from y=0 to y=-len, with round ends.
  K.limb = (r0, r1, len, seg = 10) => {
    const pts = [];
    for (let i = 0; i <= 4; i++) {
      const a = (-Math.PI / 2) * (1 - i / 4);
      pts.push([Math.max(0.0005, Math.cos(a) * r1), -len + Math.sin(a) * r1]);
    }
    for (let i = 0; i <= 4; i++) {
      const a = (Math.PI / 2) * (i / 4);
      pts.push([Math.max(0.0005, Math.cos(a) * r0), Math.sin(a) * r0]);
    }
    return K.lathe(pts, seg);
  };
  // Tapered tube through points: branches, lamp arms, stems.
  K.tube = (pts, radii, seg = 6) => {
    const g = new THREE.BufferGeometry(),
      P = [],
      N = [],
      U = [],
      I = [],
      up = new THREE.Vector3(),
      t = new THREE.Vector3(),
      a = new THREE.Vector3(),
      b = new THREE.Vector3();
    let len = 0;
    pts.forEach((p, i) => {
      t.copy(pts[Math.min(i + 1, pts.length - 1)])
        .sub(pts[Math.max(i - 1, 0)])
        .normalize();
      if (i) len += p.distanceTo(pts[i - 1]);
      up.set(0, 0, 1);
      if (Math.abs(t.z) > 0.9) up.set(1, 0, 0);
      a.crossVectors(up, t).normalize();
      b.crossVectors(t, a);
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2,
          c = Math.cos(an),
          s = Math.sin(an),
          nx = a.x * c + b.x * s,
          ny = a.y * c + b.y * s,
          nz = a.z * c + b.z * s;
        P.push(p.x + nx * radii[i], p.y + ny * radii[i], p.z + nz * radii[i]);
        N.push(nx, ny, nz);
        U.push(k / seg, len);
      }
      if (i)
        for (let k = 0; k < seg; k++) {
          const q = (i - 1) * (seg + 1) + k,
            r = q + seg + 1;
          I.push(q, q + 1, r, q + 1, r + 1, r);
        }
    });
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    return g;
  };

  const M4 = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    E = new THREE.Euler(),
    ONE = new THREE.Vector3(1, 1, 1),
    VP = new THREE.Vector3(),
    VS = new THREE.Vector3();
  K.at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
    new THREE.Matrix4().compose(VP.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, "YXZ")), VS.set(sx, sy, sz));

  // Collects shapes with a colour each, then becomes a single mesh.
  K.Bag = class {
    constructor() {
      this.p = [];
      this.n = [];
      this.c = [];
      this.u = [];
      this.i = [];
      this.k = 0;
      this.base = null;
    }
    // Everything added inside fn is placed relative to m.
    within(m, fn) {
      const old = this.base;
      this.base = old ? old.clone().multiply(m) : m;
      fn(this);
      this.base = old;
      return this;
    }
    add(geo, colour, m, o = {}) {
      const mat = m
        ? this.base
          ? M4.multiplyMatrices(this.base, m)
          : M4.copy(m)
        : this.base
          ? M4.copy(this.base)
          : M4.identity();
      const nm = new THREE.Matrix3().getNormalMatrix(mat),
        pos = geo.attributes.position,
        nor = geo.attributes.normal,
        uv = geo.attributes.uv,
        own = geo.attributes.color;
      const col = colour && colour.isColor ? colour : K.C(colour === undefined ? 0xffffff : colour),
        v = new THREE.Vector3(),
        w = new THREE.Vector3(),
        s = o.grain || 0;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        w.fromBufferAttribute(nor, i);
        // Box projection, so wood grain keeps its real size on every board and runs along its long side.
        if (s) {
          const ax = Math.abs(w.x),
            ay = Math.abs(w.y),
            az = Math.abs(w.z);
          let a, b;
          if (ay >= ax && ay >= az) {
            a = v.x;
            b = v.z;
          } else if (ax >= az) {
            a = v.z;
            b = v.y;
          } else {
            a = v.x;
            b = v.y;
          }
          if (o.along === "z" || o.along === "y") {
            const q = a;
            a = b;
            b = q;
          }
          this.u.push(a * s + (o.shift || 0), b * s + (o.shift || 0) * 1.7);
        } else this.u.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
        v.applyMatrix4(mat);
        w.applyMatrix3(nm).normalize();
        this.p.push(v.x, v.y, v.z);
        this.n.push(w.x, w.y, w.z);
        if (own) this.c.push(own.getX(i) * col.r, own.getY(i) * col.g, own.getZ(i) * col.b);
        else this.c.push(col.r, col.g, col.b);
      }
      const flip = mat.determinant() < 0,
        idx = geo.index;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const a = idx ? idx.getX(i) : i,
          b = idx ? idx.getX(i + 1) : i + 1,
          c = idx ? idx.getX(i + 2) : i + 2;
        flip ? this.i.push(this.k + a, this.k + c, this.k + b) : this.i.push(this.k + a, this.k + b, this.k + c);
      }
      this.k += pos.count;
      return this;
    }
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
      g.setIndex(this.i);
      g.computeBoundingSphere();
      return g;
    }
    mesh(material, o = {}) {
      const m = new THREE.Mesh(this.geometry(), material);
      m.castShadow = o.cast !== false;
      m.receiveShadow = o.receive !== false;
      return m;
    }
  };
  K.dispose = (group) => {
    group.traverse((o) => {
      if (o.isMesh && !o.userData.shared) o.geometry.dispose();
    });
    while (group.children.length) group.remove(group.children[0]);
  };
})();
