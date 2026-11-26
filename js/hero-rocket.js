/* Hero rocket: a 3D toy rocket (three.js r128) whose window turns toward the cursor.
   Adapted from "Toy rocket 2". Rendering stops while the hero is off screen. */
(function () {
  "use strict";

  var host = document.getElementById("rd-alt-hero-visual");
  var canvas = host && host.querySelector(".hero-rocket");
  if (!canvas || !window.THREE || !THREE.GLTFLoader) return;

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  } catch (e) {
    return; // no WebGL: leave the space empty
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // lets the bright key light roll off instead of clipping
  renderer.setClearColor(0x000000, 0);

  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  var BASE_Y = 0.3;
  var S = 4;

  scene.add(new THREE.AmbientLight(0x1c2028, 0.5));
  var fill = new THREE.DirectionalLight(0xffb27a, 0.15);
  fill.position.set(0.5, -5, 2);
  scene.add(fill); // dim warm fill from below
  var key = new THREE.DirectionalLight(0xdce9ff, 3.4);
  key.position.set(-1.5, 6, 1.5);
  scene.add(key); // pale blue-white, from above and slightly left
  var rim = new THREE.DirectionalLight(0x6aa0ff, 0.5);
  rim.position.set(-4, 2, -5);
  scene.add(rim);
  var back = new THREE.DirectionalLight(0x7fb6ff, 1.6);
  back.position.set(4.5, 1.5, -3);
  scene.add(back); // bluish backlight from behind right

  // tilt: nose leans slightly away from the camera, flame end slightly toward it
  var tilt = new THREE.Group();
  tilt.position.y = BASE_Y;
  tilt.rotation.x = -0.2;
  scene.add(tilt);
  var pivot = new THREE.Group();
  tilt.add(pivot); // pivot handles the left/right turn
  var rocket = new THREE.Group();
  rocket.scale.setScalar(S);
  pivot.add(rocket);

  /* ---- flame ---- */
  var flame = new THREE.Group();
  rocket.add(flame);
  flame.position.y = 0.05 - 0.27; // underside of the body, relative to pivot
  var vs =
    "varying vec2 vUv;varying vec3 vN;varying vec3 vV;" +
    "void main(){vUv=uv;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}";
  var fs =
    "uniform vec3 uColor;uniform float uTime;uniform float uPow;uniform float uSeed;" +
    "varying vec2 vUv;varying vec3 vN;varying vec3 vV;" +
    "void main(){float t=vUv.y;" +
    "float f=pow(abs(dot(normalize(vN),normalize(vV))),1.4);" +
    "float n=0.78+0.22*sin(uTime*34.+t*14.+uSeed)*sin(uTime*21.+t*7.+uSeed*2.);" +
    "float a=pow(1.-t,1.25)*f*n*uPow;" +
    "gl_FragColor=vec4(uColor*(1.+(1.-t)*.7),a);}";
  var layers = [];
  [
    [0.078, 0.28, [1, 0.32, 0.05], 1.0],
    [0.052, 0.2, [1, 0.68, 0.18], 1.1],
    [0.03, 0.13, [1, 0.96, 0.82], 1.3],
  ].forEach(function (spec, i) {
    var r = spec[0], h = spec[1], c = spec[2], p = spec[3];
    var mesh = new THREE.Mesh(
      new THREE.ConeGeometry(r, h, 32, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: vs,
        fragmentShader: fs,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uColor: { value: new THREE.Vector3(c[0], c[1], c[2]) },
          uTime: { value: 0 },
          uPow: { value: p },
          uSeed: { value: i * 1.7 },
        },
      })
    );
    mesh.rotation.x = Math.PI;
    mesh.position.y = -h / 2 + 0.012;
    mesh.userData = { h: h, i: i };
    flame.add(mesh);
    layers.push(mesh);
  });
  /* Foreground glows: soft discs drawn in front of the whole rocket. Each
     falloff eases to zero with zero slope at the rim (and is dithered so the
     faint outer ring doesn't band), so no circle edge shows. They aren't
     attached to the pivot, so turning the rocket never moves them; they only
     follow the bob. Each sits halfway to the camera, scaled down to match, so
     it looks the size it would at the rocket. */
  function softDisc(alphaAt, colorAt, srgb) {
    var N = 256, c = document.createElement("canvas");
    c.width = c.height = N;
    var x = c.getContext("2d"), img = x.createImageData(N, N), d = img.data;
    for (var py = 0; py < N; py++) {
      for (var px = 0; px < N; px++) {
        var r = Math.hypot(px + 0.5 - N / 2, py + 0.5 - N / 2) / (N / 2);
        if (r >= 1) continue;
        var col = colorAt(r), o = (py * N + px) * 4;
        d[o] = col[0];
        d[o + 1] = col[1];
        d[o + 2] = col[2];
        d[o + 3] = Math.max(0, Math.min(255, Math.round(alphaAt(r) * 255 + Math.random() - 0.5)));
      }
    }
    x.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(c);
    if (srgb) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }
  function foregroundSprite(tex, order) {
    var s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        toneMapped: false,
        map: tex,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        transparent: true,
      })
    );
    s.renderOrder = order;
    scene.add(s);
    return s;
  }
  // big blue halo around the whole rocket (replaces the sky's CSS radial gradient)
  var halo = foregroundSprite(
    softDisc(
      function (r) { return 0.18 * Math.pow(1 - r * r, 3); },
      function () { return [23, 130, 250]; },
      true
    ),
    9
  );
  // hot glow at the engine
  var glow = foregroundSprite(
    softDisc(
      function (r) { return 0.95 * Math.pow(1 - r, 2.6); },
      function (r) {
        var m = Math.min(1, r / 0.5); // hot yellow core into orange
        return [255, Math.round(200 - 110 * m), Math.round(120 - 100 * m)];
      },
      false
    ),
    10
  );
  var NEAR = 0.5; // fraction of the way from the camera to the rocket
  var FOREGROUND = [
    { sprite: halo, size: 6.4, at: new THREE.Vector3(0, 0, 0) }, // rocket middle, tilt space
    { sprite: glow, size: 0.55 * S, at: new THREE.Vector3(0, (flame.position.y - 0.07) * S, 0) },
  ];
  var anchor = new THREE.Vector3();
  function placeGlow() {
    tilt.updateMatrixWorld();
    FOREGROUND.forEach(function (f) {
      anchor.copy(f.at).applyMatrix4(tilt.matrixWorld);
      f.sprite.position.copy(camera.position).lerp(anchor, NEAR);
      f.sprite.scale.set(f.size * NEAR, f.size * NEAR, 1);
    });
  }

  var fl = new THREE.PointLight(0xff7a2a, 1.8, 5, 1.5);
  fl.position.y = -0.05;
  flame.add(fl);

  // Crease-angle smoothing: round off the hull, keep hard edges (window slab, fins) crisp
  function smooth(root, deg) {
    var cos = Math.cos(((deg || 55) * Math.PI) / 180);
    root.traverse(function (o) {
      if (!o.isMesh) return;
      var g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      var p = g.attributes.position;
      var tris = p.count / 3;
      var fn = [];
      var map = new Map();
      var vkey = function (i) {
        return Math.round(p.getX(i) * 1e4) + "," + Math.round(p.getY(i) * 1e4) + "," + Math.round(p.getZ(i) * 1e4);
      };
      var a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      for (var f = 0; f < tris; f++) {
        a.fromBufferAttribute(p, f * 3);
        b.fromBufferAttribute(p, f * 3 + 1);
        c.fromBufferAttribute(p, f * 3 + 2);
        fn.push(b.clone().sub(a).cross(c.clone().sub(a)));
        for (var k = 0; k < 3; k++) {
          var kk = vkey(f * 3 + k);
          if (!map.has(kk)) map.set(kk, []);
          map.get(kk).push(f);
        }
      }
      var out = new Float32Array(p.count * 3);
      var t = new THREE.Vector3(), nf = new THREE.Vector3();
      for (var f2 = 0; f2 < tris; f2++) {
        nf.copy(fn[f2]).normalize();
        for (var k2 = 0; k2 < 3; k2++) {
          t.set(0, 0, 0);
          map.get(vkey(f2 * 3 + k2)).forEach(function (h) {
            var l = fn[h].length();
            if (l > 0 && fn[h].dot(nf) / l > cos) t.add(fn[h]);
          });
          if (t.lengthSq() === 0) t.copy(nf);
          t.normalize();
          out.set([t.x, t.y, t.z], (f2 * 3 + k2) * 3);
        }
      }
      g.setAttribute("normal", new THREE.BufferAttribute(out, 3));
      o.geometry = g;
    });
  }

  /* Paint colours live in the model as vertex colours (linear RGB).
     Swap both reds (#d64541 and #c93f3c) for #ed0800. */
  var RED_FROM = [[0.6724, 0.0595, 0.0529], [0.5841, 0.0497, 0.0452]];
  var RED_TO = [0.84687, 0.00243, 0]; // #ed0800 in linear RGB
  function recolor(root) {
    root.traverse(function (o) {
      var col = o.isMesh && o.geometry.attributes.color;
      if (!col) return;
      for (var i = 0; i < col.count; i++) {
        var r = col.getX(i), g = col.getY(i), b = col.getZ(i);
        var hit = RED_FROM.some(function (c) {
          return Math.abs(r - c[0]) < 0.002 && Math.abs(g - c[1]) < 0.002 && Math.abs(b - c[2]) < 0.002;
        });
        if (hit) col.setXYZ(i, RED_TO[0], RED_TO[1], RED_TO[2]);
      }
      col.needsUpdate = true;
    });
  }

  /* ---- cursor tracking: anywhere on the page, measured against the canvas ---- */
  var pointerX = 0;
  var active = false;
  window.addEventListener("pointermove", function (e) {
    var r = canvas.getBoundingClientRect();
    if (!r.width) return;
    pointerX = ((e.clientX - r.left) / r.width) * 2 - 1;
    active = true;
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", function () {
    active = false;
  });

  /* ---- sizing: the rocket keeps the same proportion of the canvas height ---- */
  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Scale against the visual box (the canvas overhangs it), then shift the view so
    // the rocket stays centred on the visual rather than on the taller canvas.
    var hostH = host.clientHeight || h, hostW = host.clientWidth || w;
    var z = 5.6 * Math.max(1, 0.56 / (hostW / hostH)) * (h / hostH);
    var perPx = (2 * z * Math.tan((camera.fov * Math.PI) / 360)) / h;
    var shift = canvas.offsetTop + h / 2 - hostH / 2;
    camera.position.set(0, -shift * perPx, z);
    camera.updateProjectionMatrix();
    placeGlow();
    if (!running) renderer.render(scene, camera);
  }

  var ray = new THREE.Vector3(), pt = new THREE.Vector3(), aim = new THREE.Vector3(0, 0, 1);
  var dummy = new THREE.Object3D();
  var PLANE = 2.5;
  var clock = new THREE.Clock();
  var T = 0;

  function frame() {
    var dt = Math.min(clock.getDelta(), 0.05);
    T += dt;
    if (active) {
      ray.set(pointerX, 0, 0.5).unproject(camera).sub(camera.position).normalize();
      pt.copy(camera.position).addScaledVector(ray, (PLANE - camera.position.z) / ray.z);
      aim.copy(pt).sub(tilt.position);
      aim.y = 0; // left/right only
    } else aim.set(0, 0, 1);
    dummy.position.set(0, 0, 0);
    dummy.lookAt(aim);
    pivot.quaternion.slerp(dummy.quaternion, 1 - Math.exp(-dt * 7));
    tilt.position.y = BASE_Y + (calm.matches ? 0 : Math.sin(T * 1.4) * 0.05);

    // flame flicker (held steady when reduced motion is requested)
    var t = calm.matches ? 0 : T;
    var k = calm.matches ? 1 : 0.9 + 0.1 * Math.sin(t * 38) + 0.06 * Math.sin(t * 23 + 1.3);
    layers.forEach(function (l) {
      l.material.uniforms.uTime.value = t;
      l.scale.set(
        calm.matches ? 1 : 1 + 0.06 * Math.sin(t * 29 + l.userData.i),
        k,
        calm.matches ? 1 : 1 + 0.06 * Math.cos(t * 31 + l.userData.i)
      );
      l.position.y = (-l.userData.h * k) / 2 + 0.012;
    });
    glow.material.opacity = calm.matches ? 0.9 : 0.8 + 0.2 * Math.sin(t * 26);
    fl.intensity = calm.matches ? 1.6 : 1.6 + 0.5 * Math.sin(t * 34) + 0.25 * Math.sin(t * 19);
    placeGlow();
    renderer.render(scene, camera);
  }

  /* ---- run only while the hero is on screen and the model is loaded ---- */
  var loaded = false;
  var onScreen = true;
  var running = false;
  function sync() {
    var run = loaded && onScreen;
    if (run === running) return;
    running = run;
    if (run) clock.getDelta(); // don't count the time spent paused
    renderer.setAnimationLoop(run ? frame : null);
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      sync();
    }).observe(canvas);
  }
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener("resize", resize);
  resize();

  new THREE.GLTFLoader().load(
    canvas.getAttribute("data-model"),
    function (gltf) {
      var m = gltf.scene;
      recolor(m);
      smooth(m);
      m.position.y = -0.27; // pivot near the rocket's middle
      rocket.add(m);
      loaded = true;
      host.classList.add("is-loaded");
      sync();
    },
    undefined,
    function (e) {
      console.error("Hero rocket model failed to load", e);
    }
  );
})();
