/* Визуальные пресеты: пост-обработка поверх обоих стилей мира (кубики и low poly).
   Цепочка: RenderPass → UnrealBloomPass (свечение светлого) → GradeShader (свой: экспозиция, S-кривая контраста,
   насыщенность, тонировка теней и светов, резкость, виньетка) → FXAA (сглаживание).
   Проходы three.js взяты из examples/js r147 (MIT, src/vendor/three-examples). Готовых бесплатных «уютных» LUT
   с разрешением на распространение не нашлось (LUT из репозитория three.js — под копирайтом RocketStock/presetpro),
   поэтому цветокоррекция — параметрическая, числа подобраны вручную.
   На качестве графики «НИЗКАЯ» (и в тестах с ?q=low) пост-обработка выключена: рендер как раньше. */
const POST = (() => {
  const PRESETS = {
    classic: { n: 'КЛАССИКА' },                                                    // как было: без пост-обработки
    meadow:  { n: 'СОЛНЕЧНЫЙ ЛУГ', bloom: [0.12, 0.3, 0.93], fxaa: true,
               exposure: 1.03, contrast: 0.5, saturation: 1.3, lift: [-0.01, 0.0, 0.05], gain: [0.06, 0.04, -0.01], vignette: 0.32, sharpen: 0,
               light: { sun: [1.08, 1.0, 0.88], sunI: 1.18, hemi: [1.0, 1.0, 1.0], sky: [0.9, 1.0, 1.08] } },
    golden:  { n: 'ЗОЛОТОЙ ЧАС', bloom: [0.22, 0.4, 0.86], fxaa: true,
               exposure: 0.98, contrast: 0.45, saturation: 1.1, lift: [0.04, 0.0, 0.07], gain: [0.12, 0.05, -0.06], vignette: 0.5, sharpen: 0,
               light: { sun: [1.3, 0.86, 0.5], sunI: 1.3, hemi: [1.0, 0.82, 0.72], sky: [1.12, 0.84, 0.7] } },
    story:   { n: 'СКАЗКА', bloom: [0.2, 0.7, 0.9], fxaa: true,
               exposure: 1.0, contrast: -0.04, saturation: 1.08, lift: [0.05, 0.03, 0.07], gain: [0.04, 0.0, 0.05], vignette: 0.25, sharpen: 0,
               light: { sun: [1.05, 0.95, 1.0], sunI: 1.0, hemi: [1.02, 0.95, 1.06], sky: [1.08, 0.9, 1.05] } },
    crisp:   { n: 'ЧЁТКИЕ КУБИКИ', bloom: null, fxaa: false,
               exposure: 1.02, contrast: 0.30, saturation: 1.22, lift: [0.0, 0.0, 0.02], gain: [0.02, 0.02, 0.0], vignette: 0.18, sharpen: 0.35 },
  };
  const ORDER = ['meadow', 'golden', 'story', 'crisp', 'classic'];
  const GradeShader = {
    uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(960, 540) }, exposure: { value: 1 }, contrast: { value: 0 },
                saturation: { value: 1 }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3() }, vignette: { value: 0 }, sharpen: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 res; uniform float exposure, contrast, saturation, vignette, sharpen; uniform vec3 lift, gain;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        if (sharpen > 0.0) {                                   // нерезкое маскирование: чёткие грани кубиков
          vec2 px = 1.0 / res;
          vec3 n = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb
                 + texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
          c += (c - n * 0.25) * sharpen;
        }
        c = clamp(c * exposure, 0.0, 1.0);
        c = mix(c, c * c * (3.0 - 2.0 * c), contrast);         // мягкая S-кривая (отрицательное значение — «пастель»)
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, saturation);
        c += lift * (1.0 - l) * (1.0 - l) + gain * l * l;      // тонировка: тени к lift, света к gain
        float d = distance(vUv, vec2(0.5));
        c *= 1.0 - vignette * smoothstep(0.32, 0.85, d);
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }` };
  let composer = null, bloom = null, grade = null, fxaa = null, renderer = null, rig = null, scn = null, name = 'meadow', quality = 'high', w = 960, h = 540;
  const active = () => !!composer && name !== 'classic' && quality !== 'low';
  // rig: { sun, hemi, sky } — свет пресета накладывается только на время отрисовки кадра, настройки стилей не трогаются
  function init(r, scene, camera, lights) {
    renderer = r; rig = lights || null; scn = scene;
    try {
      composer = new THREE.EffectComposer(r);
      composer.addPass(new THREE.RenderPass(scene, camera));
      bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), 0.3, 0.5, 0.8); composer.addPass(bloom);
      grade = new THREE.ShaderPass(GradeShader); composer.addPass(grade);
      fxaa = new THREE.ShaderPass(THREE.FXAAShader); composer.addPass(fxaa);
    } catch (e) { composer = null; }                         // нет поддержки (старый WebGL): играем без пресетов
    apply();
  }
  function apply() {
    if (typeof document !== 'undefined') document.body.classList.toggle('post', active());
    if (!composer) return;
    const p = PRESETS[name] || PRESETS.meadow;
    if (!p.exposure) return;
    bloom.enabled = !!p.bloom; if (p.bloom) { bloom.strength = p.bloom[0]; bloom.radius = p.bloom[1]; bloom.threshold = p.bloom[2]; }
    const u = grade.uniforms;
    u.exposure.value = p.exposure; u.contrast.value = p.contrast; u.saturation.value = p.saturation; u.vignette.value = p.vignette; u.sharpen.value = p.sharpen;
    u.lift.value.set(...p.lift); u.gain.value.set(...p.gain);
    fxaa.enabled = p.fxaa;
    // последний включённый проход рисует на экран
    const passes = composer.passes.filter(x => x.enabled); composer.passes.forEach(x => { x.renderToScreen = false; }); passes[passes.length - 1].renderToScreen = true;
  }
  function resize(W, H) {
    w = W; h = H; if (!composer) return;
    composer.setSize(W, H); grade.uniforms.res.value.set(W, H);
    fxaa.material.uniforms.resolution.value.set(1 / W, 1 / H);
  }
  return {
    PRESETS, ORDER, init, resize,
    get name() { return name; }, get active() { return active(); }, get ok() { return !!composer; },
    set(n) { name = PRESETS[n] ? n : 'meadow'; apply(); },
    setQuality(q) { quality = q; apply(); },
    next() { return ORDER[(ORDER.indexOf(name) + 1) % ORDER.length]; },
    render(dt) {
      const L = (PRESETS[name] || {}).light;
      if (!L || !rig) return composer.render(dt);
      const keep = [rig.sun.color.clone(), rig.sun.intensity, rig.hemi.color.clone(), rig.sky.material.color.clone(), scn.fog.color.clone(), scn.background.clone()];
      const mul = (c, m) => c.setRGB(c.r * m[0], c.g * m[1], c.b * m[2]);
      mul(rig.sun.color, L.sun); rig.sun.intensity *= L.sunI; mul(rig.hemi.color, L.hemi); mul(rig.sky.material.color, L.sky); mul(scn.fog.color, L.sky); mul(scn.background, L.sky);
      composer.render(dt);
      rig.sun.color.copy(keep[0]); rig.sun.intensity = keep[1]; rig.hemi.color.copy(keep[2]); rig.sky.material.color.copy(keep[3]); scn.fog.color.copy(keep[4]); scn.background.copy(keep[5]);
    },
  };
})();
