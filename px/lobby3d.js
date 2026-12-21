/* SD 서바이버 · Three.js 3D Title & Interactive Mobile-Game Lobby Engine
   - Title screen (#login): All 3 3D SD Heroes in squad formation + rotating sci-fi reactor rings
   - Main lobby (#menu / #tab-play): Selected 3D SD Hero on interactive holo-pedestal (drag to rotate, tap to jump/emote)
     with dynamic 3D lighting, floating props, and particle weather reacting to Stages 1..12 & Endless/Quiz modes
   - Automatically pauses rendering during 2D battle (screen !== "login" && screen !== "menu") for zero FPS impact */
(function () {
  "use strict";

  var THREE = window.THREE;
  if (!THREE) {
    window.Lobby3D = { sync: function () {}, pulseHero: function () {} };
    return;
  }

  /* ---------- Stage Biome Palettes (12 chapters + quiz/endless) ---------- */
  var BIOMES = [
    { bg: 0x160912, fog: 0x1e0c18, key: 0xff7a2f, rim: 0xff3d54, floor: 0x3b1822, ring: 0xff944d, shape: "cube" },     // 1 열 실험실
    { bg: 0x071329, fog: 0x0a1c3a, key: 0x2ee6d6, rim: 0xffd34d, floor: 0x122b4a, ring: 0x38f2e2, shape: "octa" },     // 2 전기 도시
    { bg: 0x071a16, fog: 0x0c261f, key: 0x54e08a, rim: 0xa3e635, floor: 0x133528, ring: 0x54e08a, shape: "ico" },      // 3 산성 늪지
    { bg: 0x08182e, fog: 0x0e2747, key: 0x8be9ff, rim: 0x4ea8ff, floor: 0x18385c, ring: 0xa8f0ff, shape: "octa" },     // 4 서리 동굴
    { bg: 0x140d29, fog: 0x1e143b, key: 0xc084fc, rim: 0x54e08a, floor: 0x281b47, ring: 0xd8b4fe, shape: "ico" },      // 5 버섯 숲
    { bg: 0x141622, fog: 0x1c2030, key: 0xffb03a, rim: 0x94a3b8, floor: 0x272c3f, ring: 0xffc45c, shape: "torus" },    // 6 그림자 공장
    { bg: 0x1c0807, fog: 0x2b0d0a, key: 0xff5a1f, rim: 0xffc145, floor: 0x42140e, ring: 0xff7838, shape: "cube" },     // 7 용암 화산
    { bg: 0x0b1919, fog: 0x122626, key: 0x6ee7b7, rim: 0xa855f7, floor: 0x183333, ring: 0x6ee7b7, shape: "ico" },      // 8 독안개 늪
    { bg: 0x0a1333, fog: 0x122052, key: 0x60a5fa, rim: 0xfacc15, floor: 0x1b2e6b, ring: 0xfde047, shape: "octa" },     // 9 번개 하늘섬
    { bg: 0x1a1230, fog: 0x281c4a, key: 0xffe08a, rim: 0xff6bb5, floor: 0x35265e, ring: 0xffe599, shape: "octa" },     // 10 빛의 신전
    { bg: 0x120724, fog: 0x1d0b38, key: 0xa855f7, rim: 0x2ee6d6, floor: 0x29124a, ring: 0xc084fc, shape: "torus" },    // 11 혼돈의 균열
    { bg: 0x0c0720, fog: 0x160d38, key: 0x2ee6d6, rim: 0xff5fa2, floor: 0x22164d, ring: 0xffd34d, shape: "torus" }     // 12 최종 코어
  ];

  var HERO_SPECS = [
    {
      id: "hangyeol",
      coat: 0xe8492f,
      coatTrim: 0xffb03a,
      shirt: 0x1f2942,
      hair: 0x233166,
      skin: 0xffd7b5,
      goggle: 0xffb03a,
      glow: 0xff6b2b,
      hairStyle: "spiky",
      weaponKind: "heat"
    },
    {
      id: "bolt",
      coat: 0x0e87b5,
      coatTrim: 0x2ee6d6,
      shirt: 0x102038,
      hair: 0x12c2b3,
      skin: 0xffe1c4,
      goggle: 0x2ee6d6,
      glow: 0x2ee6d6,
      hairStyle: "bolt",
      weaponKind: "arc"
    },
    {
      id: "lumi",
      coat: 0x8b46e8,
      coatTrim: 0xff70b8,
      shirt: 0x21143d,
      hair: 0xf4a8ff,
      skin: 0xffe5d0,
      goggle: 0xff5fa2,
      glow: 0xff5fa2,
      hairStyle: "twins",
      weaponKind: "prism"
    }
  ];

  var canvas, renderer, scene, camera;
  var ambientLight, hemiLight, keyLight, rimLight, heroSpot;
  var worldGroup, reactorGroup, stageFloorGroup, heroes = [], floatProps = [], particleSys, particleGeo;
  var pedestalOuterRing, pedestalInnerRing, pedestalDisc, reactorRing1, reactorRing2, reactorRing3, reactorCore;
  var portraits = ["", "", ""];

  function renderPortraits() {
    try {
      var off = document.createElement("canvas");
      off.width = off.height = 220;
      var pRenderer = new THREE.WebGLRenderer({ canvas: off, antialias: true, alpha: true });
      pRenderer.setSize(220, 220, false);
      if ("outputColorSpace" in pRenderer && THREE.SRGBColorSpace) pRenderer.outputColorSpace = THREE.SRGBColorSpace;
      var pScene = new THREE.Scene();
      var pCam = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
      pCam.position.set(0, 1.56, 3.05);
      pCam.lookAt(0, 1.46, 0);
      pScene.add(new THREE.AmbientLight(0xeef4ff, 1.1));
      var dL = new THREE.DirectionalLight(0xffffff, 1.9);
      dL.position.set(2.4, 3.8, 3.5);
      pScene.add(dL);
      var rL = new THREE.PointLight(0x2ee6d6, 3.0, 10);
      rL.position.set(-2.0, 2.2, -1.5);
      pScene.add(rL);
      var gTex = makeGlowTexture();
      for (var i = 0; i < HERO_SPECS.length; i++) {
        var h = buildHero(HERO_SPECS[i], gTex);
        h.root.rotation.y = i === 1 ? 0.18 : i === 2 ? -0.18 : 0.12;
        rL.color.setHex(HERO_SPECS[i].glow);
        pScene.add(h.root);
        pRenderer.render(pScene, pCam);
        portraits[i] = off.toDataURL("image/png");
        pScene.remove(h.root);
      }
      pRenderer.dispose();
    } catch (e) {}
  }

  var state = {
    view: "login",     // "login" | "lobby" | "subtab"
    heroIdx: 0,
    stageIdx: 0,
    mode: "story",
    userRotY: 0,
    rotVel: 0,
    dragging: false,
    lastX: 0,
    pointerX: 0,
    pointerY: 0,
    jumpVel: 0,
    jumpY: 0,
    emoteT: 0
  };

  var targetColors = {
    bg: new THREE.Color(0x090f26),
    key: new THREE.Color(0x2ee6d6),
    rim: new THREE.Color(0xff5fa2),
    ring: new THREE.Color(0x2ee6d6),
    floor: new THREE.Color(0x16244f)
  };
  var curColors = {
    bg: new THREE.Color(0x090f26),
    key: new THREE.Color(0x2ee6d6),
    rim: new THREE.Color(0xff5fa2),
    ring: new THREE.Color(0x2ee6d6),
    floor: new THREE.Color(0x16244f)
  };

  function makeGlowTexture() {
    var c = document.createElement("canvas");
    c.width = c.height = 128;
    var g = c.getContext("2d");
    var grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.28, "rgba(255,255,255,0.68)");
    grd.addColorStop(0.65, "rgba(255,255,255,0.16)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    return tex;
  }

  function makeGridRingTexture() {
    var c = document.createElement("canvas");
    c.width = c.height = 512;
    var g = c.getContext("2d");
    g.clearRect(0, 0, 512, 512);
    g.translate(256, 256);
    // futuristic holo magic/science circle
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 5;
    g.beginPath(); g.arc(0, 0, 232, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2.5;
    g.strokeStyle = "rgba(255,255,255,0.45)";
    g.beginPath(); g.arc(0, 0, 196, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(0, 0, 134, 0, Math.PI * 2); g.stroke();
    // hexagon inside
    g.lineWidth = 3;
    g.strokeStyle = "rgba(255,255,255,0.65)";
    g.beginPath();
    for (var i = 0; i <= 6; i++) {
      var a = (i / 6) * Math.PI * 2;
      var x = Math.cos(a) * 194, y = Math.sin(a) * 194;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    // tick marks
    for (var k = 0; k < 36; k++) {
      var ang = (k / 36) * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.cos(ang) * 208, Math.sin(ang) * 208);
      g.lineTo(Math.cos(ang) * (k % 3 === 0 ? 228 : 218), Math.sin(ang) * (k % 3 === 0 ? 228 : 218));
      g.stroke();
    }
    return new THREE.CanvasTexture(c);
  }

  /* ---------- Build Cute 3D Chibi / SD Scientist Hero ---------- */
  function buildHero(spec, glowTex) {
    var root = new THREE.Group();
    var bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    var matSkin = new THREE.MeshStandardMaterial({ color: spec.skin, roughness: 0.55, metalness: 0.04 });
    var matCoat = new THREE.MeshStandardMaterial({ color: spec.coat, roughness: 0.36, metalness: 0.16 });
    var matTrim = new THREE.MeshStandardMaterial({ color: spec.coatTrim, roughness: 0.25, metalness: 0.45, emissive: spec.coatTrim, emissiveIntensity: 0.22 });
    var matDark = new THREE.MeshStandardMaterial({ color: spec.shirt, roughness: 0.5, metalness: 0.2 });
    var matHair = new THREE.MeshStandardMaterial({ color: spec.hair, roughness: 0.42, metalness: 0.12 });
    var matEye = new THREE.MeshStandardMaterial({ color: 0x101528, roughness: 0.15, metalness: 0.1 });
    var matWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
    var matLens = new THREE.MeshStandardMaterial({
      color: spec.goggle,
      emissive: spec.goggle,
      emissiveIntensity: 0.75,
      roughness: 0.12,
      metalness: 0.35
    });

    // Legs & Boots (chibi proportions)
    var legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.set(-0.24, 0.38, 0);
    legR.position.set(0.24, 0.38, 0);
    var bootGeo = new THREE.CapsuleGeometry(0.16, 0.22, 8, 14);
    var bootL = new THREE.Mesh(bootGeo, matDark);
    var bootR = new THREE.Mesh(bootGeo, matDark);
    bootL.position.y = -0.1;
    bootR.position.y = -0.1;
    var soleGeo = new THREE.CylinderGeometry(0.18, 0.19, 0.09, 16);
    var soleL = new THREE.Mesh(soleGeo, matTrim);
    var soleR = new THREE.Mesh(soleGeo, matTrim);
    soleL.position.y = -0.26;
    soleR.position.y = -0.26;
    legL.add(bootL, soleL);
    legR.add(bootR, soleR);
    bodyPivot.add(legL, legR);

    // Torso & flared sci-fi lab coat
    var coatGeo = new THREE.CylinderGeometry(0.36, 0.54, 0.78, 20);
    var coat = new THREE.Mesh(coatGeo, matCoat);
    coat.position.y = 0.78;
    bodyPivot.add(coat);

    var shirtGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.76, 14);
    var shirt = new THREE.Mesh(shirtGeo, matDark);
    shirt.position.set(0, 0.79, 0.13);
    bodyPivot.add(shirt);

    // Glowing chest core / badge
    var coreBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matLens);
    coreBadge.position.set(0, 0.88, 0.39);
    bodyPivot.add(coreBadge);

    // Belt
    var belt = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 10, 24), matTrim);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.66;
    bodyPivot.add(belt);

    // Arms
    var armGeo = new THREE.CapsuleGeometry(0.13, 0.34, 8, 12);
    var handGeo = new THREE.SphereGeometry(0.13, 14, 14);
    var armL = new THREE.Group(), armR = new THREE.Group();
    armL.position.set(-0.46, 1.05, 0);
    armR.position.set(0.46, 1.05, 0);
    var sleeveL = new THREE.Mesh(armGeo, matCoat);
    sleeveL.position.set(-0.08, -0.18, 0);
    sleeveL.rotation.z = 0.32;
    var handL = new THREE.Mesh(handGeo, matSkin);
    handL.position.set(-0.17, -0.39, 0.04);
    armL.add(sleeveL, handL);

    var sleeveR = new THREE.Mesh(armGeo, matCoat);
    sleeveR.position.set(0.1, -0.15, 0.08);
    sleeveR.rotation.z = -0.45;
    sleeveR.rotation.x = -0.35;
    var handR = new THREE.Mesh(handGeo, matSkin);
    handR.position.set(0.22, -0.31, 0.22);
    armR.add(sleeveR, handR);
    bodyPivot.add(armL, armR);

    // Oversized Cute SD Head (chibi 1:1 head-to-body ratio!)
    var headGroup = new THREE.Group();
    headGroup.position.set(0, 1.62, 0);
    bodyPivot.add(headGroup);

    var headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.56, 28, 24), matSkin);
    headMesh.scale.set(1.06, 0.98, 0.98);
    headGroup.add(headMesh);

    // Cute rosy cheeks
    var matBlush = new THREE.MeshBasicMaterial({ color: 0xff7b9c, transparent: true, opacity: 0.42 });
    var cheekGeo = new THREE.SphereGeometry(0.085, 12, 12);
    var cheekL = new THREE.Mesh(cheekGeo, matBlush);
    var cheekR = new THREE.Mesh(cheekGeo, matBlush);
    cheekL.scale.set(1.3, 0.7, 0.4);
    cheekR.scale.set(1.3, 0.7, 0.4);
    cheekL.position.set(-0.31, -0.11, 0.49);
    cheekR.position.set(0.31, -0.11, 0.49);
    headGroup.add(cheekL, cheekR);

    // Expressive glossy anime/SD eyes
    var eyeGeo = new THREE.SphereGeometry(0.095, 16, 16);
    var eyeL = new THREE.Mesh(eyeGeo, matEye);
    var eyeR = new THREE.Mesh(eyeGeo, matEye);
    eyeL.scale.set(0.88, 1.22, 0.45);
    eyeR.scale.set(0.88, 1.22, 0.45);
    eyeL.position.set(-0.2, -0.02, 0.52);
    eyeR.position.set(0.2, -0.02, 0.52);
    var hiGeo = new THREE.SphereGeometry(0.034, 10, 10);
    var hiL = new THREE.Mesh(hiGeo, matWhite);
    var hiR = new THREE.Mesh(hiGeo, matWhite);
    hiL.position.set(-0.17, 0.03, 0.565);
    hiR.position.set(0.23, 0.03, 0.565);
    headGroup.add(eyeL, eyeR, hiL, hiR);

    // Confident smile
    var smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.018, 8, 16, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x7c2d36 })
    );
    smile.rotation.z = Math.PI;
    smile.position.set(0, -0.14, 0.535);
    headGroup.add(smile);

    // Hair Dome + Stylized Bangs / Spikes / Twin-tails
    var hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.6, 26, 20, 0, Math.PI * 2, 0, Math.PI * 0.62),
      matHair
    );
    hairCap.scale.set(1.07, 1.02, 1.05);
    hairCap.rotation.x = -0.14;
    hairCap.position.y = 0.04;
    headGroup.add(hairCap);

    var spikeGeo = new THREE.ConeGeometry(0.16, 0.42, 10);
    if (spec.hairStyle === "spiky") {
      var sp = [
        [-0.24, 0.52, 0.25, 0.35, 0, 0.38],
        [0.02, 0.58, 0.28, 0.4, 0, -0.08],
        [0.26, 0.5, 0.22, 0.32, 0, -0.42],
        [-0.42, 0.28, 0.16, 0.15, 0, 0.72],
        [0.42, 0.28, 0.16, 0.15, 0, -0.72]
      ];
      sp.forEach(function (p) {
        var m = new THREE.Mesh(spikeGeo, matHair);
        m.position.set(p[0], p[1], p[2]);
        m.rotation.set(p[3], p[4], p[5]);
        headGroup.add(m);
      });
    } else if (spec.hairStyle === "bolt") {
      var bsp = [
        [-0.32, 0.55, 0.12, 0.2, 0, 0.55],
        [-0.08, 0.64, 0.18, 0.3, 0, 0.18],
        [0.18, 0.62, 0.16, 0.28, 0, -0.25],
        [0.38, 0.48, 0.1, 0.18, 0, -0.62]
      ];
      bsp.forEach(function (p) {
        var m = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 8), matHair);
        m.position.set(p[0], p[1], p[2]);
        m.rotation.set(p[3], p[4], p[5]);
        headGroup.add(m);
      });
    } else {
      // Lumi twin-tails + bangs
      var tailGeo = new THREE.CapsuleGeometry(0.16, 0.44, 8, 12);
      var tailL = new THREE.Mesh(tailGeo, matHair);
      var tailR = new THREE.Mesh(tailGeo, matHair);
      tailL.position.set(-0.62, -0.02, -0.06);
      tailR.position.set(0.62, -0.02, -0.06);
      tailL.rotation.z = 0.42;
      tailR.rotation.z = -0.42;
      var bowL = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), matLens);
      var bowR = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), matLens);
      bowL.position.set(-0.54, 0.24, 0.02);
      bowR.position.set(0.54, 0.24, 0.02);
      headGroup.add(tailL, tailR, bowL, bowR);
    }

    // Sci-Fi Goggles resting on forehead
    var goggleBand = new THREE.Mesh(new THREE.TorusGeometry(0.57, 0.042, 10, 28), matDark);
    goggleBand.rotation.x = Math.PI / 2 - 0.28;
    goggleBand.position.set(0, 0.25, 0.02);
    headGroup.add(goggleBand);

    var rimGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.11, 18);
    var lensGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.125, 18);
    [-0.21, 0.21].forEach(function (gx) {
      var gr = new THREE.Mesh(rimGeo, matDark);
      gr.rotation.x = Math.PI / 2 - 0.22;
      gr.position.set(gx, 0.28, 0.5);
      var gl = new THREE.Mesh(lensGeo, matLens);
      gl.rotation.x = Math.PI / 2 - 0.22;
      gl.position.set(gx, 0.28, 0.505);
      headGroup.add(gr, gl);
    });

    // Floating 3D Signature Science Weapon Orbiting the Hero!
    var wpnGroup = new THREE.Group();
    wpnGroup.position.set(0.72, 1.25, 0.35);
    root.add(wpnGroup);

    if (spec.weaponKind === "heat") {
      var sunCore = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.22, 1),
        new THREE.MeshStandardMaterial({ color: 0xff9a3c, emissive: 0xff4d12, emissiveIntensity: 1.1, roughness: 0.2 })
      );
      var sunRing = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.028, 10, 28), matTrim);
      sunRing.rotation.x = 0.8;
      wpnGroup.add(sunCore, sunRing);
    } else if (spec.weaponKind === "arc") {
      var arcCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.21, 0), matLens);
      var arcRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.024, 8, 24), matTrim);
      var arcRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.024, 8, 24), matTrim);
      arcRing1.rotation.x = Math.PI / 3;
      arcRing2.rotation.y = Math.PI / 3;
      wpnGroup.add(arcCore, arcRing1, arcRing2);
    } else {
      var prismCore = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.25, 0),
        new THREE.MeshStandardMaterial({ color: 0xff9ef0, emissive: 0xff4fa8, emissiveIntensity: 0.9, roughness: 0.08, metalness: 0.5 })
      );
      prismCore.scale.set(0.85, 1.3, 0.85);
      var prismHalo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.022, 8, 26), matTrim);
      prismHalo.rotation.x = Math.PI / 2;
      wpnGroup.add(prismCore, prismHalo);
    }

    var wpnSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: spec.glow, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    wpnSprite.scale.set(1.15, 1.15, 1);
    wpnGroup.add(wpnSprite);

    // Soft ground shadow/aura disc under each hero
    var auraSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: spec.glow, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    auraSprite.scale.set(1.7, 1.7, 1);
    auraSprite.position.set(0, 0.05, 0);

    return {
      root: root,
      bodyPivot: bodyPivot,
      headGroup: headGroup,
      armL: armL,
      armR: armR,
      wpnGroup: wpnGroup,
      auraSprite: auraSprite,
      spec: spec
    };
  }

  /* ---------- Initialize Scene ---------- */
  function init() {
    canvas = document.getElementById("bg3d");
    if (!canvas) return;

    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch (e) {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    if ("outputColorSpace" in renderer && THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }

    scene = new THREE.Scene();
    scene.background = curColors.bg;
    scene.fog = new THREE.FogExp2(0x090f26, 0.055);

    camera = new THREE.PerspectiveCamera(38, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 80);
    camera.position.set(0, 2.2, 7.6);

    // Studio 3-point lighting for modern 3D character render
    ambientLight = new THREE.AmbientLight(0xdbe8ff, 0.85);
    hemiLight = new THREE.HemisphereLight(0x8ec5ff, 0x1a1033, 0.9);
    keyLight = new THREE.DirectionalLight(0xffffff, 1.75);
    keyLight.position.set(3.5, 6.5, 5.5);

    rimLight = new THREE.PointLight(0x2ee6d6, 3.2, 16);
    rimLight.position.set(-3.4, 3.4, -2.5);

    heroSpot = new THREE.PointLight(0xff5fa2, 2.6, 14);
    heroSpot.position.set(3.2, 2.6, 2.2);

    scene.add(ambientLight, hemiLight, keyLight, rimLight, heroSpot);

    var glowTex = makeGlowTexture();
    var ringTex = makeGridRingTexture();

    worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Holo-Pedestal Floor
    stageFloorGroup = new THREE.Group();
    worldGroup.add(stageFloorGroup);

    var baseCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(2.35, 2.65, 0.22, 40),
      new THREE.MeshStandardMaterial({ color: 0x142044, roughness: 0.3, metalness: 0.65 })
    );
    baseCyl.position.y = -0.12;
    stageFloorGroup.add(baseCyl);

    pedestalDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.32, 48),
      new THREE.MeshBasicMaterial({
        map: ringTex,
        color: 0x2ee6d6,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    pedestalDisc.rotation.x = -Math.PI / 2;
    pedestalDisc.position.y = 0.01;
    stageFloorGroup.add(pedestalDisc);

    pedestalOuterRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.42, 0.038, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0x2ee6d6 })
    );
    pedestalOuterRing.rotation.x = Math.PI / 2;
    pedestalOuterRing.position.y = 0.01;
    stageFloorGroup.add(pedestalOuterRing);

    pedestalInnerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.026, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xffd34d })
    );
    pedestalInnerRing.rotation.x = Math.PI / 2;
    pedestalInnerRing.position.y = 0.02;
    stageFloorGroup.add(pedestalInnerRing);

    // Background Sci-Fi Reactor Gyroscope Rings
    reactorGroup = new THREE.Group();
    reactorGroup.position.set(0, 2.3, -4.6);
    scene.add(reactorGroup);

    var rMat1 = new THREE.MeshStandardMaterial({ color: 0x2ee6d6, emissive: 0x2ee6d6, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.8 });
    var rMat2 = new THREE.MeshStandardMaterial({ color: 0xa06bff, emissive: 0x7c3aed, emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.75 });
    var rMat3 = new THREE.MeshStandardMaterial({ color: 0xffb03a, emissive: 0xff7a1f, emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.75 });

    reactorRing1 = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.055, 12, 72), rMat1);
    reactorRing2 = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.045, 12, 64), rMat2);
    reactorRing3 = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.04, 10, 56), rMat3);
    reactorCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.62, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x2ee6d6, emissiveIntensity: 0.9, wireframe: true })
    );
    var coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: 0x2ee6d6, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    coreGlow.scale.set(5.2, 5.2, 1);
    reactorGroup.add(reactorRing1, reactorRing2, reactorRing3, reactorCore, coreGlow);

    // Build 3 SD Heroes
    for (var i = 0; i < HERO_SPECS.length; i++) {
      var h = buildHero(HERO_SPECS[i], glowTex);
      worldGroup.add(h.root);
      heroes.push(h);
    }

    // Floating 3D Biome Crystal / Gear Shards around the arena
    var geos = [
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.BoxGeometry(0.28, 0.28, 0.28),
      new THREE.IcosahedronGeometry(0.22, 0),
      new THREE.TorusGeometry(0.2, 0.06, 8, 18)
    ];
    for (var f = 0; f < 14; f++) {
      var fMat = new THREE.MeshStandardMaterial({
        color: 0x3ea6ff,
        emissive: 0x2ee6d6,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.65
      });
      var mesh = new THREE.Mesh(geos[f % geos.length], fMat);
      var ang = (f / 14) * Math.PI * 2;
      var rad = 3.4 + (f % 3) * 1.15;
      var y0 = 0.6 + (f % 5) * 0.72;
      mesh.position.set(Math.cos(ang) * rad, y0, Math.sin(ang) * rad - 1.2);
      scene.add(mesh);
      floatProps.push({ mesh: mesh, ang: ang, rad: rad, y0: y0, spd: 0.4 + (f % 4) * 0.18, phase: f * 1.1 });
    }

    // Floating Energy Motes Particle Field
    var pCount = 130;
    var pos = new Float32Array(pCount * 3);
    for (var p = 0; p < pCount; p++) {
      pos[p * 3] = (Math.random() - 0.5) * 16;
      pos[p * 3 + 1] = Math.random() * 7 - 0.5;
      pos[p * 3 + 2] = (Math.random() - 0.5) * 12 - 1;
    }
    particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    var pMat = new THREE.PointsMaterial({
      size: 0.22,
      map: glowTex,
      color: 0x8ffaf0,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    particleSys = new THREE.Points(particleGeo, pMat);
    scene.add(particleSys);

    bindInteractions();
    renderPortraits();
    window.addEventListener("resize", onResize);
    document.body.classList.add("has-3d");
    sync();
    if (window.SD && window.SD.refresh3DUI) window.SD.refresh3DUI();
    requestAnimationFrame(animate);
  }

  function onResize() {
    if (!renderer || !camera) return;
    var w = window.innerWidth, h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  /* ---------- Interactive Drag-to-Rotate & Tap-to-Emote on Lobby Showcase ---------- */
  function bindInteractions() {
    window.addEventListener("pointermove", function (e) {
      state.pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      state.pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      if (!state.dragging) return;
      var dx = e.clientX - state.lastX;
      state.lastX = e.clientX;
      state.userRotY += dx * 0.014;
      state.rotVel = dx * 0.008;
    }, { passive: true });

    window.addEventListener("pointerdown", function (e) {
      var dio = e.target && e.target.closest && e.target.closest(".ss-dio");
      var onBtn = e.target && e.target.closest && e.target.closest("button");
      if (dio && !onBtn) {
        state.dragging = true;
        state.lastX = e.clientX;
        state.downX = e.clientX;
        state.downAt = performance.now();
      }
    }, { passive: true });

    window.addEventListener("pointerup", function (e) {
      if (!state.dragging) return;
      state.dragging = false;
      if (Math.abs(e.clientX - (state.downX || 0)) < 8 && performance.now() - (state.downAt || 0) < 300) {
        pulseHero();
      }
    }, { passive: true });
  }

  function pulseHero() {
    if (state.jumpY <= 0.02) state.jumpVel = 4.6;
    state.emoteT = 0.85;
  }

  /* ---------- Sync with Game State (Login vs Lobby vs Subtabs, Hero, Stage, Mode) ---------- */
  function sync(opts) {
    var sd = window.SD;
    var scr = (opts && opts.screen) || (sd && sd.screen) || (document.getElementById("login").classList.contains("on") ? "login" : "menu");
    var sel = (opts && opts.sel) || (sd && sd.sel) || { char: 0, stage: 0, mode: "story" };
    var playTab = document.getElementById("tab-play");
    var inPlayTab = !!(playTab && playTab.classList.contains("on"));

    state.heroIdx = Math.max(0, Math.min(2, Number(sel.char) || 0));
    state.stageIdx = Math.max(0, Math.min(11, Number(sel.stage) || 0));
    state.mode = sel.mode || "story";
    state.view = scr === "login" ? "login" : (inPlayTab && state.mode !== "quiz" ? "lobby" : "subtab");

    var bIdx = state.mode === "endless" ? 11 : state.stageIdx;
    var b = state.view === "login"
      ? { bg: 0x070d22, key: 0x2ee6d6, rim: 0xff5fa2, ring: 0x38f2e2, floor: 0x162552 }
      : BIOMES[bIdx] || BIOMES[0];

    targetColors.bg.setHex(b.bg);
    targetColors.key.setHex(b.key);
    targetColors.rim.setHex(b.rim);
    targetColors.ring.setHex(b.ring);
    targetColors.floor.setHex(b.floor);
  }

  /* ---------- Animation Loop ---------- */
  var lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    if (!renderer) return;

    var loginEl = document.getElementById("login");
    var menuEl = document.getElementById("menu");
    var loginOn = !!(loginEl && loginEl.classList.contains("on"));
    var menuOn = !!(menuEl && menuEl.style.display !== "none" && !loginOn);
    var sd = window.SD;
    var active = loginOn || (sd ? sd.screen === "menu" || sd.screen === "login" : menuOn);

    if (!active) {
      if (canvas.style.display !== "none") canvas.style.display = "none";
      lastTime = now;
      return;
    }
    if (canvas.style.display === "none") canvas.style.display = "block";

    // Auto-detect view switches cleanly
    sync();

    var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    var t = now * 0.001;

    // Smooth color transitions
    var lerpK = Math.min(1, dt * 4.5);
    curColors.bg.lerp(targetColors.bg, lerpK);
    curColors.key.lerp(targetColors.key, lerpK);
    curColors.rim.lerp(targetColors.rim, lerpK);
    curColors.ring.lerp(targetColors.ring, lerpK);
    curColors.floor.lerp(targetColors.floor, lerpK);

    scene.background = curColors.bg;
    scene.fog.color.copy(curColors.bg);
    rimLight.color.copy(curColors.key);
    heroSpot.color.copy(curColors.rim);
    pedestalDisc.material.color.copy(curColors.ring);
    pedestalOuterRing.material.color.copy(curColors.ring);
    pedestalInnerRing.material.color.copy(curColors.rim);
    reactorRing1.material.color.copy(curColors.ring);
    reactorRing1.material.emissive.copy(curColors.ring);
    reactorCore.material.emissive.copy(curColors.key);
    particleSys.material.color.copy(curColors.ring);

    // Jump physics & drag inertia
    if (!state.dragging) {
      state.userRotY += state.rotVel;
      state.rotVel *= Math.pow(0.06, dt);
      if (state.view === "login") state.userRotY *= Math.pow(0.15, dt);
    }
    if (state.jumpY > 0 || state.jumpVel !== 0) {
      state.jumpY += state.jumpVel * dt;
      state.jumpVel -= 14.5 * dt;
      if (state.jumpY <= 0) { state.jumpY = 0; state.jumpVel = 0; }
    }
    if (state.emoteT > 0) state.emoteT = Math.max(0, state.emoteT - dt);

    // Camera framing per mode (Portrait vs Landscape responsive!)
    var aspect = window.innerWidth / Math.max(1, window.innerHeight);
    var camTargetX = 0, camTargetY = 1.45, camPosX = 0, camPosY = 2.05, camPosZ = 6.5;

    if (state.view === "login") {
      // Shift squad slightly left on wide screens so right-side glass login card never covers them
      var shiftX = aspect > 1.15 ? 1.35 : 0;
      camTargetX = shiftX;
      camTargetY = 1.35;
      camPosX = shiftX + state.pointerX * 0.32;
      camPosY = 2.05 - state.pointerY * 0.16;
      camPosZ = aspect > 1.15 ? 6.8 : 8.2;
      worldGroup.position.x += (0 - worldGroup.position.x) * lerpK;
      stageFloorGroup.scale.lerp(new THREE.Vector3(1.18, 1, 1.18), lerpK);
    } else if (state.view === "lobby") {
      // Center hero directly inside the center showcase window!
      camTargetX = 0;
      camTargetY = 1.32;
      camPosX = state.pointerX * 0.22;
      camPosY = 1.92 - state.pointerY * 0.12;
      camPosZ = aspect > 1.1 ? 5.55 : 6.4;
      stageFloorGroup.scale.lerp(new THREE.Vector3(0.92, 1, 0.92), lerpK);
    } else {
      // Subtabs (shop, equip, leaderboard, etc.): atmospheric wide sci-fi background
      camTargetX = 0;
      camTargetY = 1.8;
      camPosX = Math.sin(t * 0.25) * 0.8;
      camPosY = 2.8;
      camPosZ = 9.4;
      stageFloorGroup.scale.lerp(new THREE.Vector3(0.85, 1, 0.85), lerpK);
    }

    camera.position.x += (camPosX - camera.position.x) * lerpK;
    camera.position.y += (camPosY - camera.position.y) * lerpK;
    camera.position.z += (camPosZ - camera.position.z) * lerpK;
    camera.lookAt(camTargetX, camTargetY, 0);

    // Position & Animate Heroes
    var squadOffsets = [
      { x: 0, z: 0.48, rotY: 0.08 },      // Hangyeol front center
      { x: -1.38, z: -0.32, rotY: 0.34 }, // Bolt left
      { x: 1.38, z: -0.32, rotY: -0.34 }  // Lumi right
    ];

    for (var i = 0; i < heroes.length; i++) {
      var h = heroes[i];
      var isSel = i === state.heroIdx;
      var show = state.view === "login" || (state.view === "lobby" && isSel);

      var targetScale = show ? (state.view === "lobby" ? 1.12 : (i === 0 ? 1.05 : 0.96)) : 0.001;
      var cs = h.root.scale.x + (targetScale - h.root.scale.x) * Math.min(1, dt * 10);
      h.root.scale.setScalar(cs);
      h.root.visible = cs > 0.02;
      if (!h.root.visible) continue;

      var tx = state.view === "login" ? squadOffsets[i].x : 0;
      var tz = state.view === "login" ? squadOffsets[i].z : 0.15;
      var baseRot = state.view === "login" ? squadOffsets[i].rotY : state.userRotY;

      h.root.position.x += (tx - h.root.position.x) * Math.min(1, dt * 8);
      h.root.position.z += (tz - h.root.position.z) * Math.min(1, dt * 8);
      h.root.position.y = isSel && state.view === "lobby" ? state.jumpY : 0;
      h.root.rotation.y = baseRot + Math.sin(t * 1.1 + i) * 0.06;

      // Lively idle breathing + weapon orbit + emote wave
      var bob = Math.sin(t * 3.1 + i * 1.7);
      h.bodyPivot.position.y = Math.max(0, bob) * 0.055;
      h.headGroup.rotation.z = Math.sin(t * 1.8 + i * 2.1) * 0.045;
      h.headGroup.rotation.x = Math.sin(t * 2.4 + i) * 0.035;
      h.armL.rotation.z = Math.sin(t * 2.6 + i) * 0.09;
      if (isSel && state.emoteT > 0) {
        h.armR.rotation.z = -1.8 + Math.sin(t * 18) * 0.35;
      } else {
        h.armR.rotation.z += (Math.sin(t * 2.6 + i + 1) * 0.08 - h.armR.rotation.z) * Math.min(1, dt * 10);
      }

      var wAng = t * 1.85 + i * 2.09;
      h.wpnGroup.position.set(Math.cos(wAng) * 0.78, 1.2 + Math.sin(t * 3.4 + i) * 0.14, Math.sin(wAng) * 0.58 + 0.15);
      h.wpnGroup.rotation.y = t * 2.4;
      h.wpnGroup.rotation.x = t * 1.5;
    }

    // Pedestal & Reactor Gyroscope Animation
    pedestalDisc.rotation.z = t * 0.28;
    pedestalInnerRing.rotation.z = -t * 0.5;
    reactorRing1.rotation.z = t * 0.22;
    reactorRing1.rotation.x = Math.sin(t * 0.4) * 0.22;
    reactorRing2.rotation.y = t * 0.38;
    reactorRing2.rotation.x = 0.55;
    reactorRing3.rotation.z = -t * 0.52;
    reactorRing3.rotation.y = -0.45;
    reactorCore.rotation.x = t * 0.7;
    reactorCore.rotation.y = t * 0.9;

    // Floating Biome Shards
    for (var f = 0; f < floatProps.length; f++) {
      var fp = floatProps[f];
      fp.mesh.position.y = fp.y0 + Math.sin(t * fp.spd * 2 + fp.phase) * 0.28;
      fp.mesh.rotation.x = t * fp.spd;
      fp.mesh.rotation.y = t * fp.spd * 1.3;
      fp.mesh.material.color.copy(f % 2 === 0 ? curColors.key : curColors.rim);
      fp.mesh.material.emissive.copy(f % 2 === 0 ? curColors.ring : curColors.rim);
    }

    // Rising Energy Motes
    var arr = particleGeo.attributes.position.array;
    for (var p = 0; p < arr.length; p += 3) {
      arr[p + 1] += dt * 0.55;
      if (arr[p + 1] > 6.5) arr[p + 1] = -0.5;
    }
    particleGeo.attributes.position.needsUpdate = true;

    renderer.render(scene, camera);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.Lobby3D = {
    sync: sync,
    pulseHero: pulseHero,
    portrait: function (idx) { return portraits[idx] || ""; }
  };
})();
