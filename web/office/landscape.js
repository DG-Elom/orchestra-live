// The world around the office: sky, lawn, lake, far shore and trees. Everything is generated, so the
// page needs no image file. Objects also live on layer 1, the only layer the lake reflection renders.
(function () {
  const K = window.Office,
    { C, at, rng, smooth, lerp } = K;
  const WATER = -1.05,
    LAWN = -0.24,
    WORLD = 270;

  // ---------- shoreline and ground ----------
  // Both shores close in on each other far to the left and right, so the lake never runs off the edge of the world.
  const ends = (x) => smooth(120, 215, Math.abs(x));
  const nearShore = (x) =>
    -26.5 -
    12 * ends(x) +
    1.9 * Math.sin(x * 0.052 + 0.9) +
    0.9 * Math.sin(x * 0.131 + 2.2) +
    0.25 * Math.sin(x * 0.47) +
    0.12 * Math.sin(x * 1.9 + 1);
  const farShore = (x) =>
    Math.min(
      nearShore(x) - 5,
      -88 +
        46 * ends(x) +
        7 * Math.sin(x * 0.031 + 1.2) +
        2.6 * Math.sin(x * 0.083 + 0.4) +
        0.5 * Math.sin(x * 0.31) +
        0.2 * Math.sin(x * 1.3),
    );
  const relief = (x, z) =>
    Math.sin(x * 0.021 + 1.7) * 0.5 + Math.sin(z * 0.027 + x * 0.011) * 0.35 + Math.sin(x * 0.053 - z * 0.031) * 0.15;
  function ground(x, z) {
    const near = nearShore(x),
      far = farShore(x);
    if (z >= near) {
      const d = z - near;
      return (
        lerp(WATER, LAWN, smooth(0, 4.2, d)) +
        relief(x, z) * 1.6 * smooth(26, 90, Math.abs(x)) +
        relief(x, z) * smooth(30, 80, z)
      );
    }
    if (z <= far) {
      const d = far - z;
      return (
        lerp(WATER, -0.1, smooth(0, 5, d)) +
        26 * smooth(8, 150, d) * (0.62 + 0.38 * relief(x, z * 0.4)) * (0.55 + 0.45 * smooth(-40, 170, Math.abs(x + 30)))
      );
    }
    return WATER - Math.min(2.6, Math.min(near - z, z - far) * 0.3);
  }

  // Light from the office on the lawn: the outline of the room, and its colour.
  const spill = { uRect: { value: new THREE.Vector4() }, uSpill: { value: new THREE.Color(0, 0, 0) } };
  // What plants do to the ground: a dark foot under each of them (red), and the shadow of the crowns that stand too
  // far out for the shadow map (green). Painted once per planting and per mood.
  const AREA = { x: -132, z: -128, w: 264, h: 240, px: 1024 },
    shade = {
      uShade: { value: null },
      uArea: { value: new THREE.Vector4(AREA.x, AREA.z, 1 / AREA.w, 1 / AREA.h) },
      uCast: { value: 1 },
    },
    // foot: radius of the dark ground; crown: radius and height of the middle; slim: narrower than it is tall
    FORMS = {
      linden: { foot: 2.6, crown: 3.3, high: 6 },
      maple: { foot: 2.4, crown: 2.8, high: 5 },
      birch: { foot: 1.3, crown: 1.7, high: 5.4, tall: 2.6 },
      spruce: { foot: 2, crown: 1.7, high: 4.2, tall: 3.6 },
      willow: { foot: 3.6, crown: 3.8, high: 3.4 },
      poplar: { foot: 1.1, crown: 1, high: 6.5, tall: 5 },
      shrub: { foot: 1.65, crown: 1.25, high: 0.7 },
    };
  function paintShade(plants, sun) {
    const cv = shade.canvas || (shade.canvas = document.createElement("canvas"));
    cv.width = cv.height = AREA.px;
    const g = cv.getContext("2d"),
      kx = AREA.px / AREA.w,
      kz = AREA.px / AREA.h,
      dab = (x, z, rx, rz, turn, colour, hard) => {
        g.save();
        g.translate((x - AREA.x) * kx, (z - AREA.z) * kz);
        g.scale(kx, kz);
        g.rotate(turn);
        g.scale(rx, rz);
        const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        f.addColorStop(0, `rgba(${colour},1)`);
        f.addColorStop(hard, `rgba(${colour},.8)`);
        f.addColorStop(1, `rgba(${colour},0)`);
        g.fillStyle = f;
        g.fillRect(-1, -1, 2, 2);
        g.restore();
      };
    g.fillStyle = "#000";
    g.fillRect(0, 0, AREA.px, AREA.px);
    g.globalCompositeOperation = "lighter";
    const flat = Math.hypot(sun.x, sun.z),
      dx = -sun.x / flat,
      dz = -sun.z / flat,
      reach = Math.min(2.2, flat / sun.y),
      turn = Math.atan2(dz, dx);
    plants.forEach(([kind, x, z, s]) => {
      const f = FORMS[kind],
        far = f.high * s * reach;
      dab(x, z, f.foot * s, f.foot * s, 0, "255,0,0", 0.25);
      if (far > 2) dab(x + (dx * far) / 2, z + (dz * far) / 2, far / 2, 0.24 * s, turn, "0,200,0", 0.8);
      dab(
        x + dx * far,
        z + dz * far,
        (f.crown + (f.tall || 0) * reach * 0.7) * s * 1.08,
        f.crown * s * 1.08,
        turn,
        "0,255,0",
        0.72,
      );
    });
    if (!shade.uShade.value) {
      shade.uShade.value = new THREE.CanvasTexture(cv);
      shade.uShade.value.flipY = false;
      shade.uShade.value.anisotropy = 4;
    }
    shade.uShade.value.needsUpdate = true;
  }
  // The ground is lit by the sun through both: the shadow map near the office, the painted shadows beyond it. Under
  // water both fade within a hand's depth, or the shadow of the jetty would draw a hard line on the lake bed.
  const groundLight = () => {
    const chunk = THREE.ShaderChunk.lights_fragment_begin,
      call =
        /directLight\.color \*= all\( bvec2\( directLight\.visible, receiveShadow \) \) \? getShadow\( (directionalShadowMap[^;]*?) \) : 1\.0;/;
    if (!call.test(chunk)) return "#include <lights_fragment_begin>";
    return chunk.replace(
      call,
      `{ vec3 at = vDirectionalShadowCoord[ i ].xyz / vDirectionalShadowCoord[ i ].w; vec2 rim = abs(at.xy - .5) * 2.;
        float lit = mix(getShadow( $1 ), 1. - painted.g * uCast, smoothstep(.9, 1., max(rim.x, rim.y)));
        directLight.color *= mix(lit, 1., smoothstep(.02, .34, ${WATER.toFixed(2)} - vHigh)); }`,
    );
  };
  function terrain(detail) {
    // Rows follow the two shorelines, so the water meets the bank along a clean curve.
    const near = [
        170, 130, 100, 80, 64, 52, 43, 36, 30, 25, 21, 17.5, 14.5, 12, 10, 8, 6.4, 5, 3.9, 3, 2.2, 1.5, 0.9, 0.4, 0,
        -0.4, -1, -2, -4, -8,
      ],
      far = [-8, -3, -1, -0.3, 0, 0.4, 1, 1.8, 3, 5, 8, 12, 18, 26, 36, 48, 62, 80, 100, 125, 155, 190];
    const P = [],
      Cc = [],
      U = [],
      I = [],
      nx = 150,
      rows = near.length + far.length,
      r = rng(5);
    const grass = C(0x76924a),
      dry = C(0x93994f),
      dark = C(0x5b7a3b),
      sand = C(0xb9a983),
      wet = C(0x6b6048),
      bed = C(0x38453a),
      wood = C(0x2f3f24),
      tmp = new THREE.Color();
    for (let j = 0; j < rows; j++)
      for (let i = 0; i <= nx; i++) {
        const s = (i / nx) * 2 - 1,
          x = Math.sign(s) * Math.pow(Math.abs(s), 1.35) * WORLD,
          isNear = j < near.length,
          d = isNear ? near[j] : far[j - near.length],
          z = isNear ? nearShore(x) + d : farShore(x) - d,
          y = ground(x, z);
        P.push(x, y, z);
        U.push(x / 5.2, z / 5.2);
        const n =
          0.5 + 0.32 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.sin(z * 0.09 + 1.3) + (r() - 0.5) * 0.12;
        tmp.copy(grass).lerp(n > 0.5 ? dry : dark, Math.abs(n - 0.5) * 0.75);
        if (!isNear) tmp.lerp(wood, smooth(1.5, 9, d));
        else if (Math.abs(x) > 78 || z > 62) tmp.lerp(wood, smooth(0, 14, Math.max(Math.abs(x) - 78, z - 62)));
        if (d < 2.4) tmp.lerp(sand, smooth(2.4, 0.9, d) * 0.85);
        if (d < 0.55) tmp.lerp(wet, smooth(0.55, 0.1, d));
        if (d < 0) tmp.lerp(bed, smooth(0, -1.2, d));
        Cc.push(tmp.r, tmp.g, tmp.b);
      }
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i,
          b = a + 1,
          c = a + nx + 1,
          e = c + 1;
        I.push(a, b, c, b, e, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(Cc, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    g.computeVertexNormals();
    const soil = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: detail });
    soil.onBeforeCompile = (q) => {
      Object.assign(q.uniforms, spill, shade);
      q.vertexShader = q.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vHigh;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHigh = position.y;");
      q.fragmentShader = q.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying float vHigh; uniform vec4 uRect, uArea; uniform vec3 uSpill; uniform sampler2D uShade; uniform float uCast; vec2 painted;",
        )
        .replace(
          "#include <aomap_fragment>",
          `#include <aomap_fragment>
          // in the evening the lit room spills onto the grass around it, less so behind its solid left wall
          { vec2 q = vUv * 5.2, off = max(uRect.xy - q, q - uRect.zw); float away = length(max(off, 0.));
            reflectedLight.indirectDiffuse += diffuseColor.rgb * uSpill * exp(-away * .38) * (1. - .85 * smoothstep(0., .8, uRect.x - q.x)); }`,
        )
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          painted = texture2D(uShade, (vUv * 5.2 - uArea.xy) * uArea.zw).rg; diffuseColor.rgb *= 1. - .62 * painted.r;
          // the bank stays dark and damp just above the water, with an uneven upper edge
          { float grain = texture2D(map, vUv * .37).r - .42; diffuseColor.rgb *= mix(vec3(1.), vec3(.42, .43, .46), smoothstep(.2, .02, vHigh - (${WATER.toFixed(2)}) + grain * .7)); }`,
        )
        .replace("#include <lights_fragment_begin>", groundLight());
    };
    const m = new THREE.Mesh(g, soil);
    m.receiveShadow = true;
    return m;
  }
  function grassTexture() {
    const S = 1024,
      fine = K.noise(S, 128, 77, 2),
      soft = K.noise(S, 6, 31, 3);
    return K.texture(
      K.canvas(S, S, (g) => {
        const im = g.createImageData(S, S);
        for (let i = 0; i < fine.length; i++) {
          const v = 172 + (soft[i] - 0.5) * 34 + (fine[i] - 0.5) * 66;
          im.data[i * 4] = v;
          im.data[i * 4 + 1] = v;
          im.data[i * 4 + 2] = v * 0.93;
          im.data[i * 4 + 3] = 255;
        }
        g.putImageData(im, 0, 0);
        const r = rng(4);
        g.lineCap = "round";
        for (let i = 0; i < 26000; i++) {
          const x = r() * S,
            y = r() * S,
            l = 5 + r() * 9,
            dx = (r() - 0.5) * 6,
            v = 96 + r() * 150,
            w = r();
          g.strokeStyle = `rgba(${v * (0.96 + w * 0.1)},${v},${v * (0.7 + w * 0.2)},.42)`;
          g.lineWidth = 0.7 + r() * 0.8;
          for (const oy of y < 16 ? [0, S] : [0]) {
            g.beginPath();
            g.moveTo(x, y + oy);
            g.quadraticCurveTo(x + dx * 0.3, y + oy - l * 0.6, x + dx, y + oy - l);
            g.stroke();
          }
        }
        // a few clover flowers and dry blades, so the lawn is not one flat green
        for (let i = 0; i < 130; i++) {
          g.fillStyle = r() < 0.6 ? "rgba(255,255,248,.75)" : "rgba(226,204,120,.7)";
          g.beginPath();
          g.arc(r() * S, r() * S, 1 + r() * 0.8, 0, 7);
          g.fill();
        }
      }),
      { repeat: true, anisotropy: 16 },
    );
  }

  // ---------- sky ----------
  const SKY = `
    uniform vec3 uZenith, uHorizon, uGlow, uSunDir; uniform float uDisc, uCloud, uTime, uStars; uniform sampler2D uNoise;
    vec3 sky(vec3 d){
      float h = clamp(d.y, 0., 1.), toSun = clamp(dot(d, uSunDir), 0., 1.);
      vec3 c = mix(uHorizon, uZenith, pow(h, .52));
      c += uGlow * (pow(toSun, 5.) * .35 + pow(toSun, 48.) * .5) * (1. - h * .6);
      vec2 p = d.xz / (d.y + .16); p += (texture2D(uNoise, p * .11).rg - .5) * .9;
      float a = texture2D(uNoise, p * vec2(.055, .1) + uTime * .0007).r, b = texture2D(uNoise, p * vec2(.17, .27) - uTime * .0005 + .3).r, e = texture2D(uNoise, p * .47 + .7).r;
      float body = a * .62 + b * .27 + e * .11, cloud = smoothstep(.57, .72, body) * smoothstep(.03, .2, d.y) * uCloud;
      vec3 lit = mix(uHorizon * 1.12 + .05 * uCloud, uGlow * .8 + uHorizon, pow(toSun, 3.) * .6), shade = mix(uHorizon, uZenith, .25) * .92;
      c = mix(c, mix(lit, shade, smoothstep(.66, .9, body) * .55), cloud * .82);
      c += uGlow * uDisc * smoothstep(.9994, .9998, dot(d, uSunDir));
      return c;
    }`;
  function skyDome(U) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(600, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: U,
        vertexShader:
          "varying vec3 vDir; void main(){ vDir = (modelMatrix * vec4(position,0.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
        fragmentShader:
          SKY +
          `
        varying vec3 vDir;
        float star(vec2 p){ vec2 c = floor(p), f = fract(p) - .5; float h = fract(sin(dot(c, vec2(127.1,311.7))) * 43758.5453); vec2 o = vec2(fract(h*57.), fract(h*91.)) - .5; return step(.965, h) * smoothstep(.09, .0, length(f - o * .6)) * (.4 + .6 * fract(h * 17.)); }
        void main(){ vec3 d = normalize(vDir); vec3 c = sky(d); if (uStars > 0.) c += uStars * star(d.xz / (d.y + .5) * 60.) * smoothstep(.12, .5, d.y);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`,
      }),
    );
    m.renderOrder = -10;
    m.frustumCulled = false;
    return m;
  }

  // ---------- lake ----------
  // Planar reflection of layer 1 (same idea as three.js' Water example), disturbed by scrolling ripples
  // whose strength fades with distance: far away they would only turn into flicker.
  class Lake {
    constructor(noise, U) {
      this.rt = new THREE.WebGLRenderTarget(1024, 512, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
      });
      this.rt.texture.encoding = THREE.sRGBEncoding;
      this.cam = new THREE.PerspectiveCamera();
      this.cam.layers.set(1);
      this.matrix = new THREE.Matrix4();
      const P = [],
        D = [],
        I = [],
        nx = 140,
        rows = 26;
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= nx; i++) {
          const x = ((i / nx) * 2 - 1) * WORLD,
            z0 = nearShore(x) + 0.7,
            z1 = farShore(x) - 0.7,
            t = j / rows,
            e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t),
            z = lerp(z0, z1, e);
          P.push(x, 0, z);
          D.push(WATER - ground(x, z), Math.min(z0 - z, z - z1));
        }
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i,
            b = a + 1,
            c = a + nx + 1;
          I.push(a, b, c, b, c + 1, c);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("aDepth", new THREE.Float32BufferAttribute(D, 2));
      g.setIndex(I);
      this.uniforms = Object.assign(
        {
          uReflect: { value: this.rt.texture },
          uMatrix: { value: this.matrix },
          uRipple: { value: noise },
          uDeep: { value: new THREE.Color() },
          uShallow: { value: new THREE.Color() },
          uSun: { value: new THREE.Color() },
          uFog: { value: new THREE.Color() },
          uFogDensity: { value: 0 },
          uOpen: { value: new THREE.Vector2(0.2, 0.42) },
        },
        U,
      );
      this.mesh = new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          uniforms: this.uniforms,
          transparent: true,
          extensions: { derivatives: true },
          vertexShader: `attribute vec2 aDepth; uniform mat4 uMatrix; varying vec4 vProj; varying vec3 vWorld; varying vec2 vDepth;
          void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; vDepth = aDepth; vProj = uMatrix * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
          fragmentShader: `uniform sampler2D uReflect, uRipple; uniform vec3 uDeep, uShallow, uSun, uSunDir, uFog; uniform float uTime, uFogDensity; uniform vec2 uOpen;
          varying vec4 vProj; varying vec3 vWorld; varying vec2 vDepth;
          vec2 slope(vec2 p){ return texture2D(uRipple, p).rg * 2. - 1.; }
          void main(){
            vec3 toEye = cameraPosition - vWorld; float dist = length(toEye); vec3 V = toEye / dist; vec2 p = vWorld.xz;
            // wind lanes: calmer and rougher patches drifting across the lake
            float lane = texture2D(uRipple, p * vec2(.006, .011) + uTime * .0016).b;
            float calm = mix(.35, 1.15, smoothstep(.36, .62, lane)) * smoothstep(0., 5., vDepth.y + 1.5);
            vec2 s = slope(p / 19. + vec2(.011, .017) * uTime) * .55 + slope(p.yx / 7.3 - vec2(.021, .013) * uTime) * .5 + slope(p / 2.9 + vec2(-.031, .037) * uTime) * .34;
            float fade = 1. / (1. + dist * .012); vec3 N = normalize(vec3(s.x * .11 * calm * fade * 1.6, 1., s.y * .11 * calm * fade * 1.6));
            float facing = clamp(dot(N, V), 0., 1.), F = .025 + .975 * pow(1. - facing, 5.);
            vec2 uv = vProj.xy / vProj.w + N.xz * vec2(.16, .5);
            vec3 mirror = vec3(0.); float spread = (.004 + .016 * calm) * mix(1., .45, smoothstep(20., 120., dist));
            for (int i = 0; i < 6; i++) { float k = (float(i) - 2.2) / 3.; vec2 q = uv + vec2(N.x * .05 * k, spread * k * (1.4 + abs(s.y))); mirror += texture2D(uReflect, clamp(q, .002, .998)).rgb * (i == 2 ? .26 : i == 1 || i == 3 ? .2 : i == 0 || i == 4 ? .13 : .08); }
            mirror = sRGBToLinear(vec4(mirror, 1.)).rgb;
            float ragged = vDepth.x + (texture2D(uRipple, p * .23).b - .5) * .1 + .018 * sin(uTime * .6 + p.x * .4), deep = max(vDepth.x, 0.), depth = 1. - exp(-deep * 1.5);
            vec3 body = mix(uShallow, uDeep, depth) * (.86 + .28 * lane);
            vec3 H = normalize(V + uSunDir); float spec = pow(max(dot(N, H), 0.), 420.) * 5. + pow(max(dot(N, H), 0.), 60.) * .10;
            // the sun only glitters where the surface mirrors open sky: a forest in the mirror hides it
            spec *= smoothstep(uOpen.x, uOpen.y, dot(mirror, vec3(.3, .6, .1)));
            float f = 1. - exp(-uFogDensity * uFogDensity * dist * dist);
            body = mix(body, uFog, f);
            #ifdef TONE_MAPPING
              body = toneMapping(body); vec3 sun = toneMapping(uSun * spec);
            #else
              vec3 sun = uSun * spec;
            #endif
            vec3 col = mix(body, mirror, clamp(F * 1.35 + .10, 0., 1.)) + sun * (1. - f);
            // the last centimetres turn clear and show the bed, with a faint moving edge
            col += uFog * .16 * smoothstep(.03, .0, abs(ragged - .02));
            gl_FragColor = linearToOutputTexel(vec4(col, 1.)); gl_FragColor.a = smoothstep(.0, .34, ragged) * (.62 + .38 * smoothstep(.1, .9, deep)) ;
          }`,
        }),
      );
      this.mesh.renderOrder = -1;
      this.mesh.position.y = WATER;
      this.mesh.frustumCulled = false;
      this.v = {
        n: new THREE.Vector3(0, 1, 0),
        o: new THREE.Vector3(0, WATER, 0),
        eye: new THREE.Vector3(),
        view: new THREE.Vector3(),
        rot: new THREE.Matrix4(),
        look: new THREE.Vector3(),
        target: new THREE.Vector3(),
        plane: new THREE.Plane(),
        clip: new THREE.Vector4(),
        q: new THREE.Vector4(),
      };
    }
    reflect(R, S, cam) {
      const v = this.v,
        c = this.cam;
      v.eye.setFromMatrixPosition(cam.matrixWorld);
      if (v.eye.y <= WATER + 0.05) return;
      v.view.subVectors(v.o, v.eye).reflect(v.n).negate().add(v.o);
      v.rot.extractRotation(cam.matrixWorld);
      v.look.set(0, 0, -1).applyMatrix4(v.rot).add(v.eye);
      v.target.subVectors(v.o, v.look).reflect(v.n).negate().add(v.o);
      c.position.copy(v.view);
      c.up.set(0, 1, 0).applyMatrix4(v.rot).reflect(v.n);
      c.lookAt(v.target);
      c.updateMatrixWorld();
      c.projectionMatrix.copy(cam.projectionMatrix);
      this.matrix
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(c.projectionMatrix)
        .multiply(c.matrixWorldInverse);
      // Oblique near plane, so nothing below the surface shows in the mirror.
      v.plane.setFromNormalAndCoplanarPoint(v.n, v.o).applyMatrix4(c.matrixWorldInverse);
      v.clip.set(v.plane.normal.x, v.plane.normal.y, v.plane.normal.z, v.plane.constant);
      const e = c.projectionMatrix.elements;
      v.q.set((Math.sign(v.clip.x) + e[8]) / e[0], (Math.sign(v.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      v.clip.multiplyScalar(2 / v.clip.dot(v.q));
      e[2] = v.clip.x;
      e[6] = v.clip.y;
      e[10] = v.clip.z + 1;
      e[14] = v.clip.w;
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      // The mirror camera only sees layer 1: let the main pass draw the shadow map, or the building would cast none.
      const target = R.getRenderTarget(),
        due = R.shadowMap.needsUpdate;
      this.mesh.visible = false;
      R.shadowMap.needsUpdate = false;
      R.setRenderTarget(this.rt);
      R.clear();
      R.render(S, c);
      R.setRenderTarget(target);
      R.shadowMap.needsUpdate = due;
      this.mesh.visible = true;
    }
  }
  function rippleTexture() {
    const s = 256,
      h = K.noise(s, 6, 11, 5),
      lanes = K.noise(s, 4, 91, 3),
      d = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const i = y * s + x,
          dx = h[y * s + ((x + 1) % s)] - h[y * s + ((x + s - 1) % s)],
          dy = h[((y + 1) % s) * s + x] - h[((y + s - 1) % s) * s + x];
        d[i * 4] = K.clamp(128 + dx * 1500, 0, 255);
        d[i * 4 + 1] = K.clamp(128 + dy * 1500, 0, 255);
        d[i * 4 + 2] = K.clamp((lanes[i] - 0.5) * 420 + 128, 0, 255);
        d[i * 4 + 3] = 255;
      }
    const t = new THREE.DataTexture(d, s, s, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }

  // ---------- foliage ----------
  const wind = {
    uWind: { value: 0 },
    uCut: { value: -1e4 },
    uEye: { value: new THREE.Vector3() },
    uFwd: { value: new THREE.Vector3(0, 0, -1) },
  };
  // Leaves sway with the wind, keep the soft normals of the crown they belong to on both faces, let the
  // sun shine through, and dissolve when the tree stands between the camera and the office.
  const DISSOLVE =
    "float keep = smoothstep(uCut - 5., uCut, vAhead); if (keep < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= keep) discard;";
  function foliage(map, o = {}) {
    const m = new THREE.MeshStandardMaterial({
      map,
      vertexColors: true,
      roughness: 0.85,
      side: THREE.DoubleSide,
      alphaTest: 0.5,
      alphaToCoverage: true,
      envMapIntensity: 0.75,
    });
    m.userData.through = { value: o.through === undefined ? 0.9 : o.through };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, wind, { uThrough: m.userData.through, uEdge: { value: o.edge || 0 } });
      s.vertexShader = sway(s.vertexShader, o.sway === undefined ? 1 : o.sway)
        .replace("#include <common>", "#include <common>\nuniform vec3 uEye, uFwd; varying float vAhead;")
        .replace(
          "#include <project_vertex>",
          "#include <project_vertex>\n#ifdef USE_INSTANCING\n vAhead = dot((modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz - uEye, uFwd);\n#else\n vAhead = 1e4;\n#endif",
        );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uCut, uThrough, uEdge; varying float vAhead;")
        .replace(
          "#include <normal_fragment_begin>",
          "float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 geometryNormal = normal;",
        )
        .replace(
          "#include <alphatest_fragment>",
          `{ ${DISSOLVE}
          vec2 tx = vUv * ${map.image.width.toFixed(1)}; float mip = max(0., .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))));
          diffuseColor.a *= 1. + mip * .3;
          // a leaf card seen edge-on is only a smear: let it thin out
          if (uEdge > 0.) { vec3 flatN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); diffuseColor.a *= smoothstep(uEdge * .35, uEdge, abs(dot(flatN, normalize(vViewPosition)))); } diffuseColor.a = (diffuseColor.a - .5) / max(fwidth(diffuseColor.a), .0001) + .5; if (diffuseColor.a < .5) discard; }`,
        )
        .replace(
          "#include <aomap_fragment>",
          `#include <aomap_fragment>
          #if NUM_DIR_LIGHTS > 0
            // Light wraps around a crown made of thin leaves, and leaves scatter it: almost no sheen.
            { vec3 L = directionalLights[0].direction; float against = pow(clamp(dot(normalize(vViewPosition), -L), 0., 1.), 3.), nl = dot(normal, L), back = clamp(-nl, 0., 1.) * .4, soft = clamp((nl + .55) / 1.55, 0., 1.);
              reflectedLight.directDiffuse = reflectedLight.directDiffuse * .62 + directionalLights[0].color * diffuseColor.rgb * (soft * .2 + vec3(.95, 1.05, .42) * (against * .9 + back) * uThrough * .24);
              reflectedLight.directSpecular *= .12; reflectedLight.indirectSpecular *= .25; }
          #endif`,
        );
    };
    return m;
  }
  // Trunk and limbs go away together with the leaves when the tree stands in the way.
  function withdraw(m) {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, wind);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uEye, uFwd; varying float vAhead;")
        .replace(
          "#include <project_vertex>",
          "#include <project_vertex>\n#ifdef USE_INSTANCING\n vAhead = dot((modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz - uEye, uFwd);\n#else\n vAhead = 1e4;\n#endif",
        );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uCut; varying float vAhead;")
        .replace("#include <alphatest_fragment>", `{ ${DISSOLVE} }`);
    };
    return m;
  }
  function sway(src, k) {
    return src.replace("#include <common>", "#include <common>\nuniform float uWind;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        { vec3 o = instanceMatrix[3].xyz; float ph = o.x * .21 + o.z * .17, h = max(0., position.y), g = .6 + .4 * sin(uWind * .31 + ph * .4);
          transformed.xz += (vec2(.7, .4) * sin(uWind * .9 + ph) + vec2(.3, -.5) * sin(uWind * 1.37 + ph * 1.7)) * h * h * .0011 * g * ${k.toFixed(2)};
          transformed += vec3(sin(uWind * 2.1 + position.x * 2.3 + ph), sin(uWind * 2.6 + position.z * 2.1 + ph) * .6, cos(uWind * 1.9 + position.y * 2.7 + ph)) * .028 * g * ${k.toFixed(2)}; }
      #endif`,
    );
  }
  function foliageShadow(map, k = 1) {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, wind);
      s.vertexShader = sway(s.vertexShader, k);
    };
    return m;
  }

  function leaf(g, x, y, l, w, a, fill, colour) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(w, -l * 0.25, w * 0.75, -l * 0.8, 0, -l);
    g.bezierCurveTo(-w * 0.75, -l * 0.8, -w, -l * 0.25, 0, 0);
    g.fillStyle = fill;
    g.fill();
    if (colour) {
      g.strokeStyle = "rgba(255,255,220,.16)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -l * 0.9);
      g.stroke();
    }
    g.restore();
  }
  const spray = (seed, base, count, len, wid, tones) =>
    K.cutout(256, base, (g, s, colour) => {
      const r = rng(seed);
      for (let i = 0; i < count; i++) {
        const a = r() * Math.PI * 2,
          d = Math.pow(r(), 0.62) * s * 0.4,
          x = s / 2 + Math.cos(a) * d,
          y = s / 2 + Math.sin(a) * d,
          t = tones[(r() * tones.length) | 0];
        leaf(g, x, y, len * (0.7 + r() * 0.6), wid * (0.7 + r() * 0.6), r() * Math.PI * 2, t, colour);
      }
    });
  // Several small clusters with sky between them. A full disc of leaves would read as a flat pad from afar.
  const clusters = (seed, base, tones) =>
    K.cutout(256, base, (g, s, colour) => {
      const r = rng(seed);
      for (let c = 0; c < 15; c++) {
        const a = c * 2.4 + r(),
          d = Math.sqrt(c / 15) * s * 0.36,
          cx = s / 2 + Math.cos(a) * d,
          cy = s / 2 + Math.sin(a) * d,
          rad = s * (0.07 + r() * 0.07),
          shade = 0.78 + r() * 0.4;
        for (let i = 0; i < 64; i++) {
          const b = r() * 6.28,
            q = Math.sqrt(r()) * rad,
            y = cy + Math.sin(b) * q * 0.75,
            col = tones[(r() * tones.length) | 0],
            k = shade * (1.12 - 0.35 * ((y - cy) / rad));
          leaf(
            g,
            cx + Math.cos(b) * q,
            y,
            8.5 + r() * 6,
            3.6 + r() * 2.2,
            r() * 6.28,
            colour ? `rgb(${col.map((v) => Math.min(255, v * k) | 0)})` : "#fff",
            false,
          );
        }
      }
    });
  // Two whole spruces side by side on one card, for the far shore: single boughs that rise near the top, droop
  // near the ground and never line up, so that the outline is a ragged cone and not a stack of discs.
  const spruceCard = () =>
    K.cutout(512, "#2f4735", (g, s, colour) => {
      const ink = (v) => (colour ? `rgb(${60 * v},${92 * v},${66 * v})` : "#fff");
      g.lineCap = "round";
      for (const n of [0, 1]) {
        const r = rng(61 + n * 7),
          cx = s * (0.25 + 0.5 * n),
          high = (t) => s * (0.03 + 0.86 * t),
          reach = (t, sd) =>
            s *
            0.185 *
            Math.pow(t, 0.8) *
            (1 + 0.15 * Math.sin(t * 21 + sd * 2 + n * 3) + 0.1 * Math.sin(t * 47 + sd * 5));
        g.fillStyle = colour ? "#4b3f2c" : "#fff";
        g.fillRect(cx - 5, s * 0.8, 10, s * 0.2);
        // the dark heart of the tree, where no sky shows
        g.fillStyle = ink(0.5);
        g.beginPath();
        g.moveTo(cx, high(0.05));
        for (let t = 0.1; t <= 1; t += 0.05) g.lineTo(cx + reach(t, 1) * 0.5, high(t) + 6);
        for (let t = 1; t >= 0.1; t -= 0.05) g.lineTo(cx - reach(t, -1) * 0.5, high(t) + 6);
        g.fill();
        const N = 270;
        for (let i = 0; i < N; i++) {
          // from the ground up, so every bough hangs over the ones below
          const t = Math.max(0.03, Math.pow(1 - i / N, 0.72)),
            sd = r() < 0.5 ? -1 : 1,
            out = r() < 0.62 ? 0.8 + 0.24 * r() : r() * 0.8,
            w = reach(t, sd) * out * (0.8 + 0.34 * r()),
            y0 = high(t) + (r() - 0.5) * 6,
            slope = lerp(-0.75, 0.4, Math.min(1, t * 1.7)) + (r() - 0.5) * 0.16,
            shade = (0.6 + 0.4 * r()) * lerp(1.1, 0.88, out);
          for (let m = 1; m <= 13; m++) {
            const q = m / 13,
              x = cx + sd * w * q,
              y = y0 + w * (slope * q + 0.12 * Math.sin(q * 3.1) - 0.13 * q * q * q),
              hang = (2.2 + 14 * t) * (1 - 0.5 * q) * (0.5 + 0.9 * r());
            g.strokeStyle = ink(shade * (0.72 + 0.52 * q));
            g.lineWidth = 1.3 + 1.6 * t;
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x + sd * hang * (0.3 + 0.35 * r()), y + hang);
            g.stroke();
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x + sd * (2 + 5 * t), y - 1 - r() * 3 * t);
            g.stroke();
          }
        }
        // the leader: one shoot above the last boughs
        g.strokeStyle = ink(0.9);
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(cx, s * 0.018);
        g.lineTo(cx, s * 0.1);
        g.stroke();
      }
    });
  const needles = () =>
    K.cutout(256, "#4c6a48", (g, s, colour) => {
      const r = rng(8);
      g.lineCap = "round";
      g.strokeStyle = "#4b3f2c";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(s / 2, s);
      g.lineTo(s / 2, s * 0.08);
      g.stroke();
      for (let i = 0; i < 16; i++)
        for (const sd of [-1, 1]) {
          const y = s * (0.97 - i * 0.056),
            l = s * 0.46 * Math.min(1, 0.55 + i / 5) * Math.pow(1 - i / 16.5, 0.75),
            ex = s / 2 + sd * l,
            ey = y - l * 0.62;
          for (let k = 0; k < 15; k++) {
            const t = k / 14,
              x = lerp(s / 2, ex, t),
              yy = lerp(y, ey, t);
            for (const q of [-1, 1]) {
              const v = 0.75 + r() * 0.5;
              g.strokeStyle = colour ? `rgb(${66 * v},${98 * v},${66 * v})` : "#fff";
              g.lineWidth = 2.6;
              g.beginPath();
              g.moveTo(x, yy);
              g.lineTo(x + sd * 6 + (r() - 0.5) * 4, yy - 9 * q - 4);
              g.stroke();
            }
          }
        }
    });
  // Hanging twigs that start and stop at different heights, so a curtain of them never shows a straight edge.
  const strands = () =>
    K.cutout(512, "#7f9350", (g, s, colour) => {
      const r = rng(21);
      g.lineCap = "round";
      for (let i = 0; i < 15; i++) {
        let x = s * (0.05 + 0.064 * i) + r() * 14;
        const y0 = s * (0.01 + 0.2 * r() * r()),
          end = s * (0.62 + r() * 0.36),
          dr = (r() - 0.5) * 0.1,
          curl = r() * 6;
        g.strokeStyle = colour ? "#8a8a4c" : "#fff";
        g.lineWidth = 2;
        for (let y = y0; y < end; y += 9) {
          const nx = x + dr * 9 + Math.sin(y * 0.02 + curl) * 0.5,
            thin = 1 - 0.45 * ((y - y0) / (end - y0));
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(nx, y + 9);
          g.stroke();
          x = nx;
          for (const sd of [-1, 1])
            if (r() < 0.86)
              leaf(
                g,
                x,
                y,
                (24 + r() * 12) * thin,
                4.4,
                Math.PI + sd * (0.3 + r() * 0.4),
                ["#78904a", "#8fa35a", "#69803f", "#84994f"][(r() * 4) | 0],
                colour,
              );
        }
      }
    });

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // One tree: a branching wood mesh plus leaf cards grouped in rounded clumps. Each card is shaded with
  // the normal of its clump and crown, and darkened towards the inside, which is what makes a crown read as volume.
  function tree(kind, seed, lod) {
    const r = rng(seed),
      wood = new K.Bag(),
      leaves = new K.Bag(),
      card = new THREE.PlaneGeometry(1, 1),
      clumps = [];
    let H, bark, crown, R, size, per, tint;
    const curve = (a, b, bend, n = 4) => {
      const out = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          p = a.clone().lerp(b, t);
        p.y += Math.sin(t * Math.PI) * bend;
        p.x += (r() - 0.5) * 0.12 * (i && i < n ? 1 : 0);
        out.push(p);
      }
      return out;
    };
    const taper = (a, b, n = 4) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
    if (kind === "linden" || kind === "maple") {
      H = kind === "linden" ? 9.6 : 8;
      bark = 0x5d4f3f;
      R = H * 0.36;
      crown = V(0, H * 0.62, 0);
      size = 1.35;
      per = lod ? 9 : 16;
      tint = kind === "linden" ? 0xe2e8dc : 0xd6d3a4;
      const top = V((r() - 0.5) * 0.5, H * 0.62, (r() - 0.5) * 0.5);
      const stem = curve(V(0, -0.4, 0), top, 0),
        wide = taper(H * 0.032, H * 0.012);
      if (lod) wood.add(K.tube(stem, wide, 4), bark);
      else {
        // roots spread where the trunk meets the grass
        const foot = [0.2, 0.27, 0.36, 0.5].map((t) => stem[0].clone().lerp(stem[1], t));
        wood.add(
          K.tube(
            [stem[0], ...foot, ...stem.slice(1)],
            [2.3, 1.6, 1.26, 1.08, 1].map((k) => k * wide[0]).concat(wide.slice(1)),
            10,
          ),
          bark,
        );
      }
      const limbs = lod ? 7 : 9;
      for (let i = 0; i < limbs; i++) {
        const a = (i / limbs) * Math.PI * 2 + r() * 0.6,
          h0 = H * lerp(0.2, 0.48, r()),
          l = R * (0.72 + r() * 0.3),
          up = lerp(0.35, 1.1, r()),
          b0 = V(top.x * (h0 / (H * 0.62)), h0, top.z * (h0 / (H * 0.62))),
          b1 = V(Math.cos(a) * l, h0 + l * up, Math.sin(a) * l);
        wood.add(K.tube(curve(b0, b1, 0.25), taper(H * 0.013, 0.03), lod ? 3 : 5), bark);
        clumps.push([b1, R * (0.36 + r() * 0.12)]);
        if (!lod)
          for (let k = 0; k < 2; k++) {
            const t = 0.55 + r() * 0.3,
              q = b0.clone().lerp(b1, t),
              e = q.clone().add(V((r() - 0.5) * 1.8, 0.7 + r() * 0.9, (r() - 0.5) * 1.8));
            wood.add(K.tube([q, e], [0.045, 0.018], 4), bark);
            clumps.push([e, R * (0.3 + r() * 0.1)]);
          }
      }
      for (let i = 0; i < (lod ? 4 : 8); i++) {
        const a = r() * 6.28,
          d = R * Math.sqrt(r()) * 0.6;
        clumps.push([V(Math.cos(a) * d, H * (0.7 + r() * 0.17), Math.sin(a) * d), R * (0.36 + r() * 0.12)]);
      }
    } else if (kind === "shrub") {
      H = 1.7;
      bark = 0x5d4f3f;
      R = 1.35;
      crown = V(0, 0.55, 0);
      size = 0.8;
      per = lod ? 7 : 13;
      tint = 0xc6d1ae;
      const n = lod ? 7 : 12;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + r(),
          d = R * Math.sqrt(i / n) * 0.8,
          c = V(Math.cos(a) * d, (0.35 + r() * 0.55) * (1.3 - d / R), Math.sin(a) * d);
        wood.add(K.tube([V(0, -0.2, 0), c], [0.03, 0.01], 3), bark);
        clumps.push([c, 0.42 + r() * 0.16]);
      }
    } else if (kind === "birch") {
      H = 8.8;
      bark = 0xe9e4d8;
      R = 1.9;
      crown = V(0, H * 0.64, 0);
      size = 0.95;
      per = lod ? 9 : 12;
      tint = 0xe2e2b8;
      const top = V((r() - 0.5) * 0.9, H * 0.97, (r() - 0.5) * 0.9),
        trunk = curve(V(0, -0.4, 0), top, 0, 9),
        rad = taper(0.125, 0.02, 9);
      if (lod) wood.add(K.tube(trunk.slice(0, 7), rad.slice(0, 7), 4), 0x8d897d);
      else {
        // The foot flares, and the white bark gives way to dark, cracked bark near the ground.
        const foot = [0.36, 0.5, 0.62, 0.76, 0.9].map((t) => trunk[0].clone().lerp(trunk[1], t)),
          stem = K.tube(
            [trunk[0], ...foot, ...trunk.slice(1)],
            [0.27, 0.22, 0.17, 0.148, 0.134, 0.126, ...rad.slice(1)],
            10,
          ),
          at0 = stem.attributes.position,
          tones = [];
        for (let i = 0; i < at0.count; i++) {
          const h = at0.getY(i),
            t = smooth(0.05, 0.75, h + 0.3 * Math.sin(i * 2.7)) * 0.86 + 0.14;
          tones.push(t, t * (0.96 + 0.04 * t), t * (0.9 + 0.1 * t));
        }
        stem.setAttribute("color", new THREE.Float32BufferAttribute(tones, 3));
        wood.add(stem, bark);
      }
      if (!lod)
        for (let i = 0; i < 80; i++) {
          const t = r() * 0.8,
            k = Math.min(8, (t * 9) | 0),
            p = trunk[k].clone().lerp(trunk[k + 1], t * 9 - k),
            rr = lerp(rad[k], rad[k + 1], t * 9 - k);
          {
            const a0 = r() * 6.28,
              w0 = i % 4 ? 0.5 + r() * 1.1 : 0.3 + r() * 0.5,
              hh = i % 4 ? 0.008 + r() * 0.022 : 0.05 + r() * 0.08,
              band = new THREE.CylinderGeometry(rr + 0.003, rr + 0.004, hh, 6, 1, true, a0, w0);
            wood.add(band, 0x2d2a26, at(p.x, p.y, p.z));
          }
        }
      for (let i = 0; i < (lod ? 13 : 19); i++) {
        const t = lerp(lod ? 0.26 : 0.32, 0.98, i / (lod ? 13 : 19)),
          k = Math.min(8, (t * 9) | 0),
          b0 = trunk[k].clone().lerp(trunk[k + 1], t * 9 - k),
          a = i * 2.4 + r(),
          l = R * Math.sin(Math.PI * Math.pow(1 - (t - 0.28) / 0.76, 0.75)) * (0.7 + r() * 0.3),
          b1 = b0.clone().add(V(Math.cos(a) * l, l * 0.45, Math.sin(a) * l));
        if (!lod)
          wood.add(
            K.tube(
              [
                b0,
                b0
                  .clone()
                  .lerp(b1, 0.5)
                  .add(V(0, 0.16, 0)),
                b1.clone().add(V(0, -0.1, 0)),
                b1
                  .clone()
                  .lerp(b0, -0.25)
                  .add(V(0, -0.5, 0)),
              ],
              [0.024, 0.015, 0.009, 0.004],
              5,
            ),
            0x6d6257,
          );
        clumps.push([b1.clone().lerp(b0, lod ? 0.35 : 0.15), (lod ? 0.85 : 0.62) + r() * 0.25]);
        if (!lod) clumps.push([b1.clone().lerp(b0, 0.6), 0.5]);
        if (!lod) clumps.push([b1.clone().add(V(0, -0.55, 0)), 0.45]);
      }
    } else if (kind === "poplar") {
      H = 14;
      bark = 0x6a5d4c;
      R = 1.7;
      crown = V(0, H * 0.5, 0);
      size = 1.15;
      per = lod ? 8 : 10;
      tint = 0xd0d9b0;
      wood.add(K.tube([V(0, -0.4, 0), V(0.1, H * 0.95, 0)], [0.24, 0.03], 6), bark);
      const n = lod ? 13 : 34;
      for (let i = 0; i < n; i++) {
        const t = (i + r() * 0.7) / n,
          a = i * 2.4,
          w = R * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.86)), 0.7) * 0.62;
        clumps.push([V(Math.cos(a) * w, H * (0.1 + t * 0.88), Math.sin(a) * w), 0.95 * (1 - t * 0.45)]);
      }
    } else if (kind === "willow") {
      // A trunk that forks low, limbs that climb and arch, and from the end of each limb a fountain of hanging
      // twigs. The fountains keep apart from each other: the dark gaps between them give the crown its depth.
      H = 9;
      bark = 0x8b7a64;
      R = 4.4;
      crown = V(0.2, H * 0.5, 0);
      per = 0;
      tint = 0xffffff;
      const fork = V(0.25, 1.75, 0.05),
        heads = [
          [0.3, 8.1, 0.2, 1.5, 4.4],
          [-1.5, 7.5, 0.7, 1.35, 4.6],
          [1.7, 7.3, -0.6, 1.4, 4.7],
        ];
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + 0.35 + r() * 0.35;
        heads.push([Math.cos(a) * 2.55, 6.2 + r() * 0.8, Math.sin(a) * 2.45, 1.3 + r() * 0.25, 4.6 + r() * 0.6]);
      }
      for (let i = 0; i < 9; i++) {
        const a = i * 0.698 + r() * 0.3,
          d = 3.35 + r() * 0.6;
        heads.push([Math.cos(a) * d, 4.55 + r() * 0.95, Math.sin(a) * d, 1.05 + r() * 0.3, 3.6 + r() * 0.9]);
      }
      // root flare, bole, three leaders
      wood.add(
        K.tube(
          [V(0, -0.4, 0), V(0.01, 0.05, 0), V(0.05, 0.35, 0.01), V(0.13, 0.95, 0.03), fork],
          [0.72, 0.52, 0.41, 0.36, 0.37],
          12,
        ),
        bark,
      );
      const leaders = [V(-0.75, 3.5, 0.75), V(1.05, 3.6, 0.35), V(0.05, 3.7, -0.95)];
      leaders.forEach((q) =>
        wood.add(
          K.tube(
            [
              V(0.22, 1.5, 0.04),
              fork
                .clone()
                .lerp(q, 0.45)
                .add(V(0, -0.12, 0)),
              q,
            ],
            [0.3, 0.23, 0.18],
            9,
          ),
          bark,
        ),
      );
      heads.forEach(([x, y, z, rad, fall], n) => {
        const hub = V(x, y, z),
          from = leaders.reduce((m, q) => (q.distanceTo(hub) < m.distanceTo(hub) ? q : m)),
          bent = from
            .clone()
            .lerp(hub, 0.55)
            .add(V((r() - 0.5) * 0.3, 0.55, (r() - 0.5) * 0.3));
        wood.add(K.tube([from, bent, hub], [0.13, 0.08, 0.03], 6), bark);
        const away = Math.atan2(z, x),
          tone = 0.8 + r() * 0.3,
          top = n < 3,
          count = top ? 64 : 52;
        for (let k = 0; k < count; k++) {
          // twigs spray in every direction at the top of the tree, mostly outwards lower down
          const th = top ? (k / count) * 6.28 * 5 + r() * 0.4 : away + (r() + r() - 1) * 2.1,
            inward = Math.cos(th - away) < -0.15 && !top,
            reachOut = rad * (0.35 + 0.65 * Math.sqrt(r())),
            // twigs also start further back along the limb, so a cascade is a ridge and not an umbrella
            c = top ? hub : hub.clone().lerp(bent, r() * r() * 0.9),
            rise = 0.12 + r() * 0.42,
            out = V(Math.cos(th), 0, Math.sin(th)),
            tip = c
              .clone()
              .addScaledVector(out, reachOut)
              .add(V(0, -0.35 * reachOut, 0)),
            len = Math.min(tip.y - 0.3 - r() * 1.1, fall * (0.62 + r() * 0.5)),
            wave = r() * 6.28,
            pts = [
              c.clone().addScaledVector(out, 0.08),
              c
                .clone()
                .addScaledVector(out, reachOut * 0.42)
                .add(V(0, rise, 0)),
              c
                .clone()
                .addScaledVector(out, reachOut * 0.82)
                .add(V(0, rise * 0.55, 0)),
              tip,
            ];
          for (let j = 1; j <= 5; j++) {
            const q = j / 5;
            pts.push(
              tip
                .clone()
                .addScaledVector(out, 0.16 * Math.sin(q * 1.4) + 0.05 * Math.sin(wave + q * 4))
                .add(V(0, -len * q, 0)),
            );
          }
          const yaw = th + Math.PI / 2 + (r() - 0.5) * 1.5,
            wide = 0.2 + r() * 0.13,
            u0 = r() * 0.7,
            P = [],
            N = [],
            U = [],
            I = [],
            run = [0];
          for (let j = 1; j < pts.length; j++) run.push(run[j - 1] + pts[j].distanceTo(pts[j - 1]));
          pts.forEach((q, j) => {
            const w = wide * (0.45 + 0.55 * Math.min(1, j / 3)),
              // light falls on each fountain as on a small dome of its own
              nv = V((q.x - c.x) / rad, j < 3 ? 1.1 : 0.55 - 0.09 * j, (q.z - c.z) / rad).add(
                V((q.x - crown.x) / R, 0, (q.z - crown.z) / R).multiplyScalar(0.7),
              );
            nv.normalize();
            for (const sd of [-1, 1]) {
              P.push(q.x + Math.cos(yaw) * w * sd, q.y, q.z + Math.sin(yaw) * w * sd);
              N.push(nv.x, nv.y, nv.z);
              U.push(u0 + (sd + 1) * 0.14, 1 - run[j] / run[run.length - 1]);
            }
            if (j) {
              const q0 = j * 2;
              I.push(q0 - 2, q0, q0 - 1, q0 - 1, q0, q0 + 1);
            }
          });
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
          g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
          g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
          g.setIndex(I);
          const v = tone * (inward ? 0.42 : lerp(0.6, 1, reachOut / rad) * (0.86 + r() * 0.24));
          leaves.add(g, new THREE.Color(v * (0.8 + r() * 0.16), v * 0.94, v * 0.88));
        }
      });
    } else {
      // spruce: overlapping whorls. A bough is a flat spray plus a curtain hanging under it, so it has
      // body from the side as well as from above.
      H = 12;
      bark = 0x3f3529;
      R = 2.35;
      crown = V(0, H * 0.4, 0);
      per = 0;
      tint = 0xffffff;
      wood.add(
        K.tube([V(0, -0.4, 0), V(0, lod ? H * 0.12 : H * 0.96, 0)], lod ? [0.17, 0.15] : [0.17, 0.008], 6),
        bark,
      );
      const tiers = lod ? 0 : 34;
      if (lod)
        for (let k = 0; k < 4; k++) {
          leaves.add(
            card,
            new THREE.Color(0.5, 0.56, 0.52),
            at(0, H * 0.5, 0, 0, (k * Math.PI) / 4 + 0.2, 0, H * 0.52, H * 1.04, 1),
          );
          for (let c = 0; c < 4; c++)
            leaves.u[leaves.u.length - 8 + c * 2] = 0.5 * (leaves.u[leaves.u.length - 8 + c * 2] + (k % 2));
          const nn = leaves.n,
            pp = leaves.p,
            q = nn.length - 12;
          for (let c = 0; c < 4; c++) {
            const nv = V(pp[q + c * 3], 1.6, pp[q + c * 3 + 2]).normalize();
            nn[q + c * 3] = nv.x;
            nn[q + c * 3 + 1] = nv.y;
            nn[q + c * 3 + 2] = nv.z;
          }
        }
      const push = (v, m, nv) => {
        leaves.add(card, new THREE.Color(v * 0.97, v, v * 0.98), m);
        const nn = leaves.n,
          q = nn.length - 12;
        for (let c = 0; c < 4; c++) {
          nn[q + c * 3] = nv.x;
          nn[q + c * 3 + 1] = nv.y;
          nn[q + c * 3 + 2] = nv.z;
        }
      };
      for (let i = 0; i < tiers; i++) {
        const t = i / (tiers - 1),
          y = H * lerp(0.07, 0.965, Math.pow(t, 0.92)),
          l = (R * Math.pow(1 - t, 0.9) + 0.2) * (0.9 + 0.2 * r()),
          n = Math.round(lerp(9, 5, t));
        for (let k = 0; k < n; k++) {
          const a = (k / n) * 6.28 + i * 2.1 + r() * 0.5,
            tilt = lerp(0.42, -0.5, t) + (r() - 0.5) * 0.16,
            ll = l * (0.8 + r() * 0.35),
            v = lerp(0.5, 0.95, t * 0.6 + r() * 0.4),
            side = V(Math.sin(a), 0.55, Math.cos(a)).normalize(),
            frame = at(0, y, 0, 0, a, 0).multiply(at(0, 0, 0, Math.PI / 2 + tilt, 0, 0));
          push(v, frame.clone().multiply(at(0, ll / 2, 0, 0, 0, (r() - 0.5) * 0.1, ll * 0.9, ll, 1)), side);
          if (t < 0.93)
            push(
              v * 0.72,
              frame.clone().multiply(at(0, ll * 0.55, ll * 0.14, 0, Math.PI / 2, 0, ll * 0.62, ll * 0.95, 1)),
              V(side.x, 0.1, side.z).normalize(),
            );
        }
      }
      if (!lod) for (let k = 0; k < 3; k++) push(0.95, at(0, H * 0.985, 0, 0, k * 1.05, 0, 0.55, 1.1, 1), V(0, 1, 0));
    }
    clumps.forEach(([c, rad]) => {
      const hue = (r() - 0.5) * 0.12;
      for (let i = 0; i < per; i++) {
        const u = r() * 2 - 1,
          a = r() * 6.28,
          q = Math.sqrt(1 - u * u),
          d = V(Math.cos(a) * q, u, Math.sin(a) * q),
          p = c.clone().addScaledVector(d, rad * (0.5 + 0.45 * r()));
        const outer = K.clamp(p.distanceTo(crown) / (R * 1.05), 0, 1),
          v = lerp(0.42, 1.08, K.clamp(0.22 + 0.45 * outer * outer + 0.3 * (d.y * 0.5 + 0.5) + 0.12 * r(), 0, 1)),
          sz = size * (0.8 + r() * 0.5) * (lod ? 1.5 : 1);
        leaves.add(
          card,
          C(tint)
            .clone()
            .multiply(new THREE.Color(v * (1 + hue), v, v * (1 - Math.abs(hue)))),
          at(
            p.x,
            p.y,
            p.z,
            -Math.asin(d.y) * 0.8 + (r() - 0.5) * 0.9,
            Math.atan2(d.x, d.z) + (r() - 0.5) * 0.9,
            r() * 6.28,
            sz,
          ),
        );
        const nn = leaves.n,
          pp = leaves.p,
          s = nn.length - 12;
        for (let k = 0; k < 4; k++) {
          const w = V(pp[s + k * 3], pp[s + k * 3 + 1], pp[s + k * 3 + 2]),
            nv = w
              .clone()
              .sub(crown)
              .divideScalar(R)
              .multiplyScalar(0.85)
              .add(w.sub(c).divideScalar(rad).multiplyScalar(0.5))
              .add(V(0, 0.22, 0))
              .normalize();
          nn[s + k * 3] = nv.x;
          nn[s + k * 3 + 1] = nv.y;
          nn[s + k * 3 + 2] = nv.z;
        }
      }
    });
    return { wood: wood.geometry(), leaves: leaves.geometry(), H, R };
  }
  function reedGeometry() {
    const b = new K.Bag(),
      r = rng(12);
    for (let i = 0; i < 24; i++) {
      const a = r() * 6.28,
        d = r() * 0.34,
        stem = i % 8 === 0,
        h = (stem ? 1.35 : 0.75) + r() * 0.75,
        lean = stem ? 0.05 + r() * 0.08 : 0.12 + r() * 0.34,
        w = stem ? 0.008 : 0.0155,
        g = new THREE.BufferGeometry(),
        P = [],
        N = [],
        I = [],
        x = Math.cos(a) * d,
        z = Math.sin(a) * d,
        n = 5,
        spine = (t) => V(x + Math.cos(a) * lean * t * t * h, t * h, z + Math.sin(a) * lean * t * t * h);
      for (let k = 0; k <= n; k++) {
        const t = k / n,
          q = spine(t),
          ww = w * (stem ? 1 : Math.sin(Math.PI * (0.22 + 0.76 * t)) + 0.05);
        P.push(
          q.x - Math.sin(a) * ww,
          q.y,
          q.z + Math.cos(a) * ww,
          q.x + Math.sin(a) * ww,
          q.y,
          q.z - Math.cos(a) * ww,
        );
        for (let m = 0; m < 2; m++) N.push(Math.cos(a) * 0.45, 0.8, Math.sin(a) * 0.45);
        if (k) {
          const o = k * 2;
          I.push(o - 2, o - 1, o, o - 1, o + 1, o);
        }
      }
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2));
      g.setIndex(I);
      b.add(g, [0x6f8246, 0x81904f, 0x5d7540, 0x98985a][i % 4]);
      if (stem) b.add(K.tube([spine(0.86), spine(0.93), spine(1.02)], [0.011, 0.02, 0.004], 5), 0x8a6c4c);
    }
    return b.geometry();
  }
  // Boulders and stones along the water: a few smooth, slightly squashed shapes.
  function stone(seed) {
    const g = new THREE.SphereGeometry(1, 30, 20),
      p = g.attributes.position,
      r = rng(seed),
      k = [r() * 6, r() * 6, r() * 6];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        w =
          1 +
          0.13 * Math.sin(x * 2.3 + k[0]) +
          0.11 * Math.sin(y * 2.9 + z * 1.7 + k[1]) +
          0.08 * Math.sin(z * 4.1 + k[2]);
      p.setXYZ(i, x * w, y * w * 0.62, z * w * 0.85);
    }
    g.computeVertexNormals();
    // the first and last columns meet along a seam: give them the same normal
    const n = g.attributes.normal;
    for (let j = 0; j <= 20; j++) {
      const a = j * 31,
        b = a + 30,
        v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
      n.setXYZ(a, v.x, v.y, v.z);
      n.setXYZ(b, v.x, v.y, v.z);
    }
    return g;
  }

  // ---------- assembly ----------
  K.Landscape = class {
    constructor(scene) {
      this.scene = scene;
      this.group = new THREE.Group();
      scene.add(this.group);
      const noise = rippleTexture();
      this.sky = {
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uGlow: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uDisc: { value: 0 },
        uCloud: { value: 1 },
        uTime: { value: 0 },
        uStars: { value: 0 },
        uNoise: {
          value: K.texture(
            K.canvas(256, 256, (g) => {
              const n = K.noise(256, 5, 3, 6),
                im = g.createImageData(256, 256);
              n.forEach((v, i) => {
                const q = K.clamp((v - 0.5) * 420 + 128, 0, 255);
                im.data.set([q, q, q, 255], i * 4);
              });
              g.putImageData(im, 0, 0);
            }),
            { srgb: false, repeat: true },
          ),
        },
      };
      this.dome = skyDome(this.sky);
      this.group.add(this.dome);
      this.land = terrain(grassTexture());
      this.group.add(this.land);
      this.lake = new Lake(noise, { uTime: this.sky.uTime, uSunDir: this.sky.uSunDir });
      this.group.add(this.lake.mesh);
      const broad = spray(3, "#5f7d3a", 120, 40, 11, ["#5d7c38", "#6d8c42", "#7c9a4c", "#52702f", "#86a453"]),
        small = spray(9, "#7f9a4a", 130, 26, 8, ["#7f9b49", "#94ad5a", "#6d8a3e", "#a3b867"]),
        far = clusters(17, "#64813d", [
          [93, 124, 56],
          [109, 140, 66],
          [124, 154, 76],
          [82, 112, 47],
        ]),
        whole = spruceCard(),
        pine = needles(),
        hang = strands();
      this.leafMaterials = [];
      const mat = (map, o) => {
        const m = foliage(map, o);
        this.leafMaterials.push(m);
        return m;
      };
      const bark = (this.bark = withdraw(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))),
        M = {
          linden: mat(broad, { edge: 0.42 }),
          maple: mat(broad, { edge: 0.42 }),
          birch: mat(small, { through: 0.9, edge: 0.4 }),
          shrub: mat(small, { through: 0.6, sway: 0.4, edge: 0.4 }),
          poplar: mat(small, { edge: 0.4 }),
          spruce: mat(pine, { through: 0.35, sway: 0.5 }),
          willow: mat(hang, { through: 1.1, sway: 1.4 }),
          far: mat(far, { through: 0.45, sway: 0.6, edge: 0.5 }),
          firs: mat(whole, { through: 0, sway: 0.25, edge: 0.34 }),
        };
      const D = {
        linden: foliageShadow(broad),
        birch: foliageShadow(small),
        spruce: foliageShadow(pine, 0.5),
        willow: foliageShadow(hang, 1.4),
      };
      D.maple = D.linden;
      D.poplar = D.shrub = D.birch;
      this.kinds = {};
      this.planted = [];
      this.growth = [];
      const plan = [
          ["linden", 101, 40],
          ["linden", 207, 40],
          ["maple", 303, 40],
          ["birch", 404, 40],
          ["birch", 411, 40],
          ["spruce", 505, 30],
          ["willow", 606, 6],
          ["shrub", 811, 60],
        ],
        distant = {
          linden: [102, M.far],
          maple: [302, M.far],
          poplar: [702, M.far],
          birch: [402, M.far],
          shrub: [802, M.far],
          spruce: [502, M.firs],
        };
      // Near trees (lod 0) are replanted when the room changes size. Far ones (lod 1) never move: they are
      // gathered by region, so whatever lies behind the camera is not drawn at all.
      const instances = (t, leaf, max, near) => {
        const wood = new THREE.InstancedMesh(t.wood, bark, max),
          leaves = new THREE.InstancedMesh(t.leaves, leaf, max);
        [wood, leaves].forEach((m) => {
          m.count = 0;
          m.frustumCulled = false;
          m.castShadow = m.receiveShadow = near;
          this.group.add(m);
        });
        return { wood, leaves };
      };
      plan.forEach(([kind, seed, max]) => {
        const t = tree(kind, seed, 0),
          k = Object.assign(instances(t, M[kind], max, true), { max, n: 0 });
        k.leaves.customDepthMaterial = D[kind];
        (this.kinds[kind] = this.kinds[kind] || []).push(k);
      });
      this.regions = {};
      this.farBank();
      this.regions = Object.values(this.regions).map((g) => {
        const box = new THREE.Box3(),
          parts = [];
        Object.entries(g).forEach(([kind, list]) => {
          const [seed, leaf] = distant[kind],
            t = (distant[kind].tree = distant[kind].tree || tree(kind, seed, 1)),
            k = instances(t, leaf, list.length, false);
          list.forEach((m, i) => {
            k.wood.setMatrixAt(i, m);
            k.leaves.setMatrixAt(i, m);
            box.expandByPoint(new THREE.Vector3().setFromMatrixPosition(m));
          });
          k.wood.count = k.leaves.count = list.length;
          parts.push(k.wood, k.leaves);
        });
        const ball = box.getBoundingSphere(new THREE.Sphere());
        ball.radius += 16;
        return { ball, parts };
      });
      const reed = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
      reed.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, wind);
        s.vertexShader = sway(s.vertexShader, 2.4)
          .replace("#include <common>", "#include <common>\nvarying float vUp;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvUp = position.y;");
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying float vUp;")
          .replace(
            "#include <map_fragment>",
            "diffuseColor.rgb *= mix(vec3(.3, .32, .26), vec3(1.), smoothstep(-.05, .95, vUp));",
          )
          .replace(
            "#include <normal_fragment_begin>",
            "float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 geometryNormal = normal;",
          );
      };
      this.reeds = new THREE.InstancedMesh(reedGeometry(), reed, 900);
      this.reeds.frustumCulled = false;
      this.reeds.receiveShadow = true;
      this.group.add(this.reeds);
      this.leafMaterials.push(reed);
      const rock = new THREE.MeshStandardMaterial({ roughness: 0.9 }),
        q = rng(53);
      // speckled stone, dark and glossy where the lake wets it
      rock.onBeforeCompile = (s) => {
        s.uniforms.uNoise = this.sky.uNoise;
        s.vertexShader = s.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
          .replace(
            "#include <project_vertex>",
            "#include <project_vertex>\nvAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;",
          );
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vAt; uniform sampler2D uNoise; float wet;")
          .replace(
            "#include <map_fragment>",
            `float speck = texture2D(uNoise, vAt.xz * 1.9 + vAt.y * .7).r * .6 + texture2D(uNoise, vAt.zy * 5.3 + vAt.x).r * .4;
            wet = smoothstep(.13, .05, vAt.y - (${WATER.toFixed(2)}) + (speck - .5) * .1);
            diffuseColor.rgb *= (.72 + .56 * speck) * mix(1., .42, wet);`,
          )
          .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, .35, wet);");
      };
      this.rocks = [71, 72, 73].map((seed) => {
        const m = new THREE.InstancedMesh(stone(seed), rock, 150);
        for (let i = 0; i < 150; i++) {
          const far = i % 3 === 0,
            x = far ? (q() * 2 - 1) * 120 : (q() * 2 - 1) * 70,
            // stones come in groups, small ones around a few large ones
            pile = Math.round(x / 5.5) * 5.5 + (q() - 0.5) * 2.6,
            big = q() < 0.12,
            s = big ? 0.3 + q() * 0.38 : 0.05 + q() * q() * 0.2,
            z = far ? farShore(pile) + lerp(-0.6, 0.9, q()) : nearShore(pile) + lerp(-0.9, 0.7, q());
          m.setMatrixAt(i, at(pile, ground(pile, z) + s * 0.12, z, 0, q() * 6.28, 0, s));
          m.setColorAt(i, C([0x8d8a82, 0x77746c, 0x9b958a, 0x6a675f][(q() * 4) | 0]));
        }
        m.receiveShadow = true;
        m.frustumCulled = false;
        this.group.add(m);
        return m;
      });
      this.group.traverse((o) => o.layers.enable(1));
    }
    place(x, z, s, ry) {
      return at(x, ground(x, z) - 0.05, z, 0, ry, 0, s, s * (0.92 + 0.16 * Math.abs(Math.sin(x * 3.1))), s);
    }
    put(kind, x, z, s, ry) {
      const list = this.kinds[kind],
        k = list[Math.abs(Math.round(x * 7 + z * 3)) % list.length];
      if (k.n >= k.max) return;
      const m = this.place(x, z, s, ry);
      this.planted.push([kind, x, z, s]);
      k.wood.setMatrixAt(k.n, m);
      k.leaves.setMatrixAt(k.n, m);
      k.n++;
      k.wood.count = k.leaves.count = k.n;
    }
    far(kind, x, z, s, ry) {
      const row = z < -60 ? "across" : Math.abs(x) > 70 ? "side" : "behind",
        name = row + (x < -70 ? 0 : x < 0 ? 1 : x < 70 ? 2 : 3),
        g = (this.regions[name] = this.regions[name] || {});
      (g[kind] = g[kind] || []).push(this.place(x, z, s, ry).clone());
      this.growth.push([kind, x, z, s]);
    }
    farBank() {
      const r = rng(77);
      for (let i = 0; i < 1000; i++) {
        const x = (r() * 2 - 1) * 245,
          d = 2.5 + Math.pow(r(), 1.5) * 120,
          z = farShore(x) - d,
          clump = Math.sin(x * 0.07 + 1) + Math.sin(x * 0.19 + d * 0.05);
        if (clump < -0.55 && d < 26) continue;
        const q = r(),
          kind =
            d < 9
              ? q < 0.3
                ? "birch"
                : q < 0.7
                  ? "maple"
                  : "linden"
              : q < 0.34
                ? "spruce"
                : q < 0.7
                  ? "linden"
                  : "maple";
        this.far(kind, x, z, 0.75 + r() * 0.65, r() * 6.28);
      }
      for (let i = 0; i < 620; i++) {
        const x = (r() * 2 - 1) * 170,
          d = 1.2 + Math.pow(r(), 2) * 26;
        if (Math.sin(x * 0.13 + 2) + Math.sin(x * 0.37) < -0.35 && d < 6) continue;
        this.far("shrub", x, farShore(x) - d, 0.8 + r() * 1.1, r() * 6.28);
      }
      for (let i = 0; i < 9; i++) {
        const x = 26 + i * 4.4;
        this.far("poplar", x, farShore(x) - 6 - (i % 2), 0.95 + r() * 0.25, r() * 6.28);
      }
      // Our own side of the lake, beyond the lawn: a belt of trees closes the horizon behind the office.
      for (let i = 0; i < 1100; i++) {
        const x = (r() * 2 - 1) * 215,
          side = Math.abs(x) > 74,
          d = side ? 3 + r() * 130 : 86 + r() * 62,
          clump = Math.sin(x * 0.05 + 2) + Math.sin(x * 0.13 + d * 0.06);
        if (clump < -0.4 || r() > (side ? 0.55 : 0.8)) continue;
        const q = r();
        this.far(
          q < 0.3 ? "spruce" : q < 0.62 ? "linden" : q < 0.86 ? "maple" : "birch",
          x,
          nearShore(x) + d,
          0.75 + r() * 0.6,
          r() * 6.28,
        );
      }
    }
    // Trees and reeds on our side of the lake, kept clear of the building and of the way the camera looks in.
    plantAround(L) {
      spill.uRect.value.set(L.minX, L.minZ - 1.5, L.maxX, L.maxZ);
      const near = Object.values(this.kinds).flat();
      this.planted = [];
      near.forEach((k) => {
        k.n = 0;
        k.wood.count = k.leaves.count = 0;
      });
      const r = rng(19),
        placed = [],
        ok = (x, z, gap) =>
          z > nearShore(x) + 1.6 &&
          !(x > L.minX - 5.5 && x < L.maxX + 5.5 && z > L.minZ - 9 && z < L.maxZ + 60) &&
          placed.every(([a, b]) => Math.hypot(a - x, b - z) > gap),
        add = (k, x, z, s, gap = 4.2) => {
          if (ok(x, z, gap)) {
            placed.push([x, z]);
            this.put(k, x, z, s, r() * 6.28);
          }
        };
      const lx = L.minX - 8.5,
        rx = L.maxX + 8;
      add("willow", lx - 2.5, nearShore(lx - 2.5) + 3, 1);
      add("birch", rx, L.minZ - 1.5, 0.95, 2);
      add("birch", rx + 2.3, L.minZ + 0.6, 0.82, 2);
      add("birch", rx + 1.1, L.minZ - 4.2, 1.05, 2);
      add("linden", rx + 4.5, L.minZ + 10, 0.95);
      add("maple", lx - 1, L.minZ + 13, 0.9);
      add("spruce", lx - 5, L.minZ + 6, 0.95);
      for (let i = 0; i < 70; i++) {
        const s = r() < 0.5 ? -1 : 1,
          x = (s < 0 ? L.minX - 6.5 : L.maxX + 6.5) + s * Math.pow(r(), 1.6) * 34,
          z = lerp(L.minZ - 6, L.maxZ + 20, r());
        add("shrub", x, z, 0.6 + r() * 0.6, 1.7);
      }
      for (let i = 0; i < 420; i++) {
        const x = (r() * 2 - 1) * 120,
          z = -26 + r() * 130,
          q = r();
        if (Math.sin(x * 0.09) + Math.sin(z * 0.11 + 1) < -0.5) continue;
        add(q < 0.32 ? "linden" : q < 0.58 ? "maple" : q < 0.8 ? "birch" : "spruce", x, z, 0.72 + r() * 0.42, 5.5);
      }
      this.shadeGround();
      near.forEach((k) => {
        k.wood.instanceMatrix.needsUpdate = k.leaves.instanceMatrix.needsUpdate = true;
      });
      let n = 0;
      for (let i = 0; i < 1600 && n < 900; i++) {
        const x = (r() * 2 - 1) * 90,
          gap = x > L.minX + 4 && x < L.maxX - 4 ? 0.35 : 1,
          near = r() < 0.72,
          z = near ? nearShore(x) + lerp(-1.5, 0.25, r()) : farShore(x) + lerp(-0.2, 1.3, r());
        if (r() > gap || Math.sin(x * 0.55) + Math.sin(x * 0.23 + 1) < -0.1) continue;
        const s = 0.65 + r() * 0.75;
        this.reeds.setMatrixAt(
          n++,
          at(x, Math.max(ground(x, z), WATER - 0.5), z, 0, r() * 6.28, 0, s * 1.2, s, s * 1.2),
        );
      }
      this.reeds.count = n;
      this.reeds.instanceMatrix.needsUpdate = true;
    }
    shadeGround() {
      if (this.sun) paintShade(this.growth.concat(this.planted), this.sun);
    }
    mood(m) {
      const s = this.sky;
      this.sun = m.keyDir || m.sunDir;
      shade.uCast.value = m.keyDir ? 0.5 : 0.92;
      this.shadeGround();
      s.uZenith.value.fromArray(m.zenith);
      s.uHorizon.value.fromArray(m.horizon);
      s.uGlow.value.fromArray(m.glow);
      s.uSunDir.value.copy(m.sunDir);
      s.uDisc.value = m.disc;
      s.uCloud.value = m.cloud;
      s.uStars.value = m.stars;
      const u = this.lake.uniforms;
      u.uDeep.value.fromArray(m.deep);
      u.uShallow.value.fromArray(m.shallow);
      u.uSun.value.fromArray(m.glitter);
      u.uFog.value.fromArray(m.fog);
      u.uFogDensity.value = m.fogDensity;
      u.uOpen.value.fromArray(m.open);
      spill.uSpill.value.fromArray(m.spill);
    }
    frame(time, cam, cut) {
      this.sky.uTime.value = time;
      wind.uWind.value = time;
      wind.uCut.value = cut;
      wind.uEye.value.copy(cam.position);
      cam.getWorldDirection(wind.uFwd.value);
      this.dome.position.set(cam.position.x, 0, cam.position.z);
      FRUSTUM.setFromProjectionMatrix(VP.multiplyMatrices(cam.projectionMatrix, VP.copy(cam.matrixWorld).invert()));
      this.regions.forEach((g) => {
        const on = FRUSTUM.intersectsSphere(g.ball);
        g.parts.forEach((m) => {
          m.visible = on;
        });
      });
    }
  };
  const FRUSTUM = new THREE.Frustum(),
    VP = new THREE.Matrix4();
  Object.assign(K, { WATER, LAWN, nearShore, ground, wind });
})();
