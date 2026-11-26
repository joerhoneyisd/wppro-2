/* Hero rocket: a 3D toy rocket (three.js r128) whose window turns toward the cursor.
   Adapted from "Toy rocket 2". Rendering stops while the hero is off screen. */
(function () {
  "use strict";

  /* ---- LIGHTS: every light on the rocket, in one place ----
     color: hex. intensity: brightness. position: [x, y, z] the light shines
     FROM, toward the rocket at the origin (directional lights: only the
     direction matters). x: + right / - left. y: + above / - below.
     z: + toward the viewer / - behind the rocket. */
  var LIGHTS = {
    ambient: { color: 0x1c2028, intensity: 0.193 }, // faint even light everywhere
    key: { color: 0xdce9ff, intensity: 4.042, position: [-2.712, 6, 1.5] }, // main light: pale blue-white, above left
    fill: { color: 0xffa96b, intensity: 0.687, position: [0.5, -5, 2] }, // dim warm fill from below
    rim: { color: 0x005eff, intensity: 5.187, position: [-4, 2, -5] }, // strong blue edge from behind left
    back: { color: 0x7fb6ff, intensity: 0.69, position: [2.489, 1.5, -3] }, // bluish backlight from behind right
    // orange point light in the flame; distance: reach, decay: falloff, offsetY: height
    // relative to the nozzle; flicker: how much the intensity wobbles
    engine: { color: 0xff7a2a, intensity: 9.546, distance: 5, decay: 1.5, offsetY: -0.05, flicker: 0.5 },
  };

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

  // build the lights from LIGHTS (top of file); the tuner edits them live
  var LIGHT_OBJECTS = { ambient: new THREE.AmbientLight(LIGHTS.ambient.color, LIGHTS.ambient.intensity) };
  scene.add(LIGHT_OBJECTS.ambient);
  ["key", "fill", "rim", "back"].forEach(function (name) {
    var L = LIGHTS[name];
    var light = new THREE.DirectionalLight(L.color, L.intensity);
    light.position.set(L.position[0], L.position[1], L.position[2]);
    scene.add(light);
    LIGHT_OBJECTS[name] = light;
  });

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
  /* The glows are CSS (.hero-halo behind the rocket, .hero-engine-glow over
     the nozzle; see styles.css). The script only tells CSS where the rocket
     is on screen and how big it is, via custom properties on .hero:
       --rocket-x/--rocket-y  rocket middle      --nozzle-x/--nozzle-y  nozzle exit
       --rocket-unit          pixels per world unit (scales the glows with the rocket)
     Positions ignore the rocket's turn and the small bob. */
  var hero = host.closest(".hero") || host;
  var ROCKET_AT = new THREE.Vector3(0, 0, 0); // tilt space
  var NOZZLE_AT = new THREE.Vector3(0, flame.position.y * S, 0); // tilt space
  var proj = new THREE.Vector3();
  function exposeAnchors(perPx) {
    tilt.updateMatrixWorld();
    camera.updateMatrixWorld();
    var c = canvas.getBoundingClientRect(), hr = hero.getBoundingClientRect();
    function put(v, nx, ny) {
      proj.copy(v).applyMatrix4(tilt.matrixWorld).project(camera);
      hero.style.setProperty(nx, (c.left - hr.left + ((proj.x + 1) / 2) * c.width).toFixed(1) + "px");
      hero.style.setProperty(ny, (c.top - hr.top + ((1 - proj.y) / 2) * c.height).toFixed(1) + "px");
    }
    put(ROCKET_AT, "--rocket-x", "--rocket-y");
    put(NOZZLE_AT, "--nozzle-x", "--nozzle-y");
    hero.style.setProperty("--rocket-unit", (1 / perPx).toFixed(2) + "px");
  }


  var E = LIGHTS.engine;
  var fl = new THREE.PointLight(E.color, E.intensity, E.distance, E.decay);
  fl.position.y = E.offsetY;
  flame.add(fl);
  LIGHT_OBJECTS.engine = fl;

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
    if (window.LightTuner && window.LightTuner.isOpenAt(e.target)) return; // hold still while tuning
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
    exposeAnchors(perPx);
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
    fl.intensity = calm.matches ? E.intensity : E.intensity + E.flicker * (Math.sin(t * 34) + 0.5 * Math.sin(t * 19));
    renderer.render(scene, camera);
  }

  /* ---- light tuner (js/light-tuner.js): click the rocket to open it.
     Only on localhost / file:// or with ?tune in the URL. ---- */
  var TUNER_URL = new URL("light-tuner.js", document.currentScript.src).href;
  var tuning =
    /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ||
    location.protocol === "file:" ||
    new URLSearchParams(location.search).has("tune");
  function applyLight(name) {
    var L = LIGHTS[name], o = LIGHT_OBJECTS[name];
    if (o) {
      o.color.set(L.color);
      if (name !== "engine") o.intensity = L.intensity; // the engine's is set every frame from LIGHTS
      if (L.position) o.position.set(L.position[0], L.position[1], L.position[2]);
      if ("distance" in L) o.distance = L.distance;
      if ("decay" in L) o.decay = L.decay;
      if ("offsetY" in L) o.position.y = L.offsetY;
    }
    if (!running) renderer.render(scene, camera);
  }
  function openTuner() {
    var go = function () {
      window.LightTuner.open({ title: "wppro-2 rocket lights", lights: LIGHTS, apply: applyLight });
    };
    if (window.LightTuner) return go();
    var tag = document.createElement("script");
    tag.src = TUNER_URL;
    tag.onload = go;
    document.head.appendChild(tag);
  }
  if (tuning) {
    var picker = new THREE.Raycaster(), ndc = new THREE.Vector2();
    var overRocket = function (e) {
      if (!loaded || (window.LightTuner && window.LightTuner.isOpenAt(e.target))) return false;
      var r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      picker.setFromCamera(ndc, camera);
      return picker.intersectObject(rocket, true).length > 0;
    };
    window.addEventListener("click", function (e) {
      if (overRocket(e)) openTuner();
    });
    window.addEventListener("pointermove", function (e) {
      document.documentElement.style.cursor = overRocket(e) ? "pointer" : "";
    }, { passive: true });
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
