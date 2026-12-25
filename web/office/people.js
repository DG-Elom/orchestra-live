// The people (and the small robots that stand for sub-agents). Everyone faces -z at yaw 0.
// Hands and feet are placed by inverse kinematics: feet stay planted while walking, hands reach the keyboard.
(function () {
  const K = window.Office,
    { C, at, rng, rbox, ball, cyl, clamp, lerp, smooth, angLerp } = K,
    V = (x, y, z) => new THREE.Vector3(x, y, z);
  const THIGH = 0.43,
    SHIN = 0.41,
    ANKLE = 0.075,
    UPPER = 0.275,
    FORE = 0.3,
    STAND = 0.948,
    SIT = 0.56,
    STRIDE = 1.36;

  // ---------- shapes ----------
  // Smooth closed surface through horizontal rings [y, half width, half depth, z offset].
  function loft(rings, seg = 18, pow = 2.25) {
    const P = [],
      I = [],
      n = rings.length;
    rings.forEach(([y, rx, rz, cz = 0]) => {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2,
          c = Math.cos(a),
          s = Math.sin(a),
          k = Math.pow(Math.pow(Math.abs(c), pow) + Math.pow(Math.abs(s), pow), -1 / pow);
        P.push(c * k * rx, y, s * k * rz + cz);
      }
    });
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < seg; i++) {
        const a = j * seg + i,
          b = j * seg + ((i + 1) % seg),
          c = a + seg,
          d = b + seg;
        I.push(a, c, b, b, c, d);
      }
    const lo = P.length / 3;
    P.push(0, rings[0][0], rings[0][3] || 0, 0, rings[n - 1][0], rings[n - 1][3] || 0);
    for (let i = 0; i < seg; i++) {
      I.push(lo, i, (i + 1) % seg);
      I.push(lo + 1, (n - 1) * seg + ((i + 1) % seg), (n - 1) * seg + i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  }
  const HEAD = [
    [0, 0.02, 0.02, -0.05],
    [0.01, 0.036, 0.036, -0.044],
    [0.033, 0.051, 0.058, -0.028],
    [0.065, 0.062, 0.077, -0.013],
    [0.1, 0.07, 0.089, -0.005],
    [0.135, 0.0745, 0.096, 0],
    [0.17, 0.072, 0.093, 0.004],
    [0.2, 0.059, 0.077, 0.006],
    [0.222, 0.037, 0.05, 0.007],
    [0.233, 0.014, 0.018, 0.007],
  ];
  // Hair is a shell around the skull that sinks under the skin wherever the style shows the face.
  function hairShell(o) {
    const g = new THREE.SphereGeometry(1, 36, 26),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        az = Math.acos(clamp(-z / (Math.hypot(x, z) || 1), -1, 1)) / Math.PI,
        edge = az < 0.5 ? lerp(o.front, o.side, smooth(0.16, 0.42, az)) : lerp(o.side, o.back, smooth(0.5, 0.78, az)),
        m = o.beard
          ? smooth(0.42, 0.3, az) * smooth(-0.12, -0.3, y) * (1 - smooth(0.93, 1, -y))
          : smooth(edge - 0.07, edge + 0.07, y);
      const bump = o.curl ? o.curl * Math.sin(x * 17 + y * 5) * Math.sin(y * 19 + z * 7) * Math.sin(z * 18 + x * 6) : 0,
        k = lerp(
          0.88,
          1.035 + o.vol * (0.55 + 0.45 * Math.max(0, y)) + bump + (o.part || 0) * Math.max(0, x) * Math.max(0, y),
          m,
        );
      p.setXYZ(i, x * 0.0755 * k, 0.128 + y * 0.108 * k, z * 0.097 * k + 0.002);
    }
    g.computeVertexNormals();
    return g;
  }
  const HAIR = [
    { front: 0.52, side: 0.02, back: -0.42, vol: 0.05 },
    { front: 0.44, side: -0.02, back: -0.5, vol: 0.14, part: 0.12 },
    { front: 0.42, side: -0.72, back: -0.92, vol: 0.15, bob: true },
    { front: 0.5, side: 0, back: -0.45, vol: 0.05, bun: true },
    { front: 0.48, side: -0.05, back: -0.5, vol: 0.07, tail: true },
    { front: 0.42, side: -0.15, back: -0.62, vol: 0.4, curl: 0.09 },
    { front: 0.62, side: 0.06, back: -0.4, vol: 0.03, beard: true },
    { front: 0.4, side: -0.6, back: -0.8, vol: 0.13, long: true },
  ];
  const SKIN = [0x7a4a2b, 0xb87a4e, 0xe0aa80, 0xf0c5a0, 0x57331f, 0xcf9468],
    HAIRC = [0x17130f, 0x2c1d13, 0x452c1a, 0x6a4324, 0x1d1a1a, 0x9a7440, 0x6d6a68, 0x241812],
    TOP = [0xb5563c, 0x2f4a6d, 0xd09a3a, 0x4d6b52, 0xe7dfcf, 0x6e4a63, 0x5b7f94, 0x39424d, 0xa3b18a, 0xc9785d],
    TROUSERS = [0x2a3142, 0x3c3f45, 0xa89474, 0x4b5240, 0x33475f],
    SHOES = [0xf1efea, 0x5b3d2a, 0x23252a, 0xf1efea, 0xa94a36];

  // Two-bone inverse kinematics. Both segments hang along -y and the joint folds towards -z (arms) or +z (legs).
  const u = V(0, 0, 0),
    f = V(0, 0, 0),
    dir = V(0, 0, 0),
    side = V(0, 0, 0),
    w = V(0, 0, 0),
    ax = V(0, 0, 0),
    mat = new THREE.Matrix4(),
    neg = V(0, 0, 0);
  function reach(joint, hinge, target, a, b, pole, fold) {
    dir.copy(target);
    const d = clamp(dir.length(), Math.abs(a - b) + 0.01, a + b - 0.004);
    dir.normalize();
    side.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    u.copy(dir)
      .multiplyScalar(ca)
      .addScaledVector(side, Math.sqrt(1 - ca * ca));
    f.copy(dir).multiplyScalar(d).addScaledVector(u, -a).normalize();
    w.copy(f).addScaledVector(u, -f.dot(u));
    if (w.lengthSq() < 1e-8) w.copy(side).negate();
    w.normalize().multiplyScalar(fold);
    neg.copy(u).negate();
    w.negate();
    ax.crossVectors(neg, w);
    mat.makeBasis(ax, neg, w);
    joint.quaternion.setFromRotationMatrix(mat);
    hinge.rotation.set(fold * Math.acos(clamp(f.dot(u), -1, 1)), 0, 0);
  }

  const mesh = (B, M) => B.mesh(M);
  // Hand hanging from the wrist: fingers along -y, palm turned inwards, thumb forwards.
  function hand(s, skin) {
    const b = new K.Bag();
    b.add(
      loft(
        [
          [-0.092, 0.0105, 0.034],
          [-0.074, 0.0135, 0.039],
          [-0.04, 0.0155, 0.036],
          [-0.014, 0.0165, 0.027],
          [0.014, 0.0185, 0.0245],
        ],
        14,
      ),
      skin,
    );
    [0.06, 0.07, 0.066, 0.05].forEach((l, i) => {
      const z = -0.0275 + i * 0.0183;
      b.add(
        K.tube(
          [
            V(0, -0.082, z),
            V(-s * 0.005, -0.09 - l * 0.45, z),
            V(-s * 0.02, -0.088 - l * 0.8, z),
            V(-s * 0.034, -0.086 - l, z),
          ],
          [0.0092, 0.0088, 0.008, 0.005],
          8,
        ),
        skin,
      );
    });
    b.add(
      K.tube(
        [
          V(0, -0.012, -0.02),
          V(-s * 0.008, -0.042, -0.042),
          V(-s * 0.014, -0.07, -0.052),
          V(-s * 0.02, -0.096, -0.054),
        ],
        [0.012, 0.0125, 0.0105, 0.006],
        8,
      ),
      skin,
    );
    return b;
  }
  // A strip lying on a lofted body, front side, between two heights; edges(k) gives its sides, k going from 0 to 1 upwards.
  function patch(rings, y0, y1, edges, off) {
    const P = [],
      I = [],
      nx = 6,
      ny = 14;
    for (let j = 0; j <= ny; j++) {
      const k = j / ny,
        y = lerp(y0, y1, k),
        n = Math.max(
          1,
          rings.findIndex((r) => r[0] >= y),
        ),
        [a, b] = [rings[n - 1], rings[n]],
        q = (y - a[0]) / (b[0] - a[0]),
        rx = lerp(a[1], b[1], q),
        rz = lerp(a[2], b[2], q),
        cz = lerp(a[3] || 0, b[3] || 0, q),
        [x0, x1] = edges(k).sort((m, l) => m - l);
      for (let i = 0; i <= nx; i++) {
        const x = lerp(x0, x1, i / nx);
        P.push(x, y, cz - off - rz * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / rx, 2.25)), 1 / 2.25));
      }
    }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i,
          c = a + nx + 1;
        I.push(a, c, a + 1, a + 1, c, c + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  }
  function human(M, id, role) {
    const h = K.hash(id),
      r = rng(h + 3),
      pick = (l, k) => l[(h >> k) % l.length],
      skin = C(pick(SKIN, 1)),
      style = HAIR[(h >> 4) % HAIR.length],
      hair = C(pick(HAIRC, 7)),
      top = role === "you" ? 0x26303c : role === "root" ? 0x1f6f68 : pick(TOP, 2),
      legs = role ? 0x34373d : pick(TROUSERS, 5),
      shoe = pick(SHOES, 6),
      short = !role && (h >> 9) % 4 === 0,
      tall = 0.96 + r() * 0.08,
      wide = 0.94 + r() * 0.1;
    const root = new THREE.Group(),
      hips = new THREE.Group(),
      spine = new THREE.Group(),
      head = new THREE.Group(),
      g = (y, x = 0, z = 0) => {
        const q = new THREE.Group();
        q.position.set(x, y, z);
        return q;
      };
    root.add(hips);
    let B = new K.Bag();
    B.add(
      loft([
        [-0.115, 0.04, 0.05, 0.004],
        [-0.095, 0.1, 0.085, 0.004],
        [-0.05, 0.15, 0.106, 0.004],
        [0.01, 0.15, 0.106, 0.003],
        [0.06, 0.134, 0.094],
        [0.09, 0.12, 0.085],
      ]),
      legs,
    );
    hips.add(mesh(B, M.people));
    spine.position.y = 0.05;
    hips.add(spine);
    B = new K.Bag();
    const S = wide;
    const TORSO = [
      [-0.052, 0.15, 0.108, 0.002],
      [-0.05, 0.16, 0.117, 0.002],
      [-0.03, 0.163, 0.12, 0.002],
      [0.03, 0.153 * S, 0.114, 0],
      [0.09, 0.145 * S, 0.108, -0.002],
      [0.2, 0.155 * S, 0.114, -0.004],
      [0.28, 0.17 * S, 0.116, -0.002],
      [0.335, 0.194 * S, 0.107, 0.001],
      [0.372, 0.21 * S, 0.095, 0.004],
      [0.402, 0.203 * S, 0.083, 0.007],
      [0.425, 0.168 * S, 0.075, 0.009],
      [0.445, 0.115, 0.068, 0.011],
      [0.464, 0.068, 0.062, 0.012],
    ];
    B.add(loft(TORSO, 28), top);
    B.add(K.limb(0.052, 0.055, 0.08, 16), skin, at(0, 0.512, 0.008, -0.08, 0, 0, 1, 1, 1.08));
    if (role === "you") {
      // open jacket: a shirt between two lapels
      B.add(
        patch(TORSO, 0.19, 0.462, (k) => [-0.05 * k, 0.05 * k], 0.0035),
        0xf2ece0,
      );
      for (const e of [-1, 1])
        B.add(
          patch(
            TORSO,
            0.185,
            0.458,
            (k) => [e * (0.05 * k - 0.002), e * (0.05 * k + 0.034 * Math.sin(Math.PI * clamp(k * 0.86 + 0.1, 0, 1)))],
            0.007,
          ),
          C(top).clone().multiplyScalar(1.5),
        );
      B.add(K.torus, 0xf2ece0, at(0, 0.468, 0.004, Math.PI / 2, 0, 0, 2.5, 2.5, 2.6));
    } else if ((h >> 11) % 3 === 0) {
      // a scooped neck: skin down to the collarbone, higher on the nape
      B.add(
        patch(TORSO, 0.402, 0.463, (k) => [-0.056 * Math.sqrt(k), 0.056 * Math.sqrt(k)], 0.002),
        skin,
      );
      B.add(K.torus, C(top).clone().multiplyScalar(0.82), at(0, 0.434, -0.014, 1.1, 0, 0, 2.7, 3.3, 1.8));
    } else
      B.add(K.torus, C(top).clone().multiplyScalar(0.86), at(0, 0.462, 0.008, Math.PI / 2 - 0.12, 0, 0, 2.5, 2.4, 1.6));
    spine.add(mesh(B, M.people));
    head.position.set(0, 0.488, 0);
    head.scale.setScalar(1.07);
    spine.add(head);
    B = new K.Bag();
    B.add(loft(HEAD, 24, 2.12), skin);
    for (const s of [-1, 1]) {
      B.add(ball(0.02, 10, 8), skin, at(s * 0.0745, 0.108, 0.01, 0, 0, s * -0.12, 0.45, 1.1, 0.8));
      B.add(ball(0.0085, 10, 8), 0x1a1410, at(s * 0.029, 0.121, -0.0885, 0, 0, 0, 0.9, 1.25, 0.6));
      B.add(rbox(0.03, 0.0055, 0.008, 0.0025), hair, at(s * 0.03, 0.144, -0.0895, 0, s * -0.22, s * -0.1));
    }
    B.add(
      loft(
        [
          [0, 0.013, 0.012, -0.005],
          [0.012, 0.011, 0.012, -0.006],
          [0.04, 0.006, 0.006, 0],
        ],
        10,
      ),
      skin,
      at(0, 0.084, -0.0885),
    );
    B.add(
      K.tube(
        [
          V(-0.021, 0.0575, -0.0835),
          V(-0.011, 0.0535, -0.0888),
          V(0.001, 0.0525, -0.0903),
          V(0.012, 0.0538, -0.0886),
          V(0.0215, 0.0585, -0.083),
        ],
        [0.0012, 0.0027, 0.003, 0.0027, 0.0012],
        6,
      ),
      skin.clone().multiply(new THREE.Color(0.55, 0.3, 0.28)),
    );
    B.add(hairShell(Object.assign({}, style, { beard: false })), hair);
    if (style.beard) B.add(hairShell(style), hair);
    if (style.bun) B.add(ball(0.042, 14, 10), hair, at(0, 0.205, 0.08));
    if (style.tail) {
      B.add(
        K.tube(
          [
            V(0, 0.178, 0.085),
            V(0, 0.172, 0.118),
            V(0, 0.13, 0.142),
            V(0, 0.06, 0.138),
            V(0, -0.005, 0.12),
            V(0, -0.05, 0.112),
          ],
          [0.014, 0.024, 0.029, 0.026, 0.017, 0.003],
          12,
        ),
        hair,
      );
    }
    if (style.bob || style.long)
      B.add(
        loft(
          style.long
            ? [
                [-0.115, 0.02, 0.012, 0.114],
                [-0.1, 0.05, 0.02, 0.114],
                [-0.04, 0.074, 0.03, 0.096],
                [0.03, 0.082, 0.044, 0.064],
                [0.09, 0.083, 0.058, 0.046],
                [0.14, 0.07, 0.06, 0.036],
              ]
            : [
                [0, 0.055, 0.03, 0.062],
                [0.015, 0.078, 0.044, 0.056],
                [0.06, 0.084, 0.056, 0.046],
                [0.12, 0.08, 0.062, 0.038],
              ],
          20,
        ),
        hair,
      );
    if ((h >> 13) % 4 === 0)
      for (const s of [-1, 1]) {
        B.add(
          new THREE.TorusGeometry(0.0235, 0.0021, 8, 28),
          0x23252a,
          at(s * 0.0295, 0.12, -0.1, 0, s * -0.12, 0, 1, 0.92, 1),
        );
        B.add(rbox(0.0028, 0.0036, 0.105, 0.001), 0x23252a, at(s * 0.0655, 0.124, -0.048, 0, s * 0.24));
      }
    head.add(mesh(B, M.people));
    const arms = [-1, 1].map((s) => {
      const sh = g(0.355, s * 0.163 * S, 0.004),
        el = g(-UPPER);
      spine.add(sh);
      sh.add(el);
      let b = new K.Bag();
      b.add(K.limb(0.05, 0.042, UPPER, 18), top);
      if (short) b.add(K.limb(0.04, 0.036, UPPER, 10), skin, at(0, -0.002, 0));
      sh.add(mesh(b, M.people));
      b = new K.Bag();
      b.add(K.limb(0.0425, 0.031, FORE - 0.075, 12), short ? skin : top);
      if (!short) b.add(cyl(0.034, 0.034, 0.018, 12), C(top).clone().multiplyScalar(0.8), at(0, -FORE + 0.082, 0));
      el.add(mesh(b, M.people));
      const ha = g(-FORE + 0.078);
      ha.add(mesh(hand(s, skin), M.people));
      el.add(ha);
      return { s, sh, el, ha };
    });
    const limbs = [-1, 1].map((s) => {
      const hip = g(-0.045, s * 0.083),
        kn = g(-THIGH),
        an = g(-SHIN);
      hips.add(hip);
      hip.add(kn);
      kn.add(an);
      let b = new K.Bag();
      b.add(K.limb(0.088, 0.058, THIGH, 16), legs);
      hip.add(mesh(b, M.people));
      b = new K.Bag();
      b.add(K.limb(0.0575, 0.042, SHIN - 0.02, 12), legs);
      kn.add(mesh(b, M.people));
      b = new K.Bag();
      b.add(
        loft(
          [
            [-ANKLE, 0.041, 0.118, -0.062],
            [-ANKLE + 0.018, 0.045, 0.125, -0.062],
          ],
          16,
          2.6,
        ),
        C(shoe).clone().multiplyScalar(0.72),
      );
      b.add(
        loft(
          [
            [-ANKLE + 0.018, 0.043, 0.121, -0.062],
            [-ANKLE + 0.045, 0.04, 0.105, -0.052],
            [-0.012, 0.035, 0.062, -0.012],
            [0.012, 0.034, 0.045, 0],
          ],
          16,
          2.4,
        ),
        shoe,
      );
      an.add(mesh(b, M.people));
      return { s, hip, kn, an };
    });
    root.scale.setScalar(tall);
    return { root, hips, spine, head, arms, limbs, tall };
  }
  function robot(M, id) {
    const h = K.hash(id),
      shell = [0xeef0ee, 0xe9e2d6, 0xdfe7ea][h % 3],
      trim = [0xd8763f, 0x3f7f86, 0xd9a441, 0x6f8f5f][(h >> 3) % 4],
      root = new THREE.Group(),
      body = new THREE.Group(),
      head = new THREE.Group();
    root.add(body);
    let B = new K.Bag();
    B.add(
      K.lathe(
        [
          [0.001, 0.05],
          [0.15, 0.05],
          [0.185, 0.085],
          [0.185, 0.12],
          [0.13, 0.17],
          [0.07, 0.2],
          [0.001, 0.2],
        ],
        28,
      ),
      0x3a4046,
    );
    for (const s of [-1, 1]) B.add(cyl(0.075, 0.075, 0.045, 20), 0x1f2226, at(s * 0.165, 0.075, 0, 0, 0, Math.PI / 2));
    B.add(cyl(0.035, 0.035, 0.22, 14), 0x9aa0a6, at(0, 0.28, 0));
    root.add(mesh(B, M.gloss));
    B = new K.Bag();
    B.add(
      loft(
        [
          [0, 0.07, 0.065],
          [0.03, 0.125, 0.105],
          [0.12, 0.152, 0.125],
          [0.24, 0.158, 0.128],
          [0.33, 0.135, 0.108],
          [0.37, 0.07, 0.06],
        ],
        26,
        2.5,
      ),
      shell,
    );
    B.add(
      loft(
        [
          [0.155, 0.1535, 0.1265],
          [0.16, 0.1565, 0.129],
          [0.18, 0.158, 0.1305],
          [0.185, 0.155, 0.1275],
        ],
        26,
        2.5,
      ),
      trim,
    );
    B.add(cyl(0.032, 0.036, 0.06, 14), 0x3a4046, at(0, 0.385, 0));
    body.add(mesh(B, M.gloss));
    body.position.y = 0.36;
    head.position.y = 0.4;
    body.add(head);
    B = new K.Bag();
    B.add(
      loft(
        [
          [0, 0.08, 0.07],
          [0.02, 0.125, 0.105],
          [0.09, 0.142, 0.118],
          [0.16, 0.13, 0.108],
          [0.195, 0.07, 0.06],
        ],
        26,
        2.7,
      ),
      shell,
    );
    B.add(
      loft(
        [
          [0.035, 0.098, 0.03, -0.092],
          [0.05, 0.113, 0.034, -0.095],
          [0.12, 0.113, 0.034, -0.095],
          [0.135, 0.098, 0.03, -0.09],
        ],
        22,
        3.4,
      ),
      0x14181d,
    );
    for (const s of [-1, 1]) B.add(cyl(0.03, 0.03, 0.02, 16), trim, at(s * 0.143, 0.09, 0, 0, 0, Math.PI / 2));
    B.add(cyl(0.005, 0.005, 0.07, 8), 0x3a4046, at(0.06, 0.215, 0.02));
    head.add(mesh(B, M.gloss));
    const glow = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, toneMapped: false }),
      eyes = [-1, 1].map((s) => {
        const e = new THREE.Mesh(ball(0.017, 12, 10), glow);
        e.scale.set(1, 1.35, 0.35);
        e.position.set(s * 0.043, 0.086, -0.1285);
        head.add(e);
        e.userData.shared = true;
        return e;
      });
    const tip = new THREE.Mesh(ball(0.014, 10, 8), glow);
    tip.position.set(0.06, 0.255, 0.02);
    tip.userData.shared = true;
    head.add(tip);
    const arms = [-1, 1].map((s) => {
      const sh = new THREE.Group(),
        el = new THREE.Group();
      sh.position.set(s * 0.165, 0.27, 0);
      el.position.y = -0.2;
      body.add(sh);
      sh.add(el);
      let b = new K.Bag();
      b.add(ball(0.042, 14, 10), trim);
      b.add(K.limb(0.022, 0.022, 0.2, 10), 0x8f959b);
      sh.add(mesh(b, M.gloss));
      b = new K.Bag();
      b.add(K.limb(0.026, 0.028, 0.19, 10), shell);
      b.add(ball(0.036, 12, 10), 0x3a4046, at(0, -0.22, 0, 0, 0, 0, 0.7, 1, 0.9));
      el.add(mesh(b, M.gloss));
      return { s, sh, el };
    });
    return { root, body, head, arms, eyes, glow, robot: true, tall: 1 };
  }

  // ---------- animation ----------
  const T = V(0, 0, 0),
    POLE = [V(-0.55, -0.7, 0.35), V(0.55, -0.7, 0.35)],
    KNEE = V(0, 0.12, -1),
    tmp = V(0, 0, 0);
  // Ankle of one foot through a stride (0 = heel strike): planted, then rolling over the toes, then swinging forwards.
  const DUTY = 0.6,
    AHEAD = -0.3,
    TOES = 0.155,
    HEEL = 0.05,
    foot = { y: 0, z: 0, pitch: 0 };
  function step(q) {
    const swing = q >= DUTY,
      w = swing ? (q - DUTY) / (1 - DUTY) : 0,
      back = AHEAD + STRIDE * DUTY;
    let z,
      lift = 0,
      p;
    if (!swing) {
      z = AHEAD + STRIDE * q;
      p = 0.68 * smooth(0.3, DUTY, q) - 0.3 * (1 - smooth(0, 0.08, q));
    } else {
      // cubic from the last planted point to the next one, leaving and arriving at floor speed
      const v = STRIDE * (1 - DUTY),
        w2 = w * w,
        w3 = w2 * w;
      z = (2 * w3 - 3 * w2 + 1) * back + (w3 - 2 * w2 + w) * v * 0.5 + (3 * w2 - 2 * w3) * AHEAD + (w3 - w2) * v;
      p = lerp(0.68, 0, smooth(0.08, 0.62, w)) - 0.3 * smooth(0.55, 0.95, w);
      lift = 0.05 * Math.pow(Math.sin(Math.PI * Math.min(1, w * 1.08)), 1.5);
    }
    // pitching pivots on the toes (heel up) or on the heel (toes up)
    const c = Math.cos(p),
      n = Math.sin(p),
      arm = p > 0 ? TOES : -HEEL;
    foot.y = ANKLE * c + arm * n + lift;
    foot.z = z - (arm - (arm * c - ANKLE * n));
    foot.pitch = p;
    return foot;
  }
  K.Person = class {
    constructor(M, id, role, isRobot) {
      const h = K.hash(id);
      this.rig = isRobot ? robot(M, id) : human(M, id, role);
      this.root = this.rig.root;
      this.root.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = o.receiveShadow = true;
        }
      });
      this.t = (h % 997) / 31;
      this.sit = 1;
      this.phase = 0;
      this.amp = 0;
      this.carry = 0;
      this.give = 0;
      this.raise = 0;
      this.type = 0;
      this.relax = 0;
      this.look = 0;
      this.nod = 0;
      this.talk = 0;
      this.dt = 0;
      const p = (this.paper = new THREE.Mesh(
        K.box(0.21, 0.004, 0.297),
        new THREE.MeshStandardMaterial({ color: C(0xfbfaf5), roughness: 0.85 }),
      ));
      p.castShadow = true;
      p.userData.shared = true;
      p.visible = false;
      this.root.add(p);
    }
    // s: { sit, moved (metres this frame), state, look (yaw of the point of interest), carry, give, talk,
    //      hold: {p, k}: a point in the world that one hand reaches for, and how much }
    update(dt, s) {
      const R = this.rig,
        k = (v) => 1 - Math.exp(-v * dt);
      this.t += dt;
      const t = this.t,
        still = s.reduced ? 0 : 1;
      this.sit = s.sit;
      const walking = dt > 0 && s.moved / dt > 0.05;
      this.amp += ((walking ? 1 : 0) - this.amp) * k(9);
      this.phase = (this.phase + s.moved / (STRIDE * R.tall)) % 1;
      const seated = s.sit > 0.9,
        work = seated && s.state === "working",
        ease = seated && (s.state === "done" || s.state === "idle");
      this.type += ((work && !s.talk ? 1 : 0) - this.type) * k(5);
      this.relax += ((ease ? 1 : 0) - this.relax) * k(2.5);
      this.raise += ((seated && s.state === "needs" ? 1 : 0) - this.raise) * k(4);
      this.carry += ((s.carry ? 1 : 0) - this.carry) * k(7);
      this.give += ((s.give || 0) - this.give) * k(9);
      this.talk += ((s.talk ? 1 : 0) - this.talk) * k(5);
      this.hold = s.hold ? s.hold.k : 0;
      if (this.hold > 0.01) {
        this.holdAt = s.hold.p;
        if (s.hold.arm === undefined) s.hold.arm = this.root.worldToLocal(tmp.copy(s.hold.p)).x < 0 ? 0 : 1;
        this.holdArm = s.hold.arm;
      }
      const glance =
        still *
        (this.relax * 0.5 * Math.sin(t * 0.23 + Math.sin(t * 0.11) * 2) +
          this.type * 0.16 * Math.sin(t * 0.31) * smooth(0.6, 0.9, Math.sin(t * 0.19)));
      this.look += (clamp(s.look || 0, -1.25, 1.25) + glance - this.look) * k(5);
      this.nod += (this.talk * 0.07 * Math.sin(t * 3.1) - this.nod) * k(8);
      return R.robot ? this.robot(t, still) : this.human(t, still);
    }
    human(t, still) {
      const R = this.rig,
        sit = this.sit,
        up = 1 - sit,
        a = this.amp * up,
        ph = this.phase,
        // The left foot lands at 0, the right one at 0.5. The body is lowest when both feet are down, highest over
        // the standing leg, and leans over that leg; the pelvis turns with the leading leg, shoulders the other way.
        beat = Math.cos((ph - 0.05) * 4 * Math.PI),
        sway = Math.sin(ph * 2 * Math.PI),
        sw = -Math.cos((ph - 0.02) * 2 * Math.PI) * a,
        breathe = still * Math.sin(t * 1.5) * 0.006,
        lean = smooth(0, 1, 4 * sit * up) * 0.62; // people bend forward to get up
      R.hips.position.set(
        -sway * 0.02 * a,
        lerp(STAND, SIT, smooth(0, 1, sit)) - (0.021 + beat * 0.019) * a,
        lerp(0, 0.02, sit),
      );
      R.hips.rotation.set(0, sw * 0.1, sway * 0.035 * a);
      R.spine.rotation.set(
        -(0.05 * a + lean + this.type * 0.1 * sit) + this.relax * 0.17 * sit + this.raise * 0.02 + breathe,
        -sw * 0.19 + this.look * 0.22,
        still * this.relax * Math.sin(t * 0.4) * 0.015 - sway * 0.03 * a,
      );
      R.head.rotation.set(
        0.03 * a +
          lean * 0.7 +
          this.type * 0.02 -
          this.relax * 0.08 +
          this.nod -
          this.type * 0.03 * still * Math.sin(t * 0.7),
        this.look * 0.72,
        still * 0.02 * Math.sin(t * 0.53),
      );
      const key = this.type * sit;
      R.arms.forEach((m, i) => {
        const s = m.s,
          seatedY = -0.33,
          tap = still * key * Math.max(0, Math.sin(t * (i ? 11.3 : 9.7) + Math.sin(t * 2.3 + i) * 3)) * 0.018,
          drift = still * key * Math.sin(t * 0.9 + i * 2) * 0.035;
        // hanging and swinging opposite to the legs, then blended towards lap, keyboard, papers or a raised hand
        T.set(s * 0.045, -0.545 + Math.abs(sw) * 0.03, 0.015 + s * sw * 0.23);
        tmp.set(-s * 0.055, seatedY, -0.27);
        T.lerp(tmp, sit * (1 - key));
        tmp.set(s * 0.075, -0.36, -0.19);
        T.lerp(tmp, this.relax * sit * 0.8);
        tmp.set(-s * (0.176 * 1 - 0.105) + drift, -0.205 + tap, -0.465);
        T.lerp(tmp, key);
        tmp.set(-s * 0.115, -0.2, -0.33);
        T.lerp(tmp, this.carry * up);
        if (i) {
          tmp.set(-0.05, -0.13, -0.5);
          T.lerp(tmp, this.give * up);
          tmp.set(
            0.09,
            0.45 + still * 0.02 * Math.sin(t * 2.2),
            -0.08 + still * 0.05 * Math.sin(t * 4.4) * smooth(0.2, 0.7, Math.sin(t * 0.8)),
          );
          T.lerp(tmp, this.raise);
        } else {
          tmp.set(0.02, -0.52, -0.03);
          T.lerp(tmp, this.give * up);
          tmp.set(-0.06, -0.27, -0.33);
          T.lerp(tmp, this.raise * sit);
          if (still) {
            tmp.set(0.0, -0.17 + 0.05 * Math.sin(t * 2.7), -0.36 + 0.04 * Math.sin(t * 1.9));
            T.lerp(tmp, this.talk * (1 - this.carry) * (0.45 + 0.3 * Math.sin(t * 0.9)));
          }
        }
        const held = this.grasp(R.spine, m, i);
        reach(m.sh, m.el, T, UPPER, FORE, POLE[i], -1);
        // palms turn down over the keyboard, half-way under a sheet, and stay inwards otherwise
        m.ha.rotation.y =
          -s * lerp(0.15, 1.35, Math.max(key, this.carry * up * 0.5, this.relax * sit * 0.7, held * 0.6));
      });
      R.limbs.forEach((m, i) => {
        const q = (ph + i * 0.5) % 1,
          hipY = R.hips.position.y - 0.045,
          f = step(q);
        tmp.set(m.s * lerp(0.012, -0.024, a), lerp(ANKLE, f.y, a) - hipY, f.z * a);
        T.set(m.s * 0.055, ANKLE - hipY, -0.4 - 0.03 * (i ? 1 : -1) * this.relax);
        if (this.relax > 0.01 && i) T.z -= 0.06 * this.relax;
        tmp.lerp(T, smooth(0.15, 1, sit));
        T.copy(tmp).applyAxisAngle(tmp.set(0, 1, 0), -R.hips.rotation.y);
        reach(m.hip, m.kn, T, THIGH, SHIN, KNEE, 1);
        m.an.quaternion.copy(m.hip.quaternion).multiply(m.kn.quaternion).invert();
        m.an.rotateX(-f.pitch * a);
      });
      const p = this.paper;
      p.visible = this.carry > 0.35;
      if (p.visible) {
        p.position.set(
          lerp(0, 0.1, this.give),
          R.hips.position.y + 0.05 + 0.374 - 0.175 + this.give * 0.03,
          -0.34 - this.give * 0.13,
        );
        p.rotation.set(0.32 - this.give * 0.25, 0, Math.sin(ph * 4 * Math.PI) * 0.03 * a);
      }
    }
    // Pulls the target T of arm i towards the point to hold.
    grasp(trunk, m, i) {
      if (this.hold < 0.01 || i !== this.holdArm) return 0;
      trunk.updateWorldMatrix(true, false);
      T.lerp(trunk.worldToLocal(tmp.copy(this.holdAt)).sub(m.sh.position), this.hold);
      return this.hold;
    }
    robot(t, still) {
      const R = this.rig,
        up = 1 - this.sit,
        hover = still * Math.sin(t * 1.9) * 0.006;
      R.body.position.y = lerp(0.36, 0.44, this.sit) + hover;
      R.body.rotation.set(-0.1 * this.amp - 0.05 * this.type, 0, 0);
      R.head.rotation.set(
        0.06 * this.amp + this.nod + 0.03 * Math.sin(t * 0.8) * still,
        this.look * 0.9,
        this.talk * 0.1 * Math.sin(t * 2.3) * still,
      );
      R.arms.forEach((m, i) => {
        const s = m.s,
          tap = still * this.type * Math.max(0, Math.sin(t * (i ? 13 : 11.6) + i)) * 0.02;
        T.set(s * 0.05, -0.4, 0.02);
        tmp.set(-s * 0.08, -0.11 + tap, -0.38);
        T.lerp(tmp, this.type);
        tmp.set(-s * 0.07, -0.09, -0.3);
        T.lerp(tmp, this.carry * up);
        if (i) {
          tmp.set(-0.05, -0.02, -0.4);
          T.lerp(tmp, this.give * up);
          tmp.set(0.08, 0.36, -0.04 + still * 0.05 * Math.sin(t * 4.4));
          T.lerp(tmp, this.raise);
        }
        this.grasp(R.body, m, i);
        reach(m.sh, m.el, T, 0.2, 0.21, POLE[i], -1);
      });
      const blink = still && Math.sin(t * 0.9 + 2 * Math.sin(t * 0.37)) > 0.985 ? 0.12 : 1.35;
      R.eyes.forEach((e) => (e.scale.y = blink));
      const p = this.paper;
      p.visible = this.carry > 0.35;
      if (p.visible) {
        p.position.set(this.give * 0.08, R.body.position.y + 0.2 + this.give * 0.04, -0.33 - this.give * 0.1);
        p.rotation.set(0.3 - this.give * 0.25, 0, 0);
      }
    }
    dispose() {
      this.root.traverse((o) => {
        if (o.isMesh && !o.userData.shared) o.geometry.dispose();
      });
    }
  };
  Object.assign(K, { loft, STRIDE });
})();
