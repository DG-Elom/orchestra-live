// The office itself: slab, oak floor, glazing towards the lake, and all furniture. One unit is one metre.
(function () {
  const K = window.Office,
    { C, at, rng, rbox, box, cyl, lathe, ball, lerp } = K;
  const WALL = 3.1,
    SEAT = 0.66; // SEAT: distance between a person and the centre of their desk

  // ---------- textures ----------
  const oakFloor = () =>
    K.texture(
      K.canvas(2048, 2048, (g, w, h) => {
        const r = rng(42),
          n = 38,
          pw = w / n;
        for (let i = 0; i < n; i++) {
          let y = -r() * 700;
          while (y < h) {
            const len = 430 + r() * 260,
              t = (r() - 0.5) * 26,
              c = [196 + t, 163 + t * 0.95, 122 + t * 0.85];
            g.fillStyle = `rgb(${c})`;
            g.fillRect(i * pw, y, pw, len);
            g.save();
            g.beginPath();
            g.rect(i * pw, y, pw, len);
            g.clip();
            const knots = r() < 0.3 ? 1 : 0;
            for (let k = 0; k < 26; k++) {
              const x = i * pw + r() * pw,
                a = 0.03 + r() * 0.07,
                b = (r() - 0.5) * 9;
              g.strokeStyle = r() < 0.6 ? `rgba(112,76,42,${a})` : `rgba(255,232,196,${a})`;
              g.lineWidth = 0.7 + r() * 1.6;
              g.beginPath();
              g.moveTo(x, y);
              g.bezierCurveTo(x + b, y + len * 0.3, x - b, y + len * 0.7, x + b * 0.4, y + len);
              g.stroke();
            }
            for (let k = 0; k < knots; k++) {
              const x = i * pw + pw * (0.3 + r() * 0.4),
                yy = y + len * r();
              g.fillStyle = "rgba(98,62,34,.45)";
              g.beginPath();
              g.ellipse(x, yy, 3, 6, 0, 0, 7);
              g.fill();
              g.strokeStyle = "rgba(112,76,42,.22)";
              for (let q = 1; q < 4; q++) {
                g.beginPath();
                g.ellipse(x, yy, 3 + q * 3.4, 6 + q * 9, 0, 0, 7);
                g.stroke();
              }
            }
            g.restore();
            g.fillStyle = "rgba(52,32,16,.5)";
            g.fillRect(i * pw, y, pw, 1.6);
            y += len;
          }
          g.fillStyle = "rgba(52,32,16,.42)";
          g.fillRect(i * pw, 0, 1.5, h);
        }
      }),
      { repeat: true, anisotropy: 16 },
    );
  const woodGrain = () =>
    K.texture(
      K.canvas(512, 512, (g, w, h) => {
        const r = rng(6);
        g.fillStyle = "#f3ece2";
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 420; i++) {
          const y = r() * h,
            b = (r() - 0.5) * 14,
            a = 0.04 + r() * 0.13;
          for (const o of [-h, 0, h]) {
            g.strokeStyle = r() < 0.7 ? `rgba(126,88,52,${a})` : `rgba(255,255,255,${a})`;
            g.lineWidth = 0.6 + (i % 4) * 0.6;
            g.beginPath();
            g.moveTo(0, y + o);
            g.bezierCurveTo(w * 0.33, y + b + o, w * 0.66, y - b + o, w, y + o);
            g.stroke();
          }
        }
      }),
      { repeat: true },
    );
  const deckBoards = () =>
    K.texture(
      K.canvas(512, 512, (g, w, h) => {
        const r = rng(15);
        for (let i = 0; i < 14; i++) {
          const v = 150 + r() * 34;
          g.fillStyle = `rgb(${v},${v * 0.9},${v * 0.77})`;
          g.fillRect(0, (i * h) / 14, w, h / 14);
          for (let k = 0; k < 16; k++) {
            g.strokeStyle = `rgba(80,62,44,${0.05 + r() * 0.1})`;
            g.beginPath();
            const y = ((i + r()) * h) / 14;
            g.moveTo(0, y);
            g.lineTo(w, y);
            g.stroke();
          }
          g.fillStyle = "rgba(30,22,16,.75)";
          g.fillRect(0, (i * h) / 14, w, 3);
        }
      }),
      { repeat: true, anisotropy: 16 },
    );
  const weave = () =>
    K.texture(
      K.canvas(256, 256, (g, w, h) => {
        const r = rng(2),
          im = g.createImageData(w, h);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const v = 214 + (((x >> 1) % 2) ^ ((y >> 2) % 2) ? 14 : -10) + (r() - 0.5) * 34,
              i = (y * w + x) * 4;
            im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
            im.data[i + 3] = 255;
          }
        g.putImageData(im, 0, 0);
      }),
      { repeat: true },
    );
  // Rug pile: rows of loops, each row shifted at random. A regular weave would draw moiré rings from afar.
  const pile = () =>
    K.texture(
      K.canvas(256, 256, (g, w, h) => {
        const r = rng(12),
          im = g.createImageData(w, h);
        let shift = 0;
        for (let y = 0; y < h; y++) {
          if (y % 4 === 0) shift = r() * 8;
          for (let x = 0; x < w; x++) {
            const loop = Math.abs(Math.sin(((x + shift) * Math.PI) / 8)) * (y % 4 === 3 ? 0.4 : 1),
              v = 206 + loop * 14 + (r() - 0.5) * 30,
              i = (y * w + x) * 4;
            im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
            im.data[i + 3] = 255;
          }
        }
        g.putImageData(im, 0, 0);
      }),
      { repeat: true },
    );
  // People keep a little light on the side that faces the camera, or a face with its back to the lamps goes black.
  const lifted = (m) => {
    m.userData.fill = { value: 0 };
    m.onBeforeCompile = (s) => {
      s.uniforms.uFill = m.userData.fill;
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uFill;")
        .replace(
          "#include <aomap_fragment>",
          `#include <aomap_fragment>
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .84, .68) * uFill * (.3 + .7 * clamp(dot(normal, normalize(vViewPosition)), 0., 1.));`,
        );
    };
    return m;
  };
  // Soft contact shadows: a blurred rounded square multiplied onto the floor.
  const contact = () =>
    K.texture(
      K.canvas(128, 128, (g, w, h) => {
        const im = g.createImageData(w, h);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const dx = Math.max(0, Math.abs(x / 63.5 - 1) - 0.42) / 0.58,
              dy = Math.max(0, Math.abs(y / 63.5 - 1) - 0.42) / 0.58,
              v = Math.max(0, 1 - Math.hypot(dx, dy));
            im.data[(y * w + x) * 4 + 3] = 255 * v * v * (3 - 2 * v);
          }
        g.putImageData(im, 0, 0);
      }),
      { srgb: false },
    );
  const pool = () =>
    K.texture(
      K.canvas(128, 128, (g) => {
        const q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        q.addColorStop(0, "rgba(255,255,255,.9)");
        q.addColorStop(0.35, "rgba(255,255,255,.42)");
        q.addColorStop(0.7, "rgba(255,255,255,.1)");
        q.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = q;
        g.fillRect(0, 0, 128, 128);
      }),
      { srgb: false },
    );
  // Glass is only visible through its reflections: a faint tint with slanted, soft-edged streaks.
  const sheen = () =>
    K.texture(
      K.canvas(256, 256, (g, w, h) => {
        g.fillStyle = "#121212";
        g.fillRect(0, 0, w, h);
        [
          [20, 46, 0.1],
          [84, 14, 0.13],
          [170, 60, 0.08],
        ].forEach(([x, t, a]) => {
          for (const o of [-w, 0, w]) {
            const q = g.createLinearGradient(x + o, 0, x + o + t, t * 0.6);
            q.addColorStop(0, "rgba(255,255,255,0)");
            q.addColorStop(0.5, `rgba(255,255,255,${a})`);
            q.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = q;
            g.beginPath();
            g.moveTo(x + o + 90, 0);
            g.lineTo(x + o + 90 + t, 0);
            g.lineTo(x + o + t - 60, h);
            g.lineTo(x + o - 60, h);
            g.fill();
          }
        });
      }),
      { srgb: false, repeat: true },
    );
  // What the monitors show: an editor with coloured lines, tall enough to scroll without an obvious loop.
  const editor = () =>
    K.texture(
      K.canvas(256, 1024, (g, w, h) => {
        const r = rng(33),
          T = ["#c792ea", "#82aaff", "#c3e88d", "#ffcb6b", "#89ddff", "#b8c4dc", "#b8c4dc", "#f78c6c"];
        g.fillStyle = "#10151f";
        g.fillRect(0, 0, w, h);
        let ind = 0;
        for (let y = 4; y < h - 10; y += 16) {
          g.fillStyle = "#3a465c";
          g.fillRect(8, y + 3, 10, 5);
          if (r() < 0.14) {
            ind = 0;
            continue;
          }
          ind = K.clamp(ind + ((r() * 3) | 0) - 1, 0, 4);
          let x = 28 + ind * 14;
          const parts = 1 + ((r() * 4) | 0);
          for (let k = 0; k < parts && x < w - 30; k++) {
            const l = 14 + r() * 48;
            g.fillStyle = T[(r() * T.length) | 0];
            g.fillRect(x, y, Math.min(l, w - 12 - x), 8);
            x += l + 8;
          }
        }
      }),
      { repeat: true },
    );

  // ---------- materials ----------
  K.makeMaterials = () => {
    const S = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true }, o)),
      M = {
        matte: S({ roughness: 0.78 }),
        people: lifted(S({ roughness: 0.78 })),
        wood: S({ roughness: 0.62, map: woodGrain() }),
        metal: S({ roughness: 0.38, metalness: 0.75 }),
        fabric: S({ roughness: 0.96, map: weave() }),
        gloss: S({ roughness: 0.28 }),
        leaf: S({ roughness: 0.55, side: THREE.DoubleSide }),
        rug: S({ roughness: 1, map: pile() }),
        deck: S({ roughness: 0.85, map: deckBoards() }),
        floor: new THREE.MeshStandardMaterial({ roughness: 0.68, map: oakFloor(), color: 0xf0e8de }),
        // Glass shows what a pane would mirror from where the camera stands: the room itself (seen from a point
        // in the middle and corrected for parallax), stronger at a glancing angle and in the evening.
        glass: new THREE.ShaderMaterial({
          uniforms: {
            uRoom: { value: null },
            uStreak: { value: sheen() },
            uMin: { value: new THREE.Vector3() },
            uMax: { value: new THREE.Vector3() },
            uEye: { value: new THREE.Vector3() },
            uGhost: { value: 0 },
            uGlint: { value: 0 },
          },
          vertexShader:
            "varying vec3 vW, vN; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }",
          fragmentShader: `uniform samplerCube uRoom; uniform sampler2D uStreak; uniform vec3 uMin, uMax, uEye; uniform float uGhost, uGlint; varying vec3 vW, vN; varying vec2 vUv;
          void main(){
            vec3 V = normalize(vW - cameraPosition), N = normalize(vN); if (dot(N, V) > 0.) N = -N;
            vec3 R = reflect(V, N); float F = .045 + .955 * pow(1. - abs(dot(N, V)), 5.);
            vec3 far = max((uMax - vW) / R, (uMin - vW) / R); float t = max(0., min(min(far.x, far.y), far.z));
            vec3 seen = textureCube(uRoom, vW + R * t - uEye, 1.1).rgb;
            float k = min(F * uGhost, .5), streak = max(0., texture2D(uStreak, vUv).g - .07) * uGlint;
            gl_FragColor = vec4(seen * k + vec3(.86, .94, 1.) * streak, min(1., k + streak * .5));
          }`,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
        }),
        contact: new THREE.MeshBasicMaterial({
          color: 0x0d0805,
          map: contact(),
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
        pool: new THREE.MeshBasicMaterial({
          color: C(0xffc98a),
          map: pool(),
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -3,
        }),
        lamp: new THREE.MeshStandardMaterial({
          color: C(0xfff1d8),
          roughness: 0.7,
          emissive: C(0xffc27a),
          emissiveIntensity: 0,
        }),
      };
    M.screenMap = editor();
    return M;
  };
  // Monitor: scrolling code while working. Otherwise the same page, dimmed, under a sign that can be read from
  // across the room: a tick when the work is done, an exclamation mark when a person is needed.
  K.makeScreen = (M) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: M.screenMap },
        uScroll: { value: 0 },
        uCode: { value: 0 },
        uDone: { value: 0 },
        uNeeds: { value: 0 },
        uTint: { value: new THREE.Color(0x1b2433) },
        uGain: { value: 1 },
      },
      vertexShader:
        "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
      fragmentShader: `uniform sampler2D uMap; uniform float uScroll, uCode, uGain, uDone, uNeeds; uniform vec3 uTint; varying vec2 vUv;
      float bar(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
      float ink(float d){ float w = fwidth(d) + .002; return 1. - smoothstep(-w, w, d); }
      void main(){
        vec3 code = pow(texture2D(uMap, vec2(vUv.x, vUv.y * .15 - uScroll)).rgb, vec3(2.2)) * 1.5;
        vec3 c = mix(uTint * (.7 + .6 * vUv.y) + code * .16, code, uCode);
        vec2 p = (vUv - .5) * vec2(1.72, 1.); float disc = ink(length(p) - .27);
        float tick = ink(min(bar(p, vec2(-.115, .005), vec2(-.03, -.085)), bar(p, vec2(-.03, -.085), vec2(.13, .1))) - .026);
        float mark = ink(min(bar(p, vec2(0., .13), vec2(0., -.02)), length(p - vec2(0., -.12)) - .006) - .03);
        c = mix(c, mix(vec3(.05, .42, .27), vec3(.92, 1., .95), tick), disc * uDone); c = mix(c, mix(vec3(.75, .17, .06), vec3(1., .95, .9), mark), disc * uNeeds);
        gl_FragColor = linearToOutputTexel(vec4((c + .02) * uGain, 1.));
      }`,
      extensions: { derivatives: true },
    });

  // ---------- furniture. Each piece adds itself to the bags in B, around the current origin ----------
  const OAK = 0xd9b483,
    WALNUT = 0x8a5f3c,
    STEEL = 0x33373d,
    LINEN = 0xece6da,
    SAGE = 0x8ea28a,
    CLAY = 0xb8654a,
    INK = 0x2a3440,
    MUSTARD = 0xcf9a3c;
  const F = {
    shade(B, x, z, w, d) {
      B.contact.add(K.plane, 0xffffff, at(x, 0.022, z, -Math.PI / 2, 0, 0, w, d, 1));
    },
    touch(B, x, z, w, d) {
      B.contact.add(K.plane, 0xffffff, at(x, 0.0235, z, -Math.PI / 2, 0, 0, w, d, 1));
    },
    glow(B, x, y, z, s) {
      B.pool.add(K.plane, 0xffffff, at(x, y, z, -Math.PI / 2, 0, 0, s, s, 1));
    },
    desk(B, w, d, big, shift) {
      const top = big ? WALNUT : OAK;
      B.wood.add(rbox(w, 0.036, d, 0.016, 2), top, at(0, 0.735, 0), { grain: 0.9, shift });
      for (const s of [-1, 1]) {
        const x = s * (w / 2 - 0.14);
        B.metal.add(rbox(0.05, 0.7, 0.05, 0.01), STEEL, at(x, 0.36, -d / 2 + 0.12));
        B.metal.add(rbox(0.05, 0.7, 0.05, 0.01), STEEL, at(x, 0.36, d / 2 - 0.12));
        B.metal.add(rbox(0.05, 0.04, d - 0.2, 0.01), STEEL, at(x, 0.695, 0));
        B.metal.add(rbox(0.05, 0.03, d - 0.2, 0.01), STEEL, at(x, 0.03, 0));
      }
      B.matte.add(rbox(w - 0.36, 0.3, 0.02, 0.008), big ? 0x54493f : 0xbfc4bd, at(0, 0.54, -d / 2 + 0.1)); // modesty panel
      if (big) {
        B.wood.add(rbox(0.42, 0.56, 0.6, 0.012), top, at(w / 2 - 0.4, 0.4, 0.02), {
          grain: 0.9,
          along: "z",
          shift: shift + 0.3,
        });
        for (let i = 0; i < 3; i++)
          B.metal.add(rbox(0.16, 0.012, 0.014, 0.004), 0xb59a6a, at(w / 2 - 0.4, 0.24 + i * 0.18, 0.33));
      }
      F.shade(B, 0, 0.12, w + 0.55, d + 0.75);
    },
    monitor(B, x, z, w, ry) {
      B.within(at(x, 0.755, z, 0, ry, 0), () => {
        const h = w * 0.58;
        B.metal.add(rbox(0.24, 0.012, 0.17, 0.005), 0x8d9298, at(0, 0.006, -0.02));
        B.metal.add(rbox(0.045, 0.24, 0.02, 0.008), 0x8d9298, at(0, 0.12, -0.05));
        B.matte.add(rbox(w, h, 0.028, 0.01), 0x171a1f, at(0, 0.13 + h / 2, -0.02));
      });
    },
    keyboard(B, x, z) {
      B.matte.add(rbox(0.42, 0.018, 0.14, 0.007), 0xd8dadd, at(x, 0.764, z));
      for (let r = 0; r < 4; r++) B.matte.add(box(0.385, 0.006, 0.022), 0xf4f5f6, at(x, 0.775, z - 0.045 + r * 0.03));
      B.matte.add(rbox(0.06, 0.026, 0.1, 0.012, 2), 0xf4f5f6, at(x + 0.32, 0.767, z + 0.01));
    },
    mug(B, x, y, z, c) {
      B.gloss.add(
        lathe(
          [
            [0.001, 0.005],
            [0.036, 0.005],
            [0.04, 0.02],
            [0.042, 0.095],
            [0.037, 0.095],
            [0.034, 0.075],
            [0.001, 0.075],
          ],
          16,
        ),
        c,
        at(x, y, z),
      );
      B.gloss.add(K.torus, c, at(x + 0.052, y + 0.05, z, 0, 0, 0, 0.9));
      B.matte.add(cyl(0.034, 0.034, 0.002, 12), 0x3b2417, at(x, y + 0.077, z));
    },
    papers(B, x, z, r) {
      for (let i = 0; i < 4; i++)
        B.matte.add(
          box(0.21, 0.004, 0.297),
          [0xfbfaf6, 0xf1eee6, 0xffffff, 0xe9ecef][i],
          at(x + (r() - 0.5) * 0.03, 0.757 + i * 0.004, z + (r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.4, 0),
        );
      B.matte.add(cyl(0.004, 0.004, 0.14, 6), INK, at(x + 0.02, 0.777, z, Math.PI / 2, 0.6, 0));
    },
    books(B, x, y, z, w, r, m) {
      const T = [0x9c4a3c, 0x2f5d73, 0xd7a441, 0x4f6f52, 0x6b4d74, 0xe5ddcc, 0x37424f, 0xc67b52, 0x86a0a8, 0xf0ead8];
      let q = 0;
      while (q < w - 0.03) {
        if (r() < 0.07) {
          q += 0.07 + r() * 0.1;
          continue;
        }
        const t = 0.018 + r() * 0.03,
          h = 0.19 + r() * 0.1,
          d = 0.15 + r() * 0.05,
          lean = r() < 0.06 ? 0.16 : 0;
        B.matte.add(box(t, h, d), T[(r() * T.length) | 0], at(x + q + t / 2, y + h / 2, z + (0.2 - d) / 2, 0, 0, lean));
        q += t + 0.002;
      }
    },
    deskLamp(B, x, z, s) {
      B.metal.add(cyl(0.075, 0.08, 0.016, 20), INK, at(x, 0.762, z));
      B.metal.add(
        K.tube(
          [
            new THREE.Vector3(x, 0.77, z),
            new THREE.Vector3(x + s * 0.06, 1.02, z - 0.02),
            new THREE.Vector3(x - s * 0.12, 1.2, z + 0.03),
          ],
          [0.008, 0.008, 0.008],
          6,
        ),
        INK,
      );
      B.metal.add(
        lathe(
          [
            [0.03, 0.05],
            [0.075, 0],
            [0.07, 0],
            [0.026, 0.045],
          ],
          18,
        ),
        MUSTARD,
        at(x - s * 0.13, 1.165, z + 0.03, 0.15, 0, s * 0.25),
      );
      B.lamp.add(ball(0.03, 10, 8), 0xffffff, at(x - s * 0.13, 1.172, z + 0.03));
      F.glow(B, x - s * 0.14, 0.758, z + 0.05, 0.9);
    },
    // Potted plant with real leaf blades: broad (rubber plant), split (palm) or trailing.
    plant(B, x, z, h, seed, o = {}) {
      const r = rng(seed),
        y0 = o.y || 0,
        s = h / 1.5,
        pr = 0.2 * Math.max(0.55, s),
        ph = 0.34 * Math.max(0.5, s),
        pot = o.pot || [CLAY, LINEN, 0x4c5a55, 0xd8c3a5][seed % 4];
      if (o.desk) {
        B.gloss.add(
          lathe(
            [
              [0.001, 0],
              [0.045, 0],
              [0.06, 0.09],
              [0.054, 0.09],
              [0.05, 0.075],
              [0.001, 0.075],
            ],
            16,
          ),
          pot,
          at(x, y0, z),
        );
      } else {
        B.matte.add(
          lathe(
            [
              [0.001, 0],
              [pr * 0.72, 0],
              [pr * 0.8, 0.02],
              [pr, ph * 0.94],
              [pr, ph],
              [pr * 0.9, ph],
              [pr * 0.88, ph * 0.88],
              [0.001, ph * 0.86],
            ],
            24,
          ),
          pot,
          at(x, y0, z),
        );
        B.matte.add(cyl(pr * 0.88, pr * 0.88, 0.01, 18), 0x3a2b20, at(x, y0 + ph * 0.87, z));
        F.shade(B, x, z, pr * 4.4, pr * 4.4);
      }
      const base = y0 + (o.desk ? 0.075 : ph * 0.86),
        palm = o.kind === "palm",
        n = o.desk ? 11 : palm ? 13 : 30,
        tint = [0x3f6b3c, 0x4d7a45, 0x5b8a4e, 0x35603a];
      const stem = (o.desk ? 0 : palm ? 0.12 : 0.62) * h;
      if (!o.desk && !palm)
        for (let k = 0; k < 3; k++) {
          const a = k * 2.1 + seed,
            t = new THREE.Vector3(
              x + Math.cos(a) * 0.12 * s,
              base + stem * (0.8 + r() * 0.5),
              z + Math.sin(a) * 0.12 * s,
            );
          B.matte.add(
            K.tube(
              [new THREE.Vector3(x + Math.cos(a) * 0.03, base, z + Math.sin(a) * 0.03), t],
              [0.018 * s, 0.01 * s],
              5,
            ),
            0x6b5a3f,
          );
        }
      for (let i = 0; i < n; i++) {
        const t = i / n,
          a = i * 2.399 + r() * 0.4,
          len = o.desk ? 0.1 + r() * 0.07 : palm ? h * (0.62 + r() * 0.22) : h * (0.19 + r() * 0.08),
          up = palm ? lerp(1.25, 0.5, t) : lerp(0.1, 1.15, t),
          y = base + (palm || o.desk ? 0 : lerp(stem * 0.25, stem * 1.25, t)),
          off = palm || o.desk ? 0.01 : 0.12 * s * (1 - t * 0.5);
        B.leaf.add(
          palm ? K.frond : K.blade,
          C(tint[i % 4])
            .clone()
            .multiplyScalar(0.85 + r() * 0.4),
          at(x + Math.sin(a) * off, y, z + Math.cos(a) * off, 0, a, 0).multiply(
            at(0, 0, 0, -up, 0, 0, len * (palm ? 0.8 : 0.95), len, len),
          ),
        );
      }
    },
    shelf(B, seed) {
      const r = rng(seed),
        w = 2.2,
        h = 2.3,
        d = 0.34;
      for (const s of [-1, 0, 1])
        B.wood.add(rbox(0.03, h, d, 0.006), OAK, at((s * (w - 0.03)) / 2, h / 2, 0), {
          grain: 0.9,
          along: "y",
          shift: s,
        });
      B.wood.add(box(w, h, 0.012), 0xb98f5f, at(0, h / 2, -d / 2 + 0.006), { grain: 0.6 });
      for (let i = 0; i < 6; i++) {
        const y = 0.05 + i * 0.445;
        B.wood.add(rbox(w - 0.02, 0.028, d, 0.006), OAK, at(0, y, 0), { grain: 0.9, shift: i * 0.31 });
        if (i < 5)
          for (const s of [-1, 0]) {
            const x0 = s * (w / 2) + 0.03,
              q = r();
            if (q < 0.7) F.books(B, x0, y + 0.014, -0.08, (w / 2 - 0.08) * (0.55 + r() * 0.42), r);
            else if (q < 0.85) F.plant(B, x0 + 0.45, 0.02, 0.4, (seed + i) % 97, { desk: true, y: y + 0.014 });
            else {
              B.gloss.add(
                lathe(
                  [
                    [0.001, 0],
                    [0.05, 0],
                    [0.085, 0.09],
                    [0.035, 0.2],
                    [0.045, 0.24],
                    [0.038, 0.24],
                    [0.03, 0.2],
                  ],
                  18,
                ),
                [CLAY, SAGE, LINEN][(r() * 3) | 0],
                at(x0 + 0.3, y + 0.014, 0),
              );
              B.matte.add(rbox(0.26, 0.16, 0.22, 0.01), 0xc9b18c, at(x0 + 0.68, y + 0.094, 0));
            }
          }
      }
      F.shade(B, 0, 0.12, w + 0.6, 0.9);
    },
    sofa(B, w, c) {
      B.fabric.add(rbox(w, 0.2, 0.86, 0.05, 2), c, at(0, 0.26, 0));
      B.fabric.add(rbox(w, 0.48, 0.2, 0.08, 2), c, at(0, 0.56, -0.36, -0.12));
      for (const s of [-1, 1]) B.fabric.add(rbox(0.18, 0.4, 0.88, 0.07, 2), c, at(s * (w / 2 - 0.04), 0.42, 0));
      const n = w > 1.4 ? 2 : 1,
        cw = (w - 0.3) / n;
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * cw;
        B.fabric.add(rbox(cw - 0.02, 0.16, 0.66, 0.06, 2), c, at(x, 0.43, 0.06));
        B.fabric.add(rbox(cw - 0.04, 0.36, 0.15, 0.07, 2), c, at(x, 0.66, -0.23, -0.2));
      }
      for (const x of [-1, 1])
        for (const z of [-1, 1]) B.wood.add(cyl(0.02, 0.014, 0.17, 8), WALNUT, at(x * (w / 2 - 0.12), 0.085, z * 0.32));
      F.shade(B, 0, 0.03, w + 0.8, 1.6);
    },
    cushion(B, x, z, c, ry) {
      B.fabric.add(rbox(0.42, 0.4, 0.14, 0.07, 3), c, at(x, 0.7, z, -0.38, ry, 0.12));
    },
    lowTable(B, r, y) {
      B.wood.add(cyl(r, r, 0.03, 40), WALNUT, at(0, y, 0), { grain: 0.8 });
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 0.4;
        B.wood.add(
          K.tube(
            [
              new THREE.Vector3(Math.cos(a) * r * 0.55, y, Math.sin(a) * r * 0.55),
              new THREE.Vector3(Math.cos(a) * r * 0.86, 0, Math.sin(a) * r * 0.86),
            ],
            [0.02, 0.013],
            8,
          ),
          WALNUT,
        );
      }
      F.shade(B, 0, 0, r * 3.2, r * 3.2);
    },
    floorLamp(B, x, z, s) {
      B.metal.add(cyl(0.15, 0.16, 0.025, 28), INK, at(x, 0.013, z));
      B.metal.add(
        K.tube(
          [
            [0, 0.02],
            [0, 1.2],
            [0.1, 1.62],
            [0.42, 1.84],
            [0.72, 1.76],
          ].map(([a, y]) => new THREE.Vector3(x + a * s, y, z)),
          [0.012, 0.012, 0.011, 0.01, 0.01],
          8,
        ),
        INK,
      );
      B.lamp.add(
        lathe(
          [
            [0.05, 0.2],
            [0.21, 0],
            [0.2, 0],
            [0.045, 0.195],
          ],
          28,
        ),
        0xffffff,
        at(x + 0.74 * s, 1.55, z),
      );
      F.shade(B, x, z, 0.8, 0.8);
      F.glow(B, x + 0.74 * s, 0.03, z, 4.6);
    },
    pinboard(B, x, z, ry, r) {
      B.within(at(x, 0, z, 0, ry, 0), () => {
        B.matte.add(rbox(1.9, 1.12, 0.03, 0.012), 0xfbfaf7, at(0, 1.32, 0));
        for (const y of [0.755, 1.885]) B.wood.add(rbox(1.96, 0.035, 0.05, 0.01), OAK, at(0, y, 0), { grain: 0.9 });
        for (const s of [-1, 1]) {
          B.wood.add(rbox(0.035, 1.82, 0.05, 0.01), OAK, at(s * 0.965, 1, 0), { grain: 0.9, along: "y" });
          B.wood.add(rbox(0.05, 0.04, 0.56, 0.012), OAK, at(s * 0.965, 0.08, 0), { grain: 0.9 });
          for (const q of [-1, 1])
            B.metal.add(cyl(0.03, 0.03, 0.02, 12), INK, at(s * 0.965, 0.03, q * 0.24, 0, 0, Math.PI / 2));
        }
        const T = [0xf2c14e, 0x8cc7a1, 0xf09a7a, 0x8fbde0, 0xe9a6c4];
        for (let i = 0; i < 17; i++) {
          const cx = -0.76 + (i % 6) * 0.3 + (r() - 0.5) * 0.06,
            cy = 1.68 - Math.floor(i / 6) * 0.29 + (r() - 0.5) * 0.05;
          if (r() < 0.18) continue;
          B.matte.add(box(0.15, 0.15, 0.004), T[(r() * 5) | 0], at(cx, cy, 0.019, 0, 0, (r() - 0.5) * 0.14));
          for (let k = 0; k < 2; k++)
            B.matte.add(box(0.09, 0.008, 0.002), 0x5b5346, at(cx - 0.01, cy + 0.03 - k * 0.035, 0.0225));
        }
        F.shade(B, 0, 0, 2.3, 0.9);
      });
    },
    coffeeBar(B, w) {
      B.wood.add(rbox(w, 0.86, 0.62, 0.012), 0x9aa893, at(0, 0.47, 0), { grain: 0.7, along: "y" });
      B.matte.add(rbox(w + 0.08, 0.04, 0.7, 0.012), 0xf0ece4, at(0, 0.92, 0));
      B.matte.add(box(w - 0.06, 0.08, 0.54), 0x24282c, at(0, 0.04, 0));
      const n = 4;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + ((i + 0.5) * w) / n;
        B.matte.add(box(0.006, 0.78, 0.004), 0x55614f, at(x + w / n / 2, 0.49, 0.311));
        B.metal.add(rbox(0.014, 0.18, 0.014, 0.005), 0xb59a6a, at(x + w / n / 2 - 0.06, 0.66, 0.32));
      }
      B.within(at(-w / 2 + 0.55, 0.94, -0.02), () => {
        B.metal.add(rbox(0.56, 0.2, 0.4, 0.03, 2), 0xc9ccd0, at(0, 0.32, 0));
        B.metal.add(rbox(0.52, 0.03, 0.42, 0.01), 0x9a9ea4, at(0, 0.02, 0.02));
        B.matte.add(rbox(0.5, 0.2, 0.14, 0.01), 0x23272c, at(0, 0.13, -0.12));
        for (const s of [-1, 1]) {
          B.metal.add(cyl(0.03, 0.025, 0.05, 12), 0x55595f, at(s * 0.13, 0.2, 0.08));
          B.matte.add(cyl(0.011, 0.013, 0.12, 8), 0x1a1c1f, at(s * 0.13, 0.19, 0.17, Math.PI / 2, 0, 0));
          F.mug(B, s * 0.13, 0.036, 0.08, 0xf7f4ee);
        }
        for (let i = 0; i < 6; i++)
          F.mug(B, -0.19 + (i % 3) * 0.13, 0.42, -0.08 + Math.floor(i / 3) * 0.13, [0xf7f4ee, CLAY, SAGE][i % 3]);
      });
      B.matte.add(
        lathe(
          [
            [0.001, 0],
            [0.13, 0],
            [0.17, 0.08],
            [0.16, 0.08],
            [0.12, 0.012],
            [0.001, 0.012],
          ],
          22,
        ),
        WALNUT,
        at(w / 2 - 0.9, 0.94, 0.02),
      );
      [
        [0, 0.06, 0, 0xc8452f],
        [0.07, 0.055, 0.04, 0xd98b2b],
        [-0.06, 0.055, 0.05, 0x9db04a],
        [0.01, 0.055, -0.07, 0xd98b2b],
        [0.02, 0.12, 0.02, 0xc8452f],
      ].forEach(([a, b, c, k]) => B.gloss.add(ball(0.042, 14, 10), k, at(w / 2 - 0.9 + a, 0.94 + b, 0.02 + c)));
      F.plant(B, w / 2 - 0.25, -0.05, 0.4, 7, { desk: true, y: 0.94 });
      F.shade(B, 0, 0.1, w + 0.8, 1.5);
    },
    stool(B, x, z) {
      B.wood.add(cyl(0.18, 0.17, 0.035, 26), OAK, at(x, 0.66, z), { grain: 0.9 });
      for (let i = 0; i < 4; i++) {
        const a = i * 1.571 + 0.785;
        B.metal.add(
          K.tube(
            [
              new THREE.Vector3(x + Math.cos(a) * 0.1, 0.65, z + Math.sin(a) * 0.1),
              new THREE.Vector3(x + Math.cos(a) * 0.19, 0, z + Math.sin(a) * 0.19),
            ],
            [0.011, 0.011],
            6,
          ),
          INK,
        );
      }
      B.metal.add(K.ring, INK, at(x, 0.24, z, Math.PI / 2, 0, 0, 0.158));
      F.shade(B, x, z, 0.8, 0.8);
    },
    // A clinker dinghy: a raked stem, a flat transom, and a floor above the waterline so the lake stays outside.
    rowboat(B) {
      const LEN = 3.5,
        n = 22,
        m = 14,
        half = (t) => 0.63 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.02 + t * 0.66)), 0.8) + 0.012,
        sheer = (t) => 0.36 + 0.2 * Math.pow(1 - t, 2.4) + 0.05 * t * t,
        keel = (t) => -0.13 + 0.26 * Math.pow(1 - t, 5) + 0.07 * t * t * t,
        long = (t, y) => (t - 0.5) * LEN + 0.34 * Math.pow(1 - t, 3) * (1 - (y - keel(t)) / (sheer(t) - keel(t))),
        // How far from the middle the side of the boat is, at height y.
        side = (t, y) => {
          const q = K.clamp((sheer(t) - y) / (sheer(t) - keel(t)), 0, 1);
          return half(t) * Math.sqrt(1 - Math.pow(q, 2 / 0.62));
        },
        shell = (inner) => {
          const g = new THREE.BufferGeometry(),
            P = [],
            I = [];
          for (let i = 0; i <= n; i++)
            for (let j = 0; j <= m; j++) {
              const t = i / n,
                a = (j / m) * Math.PI,
                w = Math.max(0.002, half(t) - (inner ? 0.035 : 0)),
                y = sheer(t) - Math.pow(Math.sin(a), 0.62) * (sheer(t) - keel(t));
              P.push(-Math.cos(a) * w, inner ? Math.max(y, 0.05) : y, long(t, y) + (inner ? 0.03 * (1 - 2 * t) : 0));
            }
          for (let i = 0; i < n; i++)
            for (let j = 0; j < m; j++) {
              const a = i * (m + 1) + j,
                b = a + 1,
                c = a + m + 1;
              if (inner) I.push(a, c, b, b, c, c + 1);
              else I.push(a, b, c, b, c + 1, c);
            }
          // the transom closes the stern
          const o = P.length / 3,
            e = n * (m + 1);
          for (let j = 0; j <= m; j++) P.push(P[(e + j) * 3], P[(e + j) * 3 + 1], P[(e + j) * 3 + 2]);
          for (let j = 1; j < m; j++) inner ? I.push(o, o + j + 1, o + j) : I.push(o, o + j, o + j + 1);
          g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
          g.setIndex(I);
          g.computeVertexNormals();
          g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2));
          return g;
        },
        rail = (t, s, dy = 0, dx = 0) => new THREE.Vector3(s * (half(t) + dx), sheer(t) + dy, long(t, sheer(t)));
      B.wood.add(shell(false), 0xe4e2d8, undefined, { grain: 0.8 });
      B.wood.add(shell(true), 0xb98f62, undefined, { grain: 0.8 });
      // laps of the planking, gunwale, and the cap of the transom
      for (const s of [-1, 1]) {
        const run = (f, r, c) => {
          const pts = [];
          for (let i = 0; i <= n; i++) pts.push(f(i / n));
          B.wood.add(
            K.tube(
              pts,
              pts.map(() => r),
              6,
            ),
            c,
          );
        };
        run((t) => rail(t, s, 0.004, -0.012), 0.027, WALNUT);
        for (const k of [0.3, 0.56])
          run(
            (t) => {
              const y = sheer(t) - k * (sheer(t) - keel(t));
              return new THREE.Vector3(s * (side(t, y) + 0.001), y, long(t, y));
            },
            0.008,
            0xcfccbf,
          );
      }
      B.wood.add(K.tube([rail(1, -1, 0.004), rail(1, 1, 0.004)], [0.03, 0.03], 6), WALNUT);
      B.wood.add(K.tube([rail(0, 0, 0.05), new THREE.Vector3(0, keel(0), long(0, keel(0)))], [0.03, 0.022], 6), WALNUT);
      // floorboards, and seats cut to the width of the hull
      for (let i = -2; i <= 2; i++)
        B.wood.add(rbox(0.13, 0.014, 2.1 - Math.abs(i) * 0.24, 0.004), 0xa87c50, at(i * 0.142, 0.062, 0.28), {
          grain: 0.8,
          along: "z",
        });
      for (const [z, d] of [
        [-0.72, 0.22],
        [0.22, 0.26],
        [1.36, 0.42],
      ])
        B.wood.add(rbox(2 * side(z / LEN + 0.5, 0.25) - 0.075, 0.028, d, 0.008), OAK, at(0, 0.25, z), { grain: 0.9 });
      // oars laid along the seats, rowlocks, and the line to the jetty
      for (const s of [-1, 1]) {
        B.wood.add(
          K.tube([new THREE.Vector3(s * 0.2, 0.29, 1.25), new THREE.Vector3(s * 0.12, 0.29, -0.62)], [0.02, 0.016], 7),
          0xd9b27c,
        );
        B.wood.add(rbox(0.115, 0.016, 0.44, 0.008), 0xd9b27c, at(s * 0.108, 0.29, -0.8, 0, s * 0.043, 0));
        const lock = rail(0.52, s, 0.05);
        B.metal.add(
          new THREE.TorusGeometry(0.03, 0.007, 5, 12),
          0x8f8a7c,
          at(lock.x, lock.y, lock.z, 0, Math.PI / 2, 0),
        );
      }
      const bow = rail(0, 0, 0.03),
        post = new THREE.Vector3(-0.72, -0.02 - K.WATER, -2.36),
        rope = [];
      for (let i = 0; i <= 10; i++) {
        const p = bow.clone().lerp(post, i / 10);
        p.y -= 0.2 * Math.sin((Math.PI * i) / 10);
        rope.push(p);
      }
      B.matte.add(
        K.tube(
          rope,
          rope.map(() => 0.011),
          5,
        ),
        0xcdbb95,
      );
      B.matte.add(new THREE.TorusGeometry(0.093, 0.013, 5, 16), 0xcdbb95, at(-0.81, post.y, -2.35, Math.PI / 2, 0, 0));
    },
  };
  function sharedShapes() {
    K.plane = new THREE.PlaneGeometry(1, 1);
    K.torus = new THREE.TorusGeometry(0.024, 0.006, 6, 14);
    K.ring = new THREE.TorusGeometry(1, 0.045, 6, 28);
    // Leaf blades point along +y in their own plane, fold along the midrib and droop at the tip.
    const blade = (width, droop, split) => {
      const g = new THREE.BufferGeometry(),
        P = [],
        I = [],
        U = [],
        n = 7;
      const strip = (x0, y0, a, len, w) => {
        const s = P.length / 3;
        for (let i = 0; i <= n; i++) {
          const t = i / n,
            ww = w * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8) + 0.002,
            yy = t * len;
          for (const q of [-1, 0, 1]) {
            const lx = q * ww,
              dx = Math.cos(a) * lx + Math.sin(a) * yy,
              dy = -Math.sin(a) * lx + Math.cos(a) * yy;
            P.push(x0 + dx, y0 + dy, Math.abs(q) * ww * 0.35 - droop * Math.pow(y0 + dy, 2));
            U.push(q, t);
          }
          if (i)
            for (let k = 0; k < 2; k++) {
              const b = s + (i - 1) * 3 + k;
              I.push(b, b + 1, b + 3, b + 1, b + 4, b + 3);
            }
        }
      };
      if (split) {
        strip(0, 0, 0, 1, 0.012);
        for (let i = 0; i < 11; i++)
          for (const s of [-1, 1])
            strip(
              0,
              0.24 + i * 0.066,
              s * (1.15 - i * 0.06),
              0.36 * Math.sin(Math.PI * (0.25 + (i / 11) * 0.62)),
              0.026,
            );
      } else strip(0, 0, 0, 1, width);
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
      g.setIndex(I);
      g.computeVertexNormals();
      return g;
    };
    K.blade = blade(0.24, 0.35);
    K.frond = blade(0, 0.6, true);
  }

  const repeatU = (g, k) => {
    const u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * k);
    return g;
  };

  // ---------- building ----------
  const BAGS = ["matte", "wood", "metal", "fabric", "gloss", "leaf", "deck", "contact", "pool", "lamp", "rug"];
  const newBags = () => {
    const B = {
      within(m, fn) {
        BAGS.forEach((k) => {
          this[k]._old = this[k].base;
          this[k].base = this[k].base ? this[k].base.clone().multiply(m) : m;
        });
        const old = BAGS.map((k) => this[k]._old);
        fn();
        BAGS.forEach((k, i) => {
          this[k].base = old[i];
        });
      },
    };
    BAGS.forEach((k) => (B[k] = new K.Bag()));
    return B;
  };
  const pour = (B, M, group) =>
    BAGS.forEach((k) => {
      if (!B[k].k) return;
      const flat = k === "contact" || k === "pool",
        m = B[k].mesh(M[k], { cast: !flat && k !== "rug" && k !== "lamp", receive: !flat });
      if (flat) m.renderOrder = k === "pool" ? 3 : 2;
      if (k === "rug") {
        // The edge is a pixel high: lit like the top, or it draws a dark line that breaks into dashes from afar.
        const n = m.geometry.attributes.normal;
        for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
      }
      group.add(m);
    });

  K.Room = class {
    constructor(scene) {
      if (!K.plane) sharedShapes();
      this.M = K.makeMaterials();
      this.group = new THREE.Group();
      this.shell = new THREE.Group();
      this.left = new THREE.Group();
      this.back = new THREE.Group();
      scene.add(this.group, this.shell, this.left, this.back);
      this.boat = new THREE.Group();
      const B = newBags();
      F.rowboat(B);
      pour(B, this.M, this.boat);
      this.boat.traverse((o) => o.layers.enable(1));
      scene.add(this.boat);
    }
    // P is a floor plan: room limits, rows of desks and the way in. The first row is the lakeside desk.
    build(P) {
      const { L, door } = P,
        rows = P.rows.slice(1),
        user = P.rows[0].z,
        screens = K.plan.SCREENS,
        M = this.M,
        W = L.maxX - L.minX,
        D = L.maxZ - L.minZ,
        cx = (L.minX + L.maxX) / 2,
        cz = (L.minZ + L.maxZ) / 2;
      [this.group, this.shell, this.left, this.back].forEach(K.dispose);
      const r = rng(9);
      // slab and floor
      const S = newBags();
      S.matte.add(box(W + 0.5, 0.34, D + 0.5), 0xcfc8bb, at(cx, -0.176, cz));
      S.matte.add(box(W + 0.24, 0.5, D + 0.24), 0x8f897e, at(cx, -0.5, cz));
      const fg = new THREE.PlaneGeometry(W, D),
        uv = fg.attributes.uv,
        p = fg.attributes.position;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 7.2, p.getY(i) / 7.2);
      const floor = new THREE.Mesh(fg, M.floor);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(cx, 0.001, cz);
      floor.receiveShadow = true;
      this.shell.add(floor);
      // deck, steps and jetty on the lake side
      const dz = L.minZ - 1.9;
      S.deck.add(rbox(W + 0.5, 0.12, 3.3, 0.02), 0xd9cbb8, at(cx, -0.08, dz + 0.1), { grain: 0.55 });
      for (let x = L.minX + 1; x < L.maxX; x += 3.2) S.matte.add(box(0.14, 1, 0.14), 0x6d6257, at(x, -0.55, dz - 1.3));
      const jx = (this.jetty = K.clamp(cx - W * 0.2, L.minX + 3, cx - 3)),
        j0 = dz - 1.5,
        j1 = K.nearShore(jx) - 8.5;
      for (let i = 0; i < 3; i++)
        S.deck.add(rbox(1.9, 0.09, 0.36, 0.015), 0xcdbfab, at(jx, -0.2 - i * 0.12, j0 - 0.12 - i * 0.34), {
          grain: 0.55,
        });
      const jl = j0 - 0.9 - j1;
      S.deck.add(rbox(1.5, 0.08, jl, 0.015), 0xc9bba6, at(jx, -0.56, j1 + jl / 2), { grain: 0.55, along: "z" });
      for (let z = j1 + 0.3; z < j0 - 1; z += 2.3)
        for (const s of [-1, 1]) {
          S.wood.add(
            cyl(0.075, 0.075, z < K.nearShore(jx) ? 2.6 : 1.2, 10),
            0x7d6c58,
            at(jx + s * 0.8, z < K.nearShore(jx) ? -1.5 : -1, z),
            { grain: 0.5 },
          );
        }
      [
        [jx + 0.8, j1 + 0.3],
        [jx - 0.8, j1 + 0.3],
        [jx + 0.8, j1 + 4.9],
      ].forEach(([x, z]) => S.wood.add(cyl(0.085, 0.085, 1, 12), 0x8d7a63, at(x, -0.25, z), { grain: 0.5 }));
      this.boat.position.set(jx + 1.75, K.WATER + 0.02, j1 + 2.6);
      this.boatHome = this.boat.position.clone();
      // a step and a path of slabs at the entrance
      S.matte.add(rbox(1.9, 0.12, 0.7, 0.02), 0xc4bdb0, at(door.x, -0.17, L.maxZ + 0.62));
      for (let i = 0; i < 17; i++)
        S.matte.add(
          rbox(1.35 + r() * 0.2, 0.07, 0.72, 0.03),
          [0xbdb7ab, 0xb1aba0, 0xc6c0b4][i % 3],
          at(door.x + (r() - 0.5) * 0.12, K.LAWN + 0.005, L.maxZ + 1.55 + i * 0.86, 0, (r() - 0.5) * 0.06, 0),
        );
      // outdoor lounge chairs facing the water
      for (const s of [0, 1])
        S.within(at(cx + W * 0.12 + s * 1.5, -0.02, dz + 0.1, 0, Math.PI + 0.25 - s * 0.5, 0), () => {
          for (let i = 0; i < 6; i++)
            S.wood.add(rbox(0.62, 0.02, 0.085, 0.006), 0xb58c60, at(0, 0.33 - i * 0.012, -0.24 + i * 0.1), {
              grain: 0.9,
            });
          for (let i = 0; i < 6; i++)
            S.wood.add(rbox(0.09, 0.78, 0.018, 0.006), 0xb58c60, at(-0.26 + i * 0.104, 0.66, -0.42, -0.36), {
              grain: 0.9,
              along: "y",
            });
          for (const q of [-1, 1]) {
            S.wood.add(rbox(0.1, 0.022, 0.72, 0.006), 0xb58c60, at(q * 0.38, 0.55, -0.02), { grain: 0.9, along: "z" });
            S.wood.add(rbox(0.04, 0.55, 0.07, 0.006), 0xa67d52, at(q * 0.36, 0.27, 0.28));
            S.wood.add(rbox(0.04, 0.42, 0.07, 0.006), 0xa67d52, at(q * 0.36, 0.27, -0.34));
          }
        });
      pour(S, M, this.shell);
      // lake façade: slim posts, a timber head beam and clear glass
      const G = newBags(),
        z = L.minZ + 0.06,
        bays = Math.max(6, Math.round(W / 2.1)),
        bw = W / bays;
      for (let i = 0; i <= bays; i++)
        G.metal.add(rbox(0.06, WALL, 0.14, 0.008), 0x3b3f42, at(L.minX + i * bw + (i ? 0 : 0.07), WALL / 2, z));
      G.metal.add(rbox(W, 0.07, 0.14, 0.008), 0x3b3f42, at(cx, 0.035, z));
      G.wood.add(rbox(W + 0.2, 0.2, 0.24, 0.015), OAK, at(cx, WALL + 0.06, z), { grain: 0.7 });
      // two pendants over the coffee bar, on brackets from the head beam
      for (const q of [-0.75, 0.75]) {
        const x = L.maxX - 2.4 + q,
          y = WALL + 0.17;
        G.metal.add(
          K.tube(
            [
              [y - 0.1, z],
              [y, z + 0.12],
              [y, z + 0.98],
              [y - 0.06, z + 1.04],
              [2.16, z + 1.04],
            ].map(([h, d]) => new THREE.Vector3(x, h, d)),
            [0.011, 0.011, 0.011, 0.008, 0.006],
            7,
          ),
          INK,
        );
        G.lamp.add(
          lathe(
            [
              [0.03, 0.17],
              [0.15, 0],
              [0.142, 0],
              [0.026, 0.165],
            ],
            28,
          ),
          0xffffff,
          at(x, 2.0, z + 1.04),
        );
      }
      pour(G, M, this.back);
      const pane = new THREE.Mesh(repeatU(new THREE.PlaneGeometry(W, WALL - 0.1), W / 4.2), M.glass);
      pane.position.set(cx, WALL / 2, z);
      pane.renderOrder = 5;
      this.back.add(pane);
      this.panes = [pane];
      // left wall, dressed with shelves and slatted oak
      const X = newBags();
      X.matte.add(rbox(0.22, WALL, D, 0.01), 0xeee9df, at(L.minX - 0.08, WALL / 2, cz));
      X.wood.add(rbox(0.3, 0.1, D + 0.1, 0.012), OAK, at(L.minX - 0.08, WALL + 0.05, cz), { grain: 0.7, along: "z" });
      X.matte.add(box(0.02, 0.12, D - 0.1), 0xd8d2c6, at(L.minX + 0.04, 0.06, cz));
      const units = Math.max(2, Math.floor((D - 3) / 4.6)),
        step = (D - 2.6) / units;
      for (let i = 0; i < units; i++) {
        const zz = L.minZ + 2.4 + step * (i + 0.15);
        X.within(at(L.minX + 0.21, 0, zz, 0, Math.PI / 2, 0), () => F.shelf(X, 11 + i * 7));
        if (i < units - 1 || step > 4)
          for (let k = 0; k < 13; k++)
            X.wood.add(
              rbox(0.03, WALL - 0.2, 0.05, 0.006),
              OAK,
              at(L.minX + 0.05, WALL / 2, zz + step / 2 - 0.6 + k * 0.1),
              { grain: 0.8, along: "y", shift: k * 0.17 },
            );
      }
      pour(X, M, this.left);
      // rugs
      const B = newBags();
      rows.forEach((q, i) => {
        const w = q.x1 - q.x0 + 3.5,
          c = [0xa9b8a6, 0xc7a58c, 0x9fb0bd, 0xc9b98d][i % 4],
          x = (q.x0 + q.x1) / 2;
        B.rug.add(rbox(w, 0.014, 3.1, 0.006), c, at(x, 0.008, q.z - 0.25), { grain: 1.6 });
        B.rug.add(rbox(w - 0.36, 0.004, 2.74, 0.001), C(c).clone().lerp(C(0xf5f0e6), 0.35), at(x, 0.0165, q.z - 0.25), {
          grain: 1.6,
        });
      });
      B.rug.add(cyl(2.35, 2.35, 0.014, 72), CLAY, at(0, 0.008, user - 0.35), { grain: 1.6 });
      B.rug.add(cyl(2.12, 2.12, 0.004, 72), 0xd9a184, at(0, 0.0165, user - 0.35), { grain: 1.6 });
      B.rug.add(cyl(1.5, 1.5, 0.003, 72), CLAY, at(0, 0.019, user - 0.35), { grain: 1.6 });
      B.rug.add(cyl(1.42, 1.42, 0.003, 72), 0xe3b598, at(0, 0.0205, user - 0.35), { grain: 1.6 });
      // lounge, coffee corner, screens between the lakeside desk and the team
      const lx = L.minX + 3.1,
        lz = user - 0.2;
      B.rug.add(rbox(3.9, 0.014, 2.9, 0.006), 0xe4dccb, at(lx, 0.008, lz), { grain: 1.6 });
      B.within(at(lx, 0, lz + 0.95, 0, Math.PI, 0), () => {
        F.sofa(B, 2.1, 0x58716f);
        F.cushion(B, -0.68, 0.02, MUSTARD, 0.25);
        F.cushion(B, 0.66, 0.02, 0xe0d5c0, -0.3);
      });
      B.within(at(lx - 1.35, 0, lz - 0.75, 0, 0.6, 0), () => F.sofa(B, 0.86, 0xc58f6d));
      B.within(at(lx + 0.1, 0, lz - 0.32), () => {
        F.lowTable(B, 0.46, 0.38);
        F.mug(B, 0.14, 0.395, 0.08, LINEN);
        B.matte.add(box(0.2, 0.02, 0.27), 0x2f5d73, at(-0.12, 0.405, -0.04, 0, 0.4, 0));
        B.matte.add(box(0.18, 0.02, 0.25), 0xd7a441, at(-0.11, 0.425, -0.05, 0, 0.1, 0));
      });
      F.floorLamp(B, lx + 1.5, lz + 1, -1);
      // One arc lamp by the shelves and one over the first bench: with the lounge and the bar, they light the evening.
      const lampZ = [L.minZ + 2.4 + step * (Math.min(1, units - 1) + 0.65), L.minZ + 10.75];
      B.within(at(L.minX + 0.62, 0, lampZ[0], 0, -Math.PI / 2, 0), () => F.floorLamp(B, 0, 0, 1));
      B.within(at(L.maxX - 0.42, 0, lampZ[1], 0, Math.PI / 2, 0), () => F.floorLamp(B, 0, 0, 1));
      this.lights = [
        [lx + 0.76, 1.5, lz + 1],
        [L.maxX - 2.4, 1.95, L.minZ + 1.15],
        [L.minX + 0.62, 1.5, lampZ[0] + 0.74],
        [L.maxX - 0.42, 1.5, lampZ[1] - 0.74],
      ];
      F.plant(B, L.minX + 0.85, L.minZ + 0.9, 2.1, 3, { kind: "palm" });
      const bx = L.maxX - 2.4,
        bz = L.minZ + 1.0;
      B.within(at(bx, 0, bz), () => F.coffeeBar(B, 3));
      for (const q of [-0.8, 0, 0.8]) F.stool(B, bx + q, bz + 0.85);
      F.plant(B, L.maxX - 0.55, bz + 1.4, 1.7, 5);
      F.pinboard(B, bx - 3.1, L.minZ + 1.5, 0.12, r);
      for (const s of [-1, 1])
        B.within(at(s * screens.x, 0, screens.z), () => {
          B.wood.add(rbox(screens.w + 0.1, 0.06, 0.08, 0.01), OAK, at(0, 2.02, 0), { grain: 0.8 });
          B.wood.add(rbox(screens.w + 0.1, 0.52, 0.07, 0.01), OAK, at(0, 0.26, 0), { grain: 0.8 });
          for (const e of [-1, 1])
            B.metal.add(rbox(0.09, 0.03, 0.46, 0.012), 0x3b3f42, at(e * (screens.w / 2 - 0.12), 0.016, 0));
          for (let i = 0; i <= 3; i++)
            B.wood.add(rbox(0.05, 1.5, 0.07, 0.01), OAK, at((-0.5 + i / 3) * (screens.w + 0.05), 1.26, 0), {
              grain: 0.8,
              along: "y",
            });
          F.shade(B, 0, 0, screens.w + 0.6, 0.8);
          F.touch(B, 0, 0, screens.w + 0.22, 0.24);
          F.touch(B, 0, 0, screens.w + 0.18, 0.17);
          const g = new THREE.Mesh(new THREE.PlaneGeometry(screens.w, 1.48), M.glass);
          g.position.set(s * screens.x, 1.26, screens.z);
          g.renderOrder = 5;
          this.group.add(g);
          this.panes.push(g);
          F.plant(B, s * (screens.w / 2 - 0.3), 0.55, 1.05, s > 0 ? 4 : 8);
        });
      // open side: planters and a long bench looking out
      for (let q = L.minZ + 6.5, i = 0; q < L.maxZ - 1.5; q += 5.4, i++) {
        F.plant(B, L.maxX - 0.55, q, i % 2 ? 1.5 : 1.95, 12 + i, { kind: i % 2 ? "" : "palm" });
        if (q + 3.6 < L.maxZ)
          B.within(at(L.maxX - 0.5, 0, q + 2.7), () => {
            B.wood.add(rbox(0.42, 0.06, 2.4, 0.014), OAK, at(0, 0.44, 0), { grain: 0.8, along: "z" });
            for (const s of [-1, 1])
              B.wood.add(rbox(0.38, 0.4, 0.06, 0.01), OAK, at(0, 0.21, s * 0.95), { grain: 0.8 });
            B.fabric.add(rbox(0.4, 0.05, 1.2, 0.02), SAGE, at(0, 0.49, -0.45));
            F.shade(B, 0, 0, 0.9, 2.9);
          });
      }
      F.plant(B, L.minX + 0.75, L.maxZ - 0.75, 1.8, 21);
      F.plant(B, L.maxX - 0.6, L.maxZ - 0.7, 1.4, 26);
      pour(B, M, this.group);
      // the building shows in the lake too
      [this.shell, this.left, this.back, this.group].forEach((g) => g.traverse((o) => o.layers.enable(1)));
    }
    makeDesk(id, big) {
      const g = new THREE.Group(),
        B = newBags(),
        r = rng(K.hash(id) + 5),
        h = K.hash(id),
        w = big ? 2.1 : 1.6,
        d = big ? 0.9 : 0.78,
        back = -d / 2 + 0.2;
      F.desk(B, w, d, big, (h % 13) * 0.37);
      const mw = big ? 0.74 : 0.62;
      F.monitor(B, 0, back, mw, 0);
      if (h % 3 === 1 || big) F.monitor(B, -mw * 0.96, back + 0.09, mw * 0.8, 0.42);
      F.keyboard(B, 0, 0.14);
      F.papers(B, w / 2 - 0.3, 0.12, r);
      F.mug(B, -w / 2 + 0.3, 0.754, 0.16, [0xf7f4ee, CLAY, SAGE, 0x2f5d73, MUSTARD][h % 5]);
      if (h % 4 === 0 || big) F.plant(B, w / 2 - 0.38, back - 0.02, 0.4, h % 89, { desk: true, y: 0.754 });
      else if (h % 4 === 1) F.books(B, w / 2 - 0.5, 0.754, back - 0.06, 0.2, r);
      // With two screens the left corner is taken: the lamp moves to the right one, and leans over the papers.
      const two = h % 3 === 1 || big;
      F.deskLamp(B, two ? w / 2 - 0.15 : -w / 2 + 0.16, two ? back - 0.06 : back, two ? 1 : -1);
      pour(B, this.M, g);
      const mat = K.makeScreen(this.M),
        sh = mw * 0.58;
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(mw - 0.026, sh - 0.026), mat);
      scr.position.set(0, 0.755 + 0.13 + sh / 2, back - 0.004);
      g.add(scr);
      if (h % 3 === 1 || big) {
        const w2 = mw * 0.8,
          s2 = new THREE.Mesh(new THREE.PlaneGeometry(w2 - 0.024, w2 * 0.58 - 0.024), mat);
        s2.position
          .set(-mw * 0.96, 0.755 + 0.13 + (w2 * 0.58) / 2, back + 0.09)
          .add(new THREE.Vector3(Math.sin(0.42), 0, Math.cos(0.42)).multiplyScalar(-0.003));
        s2.rotation.y = 0.42;
        g.add(s2);
      }
      g.userData = { w, d, screen: mat.uniforms };
      return g;
    }
    makeChair(id, big) {
      const B = newBags(),
        c = big ? 0x6a4632 : [0x3d4a52, 0x7a8b7c, 0xb08863, 0x4a5a6d][K.hash(id) % 4];
      for (let i = 0; i < 5; i++) {
        const a = i * 1.2566;
        B.metal.add(
          K.tube(
            [new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(Math.sin(a) * 0.29, 0.065, Math.cos(a) * 0.29)],
            [0.024, 0.016],
            6,
          ),
          0x3a3e43,
        );
        B.matte.add(
          cyl(0.028, 0.028, 0.035, 12),
          0x1c1e21,
          at(Math.sin(a) * 0.29, 0.03, Math.cos(a) * 0.29, 0, a, Math.PI / 2),
        );
      }
      B.metal.add(cyl(0.024, 0.03, 0.32, 12), 0x8d9298, at(0, 0.26, 0));
      B.fabric.add(rbox(0.5, 0.075, 0.48, 0.035, 2), c, at(0, 0.45, 0.01));
      B.fabric.add(rbox(0.45, big ? 0.68 : 0.52, 0.06, 0.03, 2), c, at(0, big ? 0.86 : 0.8, 0.25, 0.12));
      B.metal.add(rbox(0.05, 0.36, 0.022, 0.008), 0x3a3e43, at(0, 0.55, 0.27, 0.12));
      for (const s of [-1, 1]) {
        B.metal.add(rbox(0.025, 0.2, 0.03, 0.008), 0x3a3e43, at(s * 0.27, 0.55, 0.05));
        B.matte.add(rbox(0.055, 0.025, 0.24, 0.011, 2), 0x23272b, at(s * 0.27, 0.66, 0.02));
      }
      const g = new THREE.Group();
      pour(B, this.M, g);
      return g;
    }
  };
  Object.assign(K, { WALL, SEAT });
})();
