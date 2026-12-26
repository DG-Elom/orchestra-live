// Renderer, camera, sunlight and the two moods: morning by the lake, and dusk with the lamps on.
(function () {
  const K = window.Office,
    { C } = K;
  const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

  const MOODS = {
    light: {
      zenith: [0.05, 0.2, 0.62],
      horizon: [0.46, 0.68, 0.9],
      glow: [0.95, 0.72, 0.42],
      sunDir: dir(-0.55, 0.58, -0.6),
      disc: 9,
      cloud: 1,
      stars: 0,
      deep: [0.014, 0.052, 0.066],
      shallow: [0.075, 0.115, 0.075],
      glitter: [1, 0.86, 0.62],
      fog: [0.46, 0.63, 0.8],
      fogDensity: 0.0038,
      open: [0.2, 0.42],
      exposure: 0.78,
      sun: 0xffdcae,
      sunPower: 2.9,
      sky: 0xc4dcf4,
      bounce: 0x8f8266,
      fill: 0.2,
      spill: [0, 0, 0],
      ghost: 2.4,
      closed: [0.62, 0.6, 0.56],
      glint: 0.9,
      env: 0.5,
      lamps: 0,
      inside: 0.24,
      lampGlow: 0.12,
      pool: 0,
      face: 0.05,
      screen: 1.05,
    },
    dark: {
      zenith: [0.012, 0.022, 0.06],
      horizon: [0.2, 0.13, 0.15],
      glow: [0.75, 0.26, 0.1],
      sunDir: dir(-0.62, 0.17, -0.78),
      disc: 0,
      cloud: 0.55,
      stars: 0.5,
      deep: [0.004, 0.009, 0.018],
      shallow: [0.012, 0.017, 0.02],
      glitter: [0.3, 0.12, 0.055],
      fog: [0.075, 0.062, 0.088],
      fogDensity: 0.0052,
      open: [0.05, 0.16],
      exposure: 1.05,
      sun: 0x93a9d8,
      sunPower: 0.13,
      keyDir: dir(-0.5, 0.75, -0.42),
      sky: 0x53679a,
      bounce: 0x2f2a2a,
      fill: 0.68,
      spill: [0.5, 0.27, 0.11],
      ghost: 3.6,
      closed: [0.2, 0.13, 0.08],
      glint: 0.25,
      env: 0.24,
      lamps: 1,
      inside: 2.3,
      lampGlow: 3.4,
      pool: 0.5,
      face: 0.22,
      screen: 1.5,
    },
  };

  K.Stage = class {
    constructor(host, o = {}) {
      const R = (this.R = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: !!o.keep,
      }));
      R.outputEncoding = THREE.sRGBEncoding;
      R.toneMapping = THREE.ACESFilmicToneMapping;
      R.shadowMap.enabled = true;
      R.shadowMap.type = THREE.PCFSoftShadowMap;
      R.shadowMap.autoUpdate = false;
      host.prepend(R.domElement);
      const S = (this.S = new THREE.Scene());
      S.fog = new THREE.FogExp2(0xffffff, 0.003);
      this.cam = new THREE.PerspectiveCamera(34, 1, 0.5, 900);
      this.cam.layers.set(0);
      this.sun = new THREE.DirectionalLight(0xffffff, 1);
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(o.shadow || 4096, o.shadow || 4096);
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.035;
      this.sun.shadow.radius = 2.2;
      S.add(this.sun, this.sun.target);
      this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.4);
      S.add(this.hemi);
      this.lamps = [0, 1, 2, 3].map(() => {
        const l = new THREE.PointLight(C(0xffbf80), 0, 14, 1.8);
        S.add(l);
        return l;
      });
      this.land = new K.Landscape(S);
      this.room = new K.Room(S);
      this.people = new THREE.Group();
      S.add(this.people);
      // what the glass mirrors: the room without its people, redrawn when the furniture or the light changes
      // (with the ceiling and the two walls that the cut-away model leaves out)
      this.closed = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ side: THREE.BackSide }),
      );
      this.closed.visible = false;
      S.add(this.closed);
      this.eye = new THREE.CubeCamera(
        0.1,
        700,
        new THREE.WebGLCubeRenderTarget(512, {
          encoding: THREE.sRGBEncoding,
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter,
        }),
      );
      this.probeIn = 1;
      [this.sun, this.hemi, ...this.lamps].forEach((l) => l.layers.enable(1));
      this.pm = new THREE.PMREMGenerator(R);
      this.every = 1;
      this.tick = 0;
      this.shadowDirty = true;
    }
    // L is the room. The shadow frustum hugs the building plus the trees that can shade it.
    fit(L) {
      this.L = L;
      const cx = (L.minX + L.maxX) / 2,
        cz = (L.minZ + L.maxZ) / 2,
        r = Math.hypot(L.maxX - L.minX, L.maxZ - L.minZ) / 2 + 7,
        c = this.sun.shadow.camera;
      c.left = -r;
      c.right = r;
      c.top = r;
      c.bottom = -r;
      c.near = 1;
      c.far = 120;
      c.updateProjectionMatrix();
      this.centre = new THREE.Vector3(cx, 0, cz);
      this.lamps.forEach((l, i) => l.position.fromArray(this.room.lights[i]));
      const G = this.room.M.glass.uniforms;
      G.uMin.value.set(L.minX, 0, L.minZ);
      G.uMax.value.set(L.maxX, 3.4, L.maxZ);
      G.uEye.value.set(cx, 1.5, cz);
      this.eye.position.copy(G.uEye.value);
      this.closed.position.set(cx, 1.68, cz);
      this.closed.scale.set(L.maxX - L.minX + 0.6, 3.5, L.maxZ - L.minZ + 0.6);
      this.probeIn = 1;
      this.land.plantAround(L);
      this.aim();
      this.shadowDirty = true;
    }
    aim() {
      const m = this.m,
        d = m && (m.keyDir || m.sunDir);
      if (!d || !this.centre) return;
      this.sun.position.copy(this.centre).addScaledVector(d, 60);
      this.sun.target.position.copy(this.centre);
      this.sun.target.updateMatrixWorld();
    }
    mood(name) {
      const m = (this.m = MOODS[name]),
        S = this.S;
      this.land.mood(m);
      S.fog.color.setRGB(...m.fog);
      S.fog.density = m.fogDensity;
      this.R.toneMappingExposure = m.exposure;
      this.R.setClearColor(new THREE.Color(...m.fog));
      this.sun.color.copy(C(m.sun));
      this.sun.intensity = m.sunPower;
      this.hemi.color.copy(C(m.sky));
      this.hemi.groundColor.copy(C(m.bounce));
      this.hemi.intensity = m.fill;
      this.lamps.forEach((l) => (l.intensity = m.inside));
      this.aim();
      this.environments();
      const M = this.room.M;
      Object.values(M).forEach((q) => {
        if (q.isMeshStandardMaterial) {
          q.envMap = this.inside;
          q.envMapIntensity = m.env;
          q.needsUpdate = true;
        }
      });
      M.deck.envMap = this.outside;
      M.lamp.emissiveIntensity = m.lampGlow;
      M.people.userData.fill.value = m.face;
      M.pool.opacity = m.pool;
      M.pool.visible = m.pool > 0;
      M.contact.opacity = m.lamps ? 0.4 : 0.3;
      M.glass.uniforms.uGhost.value = m.ghost;
      M.glass.uniforms.uGlint.value = m.glint;
      this.closed.material.color.setRGB(...m.closed);
      this.probeIn = 1;
      this.land.bark.envMapIntensity = m.lamps ? 1 : 1.5;
      this.land.leafMaterials.forEach((q) => (q.envMapIntensity = m.lamps ? 1 : m.env * 1.15));
      this.shadowDirty = true;
    }
    // Two small environment maps: open sky for the outdoors, a warm room lit by its windows for the furniture.
    environments() {
      if (this.outside) {
        this.outTarget.dispose();
        this.inTarget.dispose();
      }
      const m = this.m,
        q = new THREE.Scene(),
        dome = this.land.dome.clone();
      q.add(dome);
      const flat = (c, w, h, x, y, z, rx, ry) => {
        const p = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, toneMapped: false }),
        );
        p.position.set(x, y, z);
        p.rotation.set(rx, ry, 0);
        q.add(p);
        return p;
      };
      const tone = this.R.toneMapping,
        enc = this.R.outputEncoding;
      this.R.toneMapping = THREE.NoToneMapping;
      const lit = m.lamps ? 0.16 : 1;
      const floor = flat(
        new THREE.Color(0.12 * lit + 0.01, 0.15 * lit + 0.01, 0.08 * lit + 0.01),
        400,
        400,
        0,
        -3,
        0,
        -Math.PI / 2,
        0,
      );
      this.outTarget = this.pm.fromScene(q, 0.02, 0.1, 800);
      this.outside = this.outTarget.texture;
      this.S.environment = this.outside;
      floor.material.color.setRGB(
        0.42 * lit + (m.lamps ? 0.1 : 0),
        0.3 * lit + (m.lamps ? 0.05 : 0),
        0.19 * lit + (m.lamps ? 0.02 : 0),
      );
      const warm = m.lamps ? [0.85, 0.52, 0.28] : [0.86, 0.84, 0.8];
      flat(new THREE.Color(...warm), 16, 16, 0, 5, 1.5, Math.PI / 2, 0);
      flat(new THREE.Color(warm[0] * 0.55, warm[1] * 0.52, warm[2] * 0.48), 16, 8, 0, 1, 8, 0, 0);
      flat(new THREE.Color(warm[0] * 0.62, warm[1] * 0.6, warm[2] * 0.56), 16, 8, -8, 1, 0, 0, Math.PI / 2);
      this.inTarget = this.pm.fromScene(q, 0.03, 0.1, 800);
      this.inside = this.inTarget.texture;
      this.R.toneMapping = tone;
      this.R.outputEncoding = enc;
    }
    size(w, h, dpr) {
      this.R.setPixelRatio(dpr);
      this.R.setSize(w, h);
      this.cam.aspect = w / h;
      this.cam.updateProjectionMatrix();
    }
    // `every` spaces out the two extra passes (shadows, lake mirror) on slow machines.
    frame(time) {
      const c = this.cam,
        due = this.tick++ % this.every === 0 || this.shadowDirty;
      this.prepare(time);
      this.R.shadowMap.needsUpdate = due;
      if (due) this.land.lake.reflect(this.R, this.S, c);
      this.R.render(this.S, c);
      this.shadowDirty = false;
      if (this.probeIn > 0 && --this.probeIn === 0) this.probe();
    }
    probe() {
      const { left, back, panes, M } = this.room,
        seen = [left.visible, back.visible];
      [this.people, ...panes].forEach((o) => (o.visible = false));
      left.visible = back.visible = this.closed.visible = true;
      this.R.shadowMap.needsUpdate = false;
      this.eye.update(this.R, this.S);
      M.glass.uniforms.uRoom.value = this.eye.renderTarget.texture;
      [this.people, ...panes].forEach((o) => (o.visible = true));
      [left.visible, back.visible] = seen;
      this.closed.visible = false;
    }
    // Moves wind and water on, and hides the walls that stand between the camera and the room.
    prepare(time) {
      const c = this.cam,
        L = this.L;
      c.updateMatrixWorld();
      this.land.frame(time, c, c.position.distanceTo(this.centre) - Math.hypot(L.maxX - L.minX, L.maxZ - L.minZ) * 0.3);
      this.room.left.visible = c.position.x > L.minX - 0.4;
      this.room.back.visible = c.position.z > L.minZ - 0.2;
      const b = this.room.boat,
        h = this.room.boatHome;
      b.position.set(h.x + Math.sin(time * 0.23) * 0.05, h.y + Math.sin(time * 0.9) * 0.018, h.z);
      b.rotation.set(
        Math.sin(time * 0.7) * 0.012,
        0.06 + Math.sin(time * 0.23) * 0.03,
        Math.sin(time * 0.83 + 1) * 0.02,
      );
    }
  };
  K.MOODS = MOODS;
})();
