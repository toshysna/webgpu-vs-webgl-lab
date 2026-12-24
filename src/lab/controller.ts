import { percentile, workload } from './comparison';
import { seedParticles } from '../engines/particles';
import { decode } from '../engines/model';
import type { Engine, Model } from '../engines/types';
import { WebGL2Engine } from '../engines/webgl/WebGL2Engine';
import { WebGPUEngine } from '../engines/webgpu/WebGPUEngine';
import { Software } from '../engines/software';
import { camera, frame } from './camera';
import { Metrics, integer, decimal, axis } from './metrics';

export function startLab(root: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLButtonElement>(s: string, where: ParentNode = root) =>
    where.querySelector<T>(s)!;
  const all = (s: string) => Array.from(root.querySelectorAll<HTMLButtonElement>(s));
  const input = (s: string) => $<HTMLInputElement>('#' + s),
    select = (s: string) => $<HTMLSelectElement>('#' + s);
  const press = (el: HTMLElement, on: boolean) => el.setAttribute('aria-pressed', String(on));
  const label = (el: HTMLElement, text: string) => {
    el.title = text;
    el.setAttribute('aria-label', text);
  };
  const views = Array.from(root.querySelectorAll<HTMLElement>('.view')).map((el, i) => ({
    el,
    i,
    api: i ? 'WebGPU' : 'WebGL2',
    canvas: $<HTMLCanvasElement>('.scene', el),
    axis: $<HTMLCanvasElement>('.axis', el),
    engine: null as Engine | null,
    cam: camera(),
    metrics: new Metrics(el),
    load: 0,
  }));
  type View = (typeof views)[number];
  let model: Model | undefined,
    name = '',
    slug = '',
    last = 0,
    mode = 0,
    focus = 0,
    solo = -1,
    sync = true,
    spin = true,
    speed = 1;
  let loadID = 0,
    noticeTimer = 0,
    animation = 0,
    dragging = false,
    alive = true;
  const active = () => views.filter((v) => !v.el.hidden && v.engine);
  const clear = () => {
    last = 0;
    $('#rate').textContent = '— FPS';
    $('#ft').textContent = '— ms';
    $('#difference').hidden = true;
    views.forEach((v) => v.metrics.clear());
  };
  const notice = (message: string, delay = 4500) => {
    clearTimeout(noticeTimer);
    const el = $('.notice');
    el.textContent = message;
    el.hidden = !message;
    if (message && delay) noticeTimer = window.setTimeout(() => (el.hidden = true), delay);
  };
  function resize() {
    const list = views.filter((v) => !v.el.hidden);
    const w = Math.min(...list.map((v) => v.canvas.clientWidth)),
      h = Math.min(...list.map((v) => v.canvas.clientHeight));
    if (!w || !h) return;
    let dpr = Number(select('dpr').value) || Math.min(2, window.devicePixelRatio || 1);
    dpr = Math.min(dpr, 4096 / Math.max(w, h));
    if (list.some((v) => v.engine?.backend === 'CPU')) dpr = Math.min(dpr, Math.sqrt(1250000 / (w * h)));
    $('#dpr-limit').hidden = dpr >= (Number(select('dpr').value) || window.devicePixelRatio || 1) - 0.001;
    const width = Math.max(1, Math.round(w * dpr)),
      height = Math.max(1, Math.round(h * dpr));
    for (const v of list) {
      if (v.canvas.width === width && v.canvas.height === height) continue;
      v.canvas.width = width;
      v.canvas.height = height;
      $('.resolution', v.el).textContent =
        width + ' × ' + height + '  ·  DPR ' + Number(dpr.toFixed(2)).toLocaleString('fr-FR');
      clear();
    }
  }
  function changeZoom(next: number) {
    const c = views[focus].cam;
    c.zoom = Math.min(4, Math.max(0.35, next));
    link();
  }
  function link() {
    if (sync) Object.assign(views[1 - focus].cam, views[focus].cam);
    $('#zoom').textContent = Math.round(views[focus].cam.zoom * 100) + ' %';
  }
  function reset(both = false) {
    phase = 0;
    const pose = camera();
    if (slug === 'trefoil') Object.assign(pose, { yaw: 0.21, pitch: 0.12, roll: -0.38 });
    if (slug === 'matrix') Object.assign(pose, { yaw: -0.52, pitch: 0.44 });
    if (slug === 'wave') Object.assign(pose, { pitch: 0.71 });
    if (slug === 'orbit') Object.assign(pose, { yaw: -0.35, pitch: 0.09 });
    views.forEach((v) => {
      if (sync || both || focus === v.i) Object.assign(v.cam, pose);
    });
    link();
  }
  function rotate() {
    spin = !spin;
    press($('#spin'), spin);
    label($('#spin'), (spin ? 'Suspendre' : 'Relancer') + ' la rotation (Espace)');
  }
  function interactions(v: View) {
    const el = v.canvas,
      c = v.cam;
    let x = 0,
      y = 0;
    el.onpointerdown = (e) => {
      focus = v.i;
      link();
      el.setPointerCapture(e.pointerId);
      dragging = true;
      x = e.clientX;
      y = e.clientY;
    };
    el.onlostpointercapture = () => (dragging = false);
    el.onpointermove = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - x,
        dy = e.clientY - y;
      x = e.clientX;
      y = e.clientY;
      if (e.shiftKey || e.buttons === 2) {
        c.x += dx / el.clientWidth;
        c.y += dy / el.clientHeight;
      } else {
        c.yaw += dx * 0.009;
        c.pitch += dy * 0.009;
      }
      link();
    };
    el.oncontextmenu = (e) => e.preventDefault();
    el.onwheel = (e) => {
      e.preventDefault();
      focus = v.i;
      changeZoom(c.zoom * Math.exp(-e.deltaY * 0.0011));
    };
    el.ondblclick = () => {
      focus = v.i;
      reset();
    };
    el.onfocus = () => {
      focus = v.i;
      link();
    };
    el.onkeydown = (e) => {
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        c.yaw += e.key === 'ArrowRight' ? 0.1 : e.key === 'ArrowLeft' ? -0.1 : 0;
        c.pitch += e.key === 'ArrowUp' ? -0.1 : e.key === 'ArrowDown' ? 0.1 : 0;
        link();
      }
    };
  }
  function upload(v: View) {
    if (!model || !v.engine) return;
    const t = performance.now();
    v.engine.load(model);
    v.load = performance.now() - t;
  }
  function fallback(v: View, reason: string) {
    if (!alive || v.engine?.backend === 'CPU') return;
    v.engine?.dispose();
    const canvas = v.canvas.cloneNode(false) as HTMLCanvasElement;
    v.canvas.replaceWith(canvas);
    v.canvas = canvas;
    interactions(v);
    v.engine = new Software(canvas);
    if (sync) Object.assign(v.cam, views[1 - v.i].cam);
    upload(v);
    const badge = $('.state', v.el);
    badge.classList.remove('live');
    badge.textContent = 'Aperçu CPU';
    badge.title = reason + ' Rendu logiciel, hors benchmark ' + v.api + '.';
    $('#preview-note').hidden = false;
    if (v.i) {
      input('bundle').disabled = true;
      input('bundle').checked = false;
      $('#bundle-label').title = 'Render Bundle indisponible en aperçu CPU. WebGPU natif requis.';
    }
    resize();
    clear();
    configureParticles();
  }
  async function init(v: View) {
    try {
      const canvas = v.canvas;
      if (v.i) v.engine = await WebGPUEngine.create(canvas, (msg) => fallback(v, msg));
      else {
        v.engine = new WebGL2Engine(canvas);
        canvas.addEventListener('webglcontextlost', () => fallback(v, 'Contexte WebGL2 perdu.'));
      }
      if (!alive) {
        v.engine.dispose();
        return;
      }
      if (sync) Object.assign(v.cam, views[1 - v.i].cam);
      interactions(v);
      upload(v);
      const badge = $('.state', v.el);
      badge.textContent = 'Actif';
      badge.classList.add('live');
      badge.title = 'Rendu natif ' + v.api;
      if (v.i) {
        input('bundle').checked = true;
        input('bundle').disabled = false;
      }
      resize();
      clear();
      configureParticles();
    } catch (error) {
      console.warn(v.api, error);
      fallback(v, (error as Error).message);
    }
  }
  async function load(source: File | string, title: string) {
    const token = ++loadID;
    const timer = setTimeout(() => {
      if (token === loadID) notice('Chargement du modèle…', 0);
    }, 350);
    try {
      let bytes: ArrayBuffer;
      if (typeof source === 'string') {
        const res = await fetch(root.dataset.path + source + '.glb');
        if (!res.ok) throw Error('Modèle de test introuvable.');
        bytes = await res.arrayBuffer();
      } else {
        if (!/\.glb$/i.test(source.name) || source.size > 256 * 1024 * 1024)
          throw Error('Choisis un fichier .glb de 256 Mo maximum.');
        bytes = await source.arrayBuffer();
      }
      const m = await decode(bytes);
      if (token !== loadID || !alive) return;
      model = m;
      name = title;
      slug = typeof source === 'string' ? source : '';
      for (const v of views) {
        try {
          upload(v);
        } catch (err) {
          fallback(v, (err as Error).message);
        }
      }
      $('#choose span').textContent = title;
      $('#choose').title = title;
      press($('#many'), slug === 'matrix');
      all('[data-slug]').forEach((b) => press(b, b.dataset.slug === slug));
      reset(true);
      clear();
      notice('');
    } catch (err) {
      if (token === loadID)
        notice(
          err instanceof Error && err.constructor === Error
            ? err.message
            : 'Lecture impossible. Vérifie que le GLB est autonome et non compressé.',
        );
    } finally {
      clearTimeout(timer);
    }
  }
  const menus = [
    ['#choose', '#library'],
    ['#settings', '#options'],
  ];
  function menu(next = '') {
    for (const [id, panel] of menus) {
      const open = id === next && $(panel).hidden;
      $(panel).hidden = !open;
      $(id).setAttribute('aria-expanded', String(open));
    }
  }
  for (const [id] of menus) $(id).onclick = () => menu(id);
  $('#options .heading button').onclick = () => menu();
  root.addEventListener('pointerdown', (e) => {
    if (!(e.target as Element).closest('.popover,#settings,#choose')) menu();
  });
  all('[data-slug]').forEach(
    (b) =>
      (b.onclick = () => {
        menu();
        load(b.dataset.slug!, b.dataset.name!);
      }),
  );
  $('#import').onclick = () => input('file').click();
  input('file').onchange = () => {
    const file = input('file').files?.[0];
    if (file) load(file, file.name);
    input('file').value = '';
  };
  root.ondragover = (e) => {
    e.preventDefault();
    $('.drop').hidden = false;
  };
  root.ondragleave = (e) => {
    if (!root.contains(e.relatedTarget as Node)) $('.drop').hidden = true;
  };
  root.ondrop = (e) => {
    e.preventDefault();
    $('.drop').hidden = true;
    menu();
    const f = e.dataTransfer?.files[0];
    if (f) load(f, f.name);
  };
  all('[data-mode]').forEach(
    (b) =>
      (b.onclick = () => {
        mode = Number(b.dataset.mode);
        all('[data-mode]').forEach((item) => press(item, b === item));
        clear();
      }),
  );
  input('speed').oninput = () => {
    speed = Number(input('speed').value);
    $('#tempo').textContent = speed.toLocaleString('fr-FR') + '×';
  };
  select('dpr').onchange = resize;
  input('metrics').onchange = () => root.classList.toggle('no-metrics', !input('metrics').checked);
  input('grid').onchange = () => root.classList.toggle('no-grid', !input('grid').checked);
  input('bundle').onchange = () => {
    showPaths();
    clear();
  };
  $('#many').onclick = () =>
    load(slug === 'matrix' ? 'trefoil' : 'matrix', slug === 'matrix' ? 'Nœud torique' : 'Matrice 5 × 5 × 5');
  $('#link').onclick = () => {
    sync = !sync;
    clear();
    press($('#link'), sync);
    link();
    label($('#link'), sync ? 'Dissocier les caméras' : 'Synchroniser les caméras');
  };
  $('#spin').onclick = rotate;
  $('#minus').onclick = () => changeZoom(views[focus].cam.zoom - 0.1);
  $('#plus').onclick = () => changeZoom(views[focus].cam.zoom + 0.1);
  $('#zoom').onclick = () => changeZoom(1);
  $('#reset').onclick = () => reset();
  function expand(i: number) {
    solo = solo === i ? -1 : i;
    focus = i;
    root.classList.toggle('solo', solo !== -1);
    for (const v of views) {
      v.el.hidden = solo !== -1 && v.i !== i;
      const b = $('.expand-view', v.el);
      press(b, solo === v.i);
      label(b, solo === v.i ? 'Rétablir les deux vues' : 'Agrandir ' + v.api);
    }
    link();
    resize();
    clear();
    configureParticles();
  }
  views.forEach((v) => ($('.expand-view', v.el).onclick = () => expand(v.i)));
  function fullUI() {
    const enabled = !!document.fullscreenElement || root.classList.contains('theatre');
    press($('#full'), enabled);
    label($('#full'), enabled ? 'Quitter le plein écran' : 'Plein écran');
    resize();
  }
  $('#full').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (root.classList.contains('theatre')) root.classList.remove('theatre');
    else
      try {
        await root.requestFullscreen();
      } catch {
        root.classList.add('theatre');
      }
    fullUI();
  };
  document.addEventListener('fullscreenchange', fullUI);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('#options').hidden || !$('#library').hidden) menu();
      else if (root.classList.contains('theatre')) {
        root.classList.remove('theatre');
        fullUI();
      } else if (solo !== -1) expand(solo);
    }
    if (e.code === 'Space' && !(e.target as Element).closest('button,input,select,summary')) {
      e.preventDefault();
      rotate();
    }
  });
  $<HTMLDetailsElement>('#details').ontoggle = () => details();
  $('#export').onclick = () => {
    const rows = [
      'view,backend,mode,width,height,bundle,particles,physics,raf_ms,frame_ms,cpu_ms,primitives,triangles,draw_commands_cpu,dynamic_bytes',
    ];
    for (const v of active())
      for (const row of v.metrics.rows)
        rows.push(
          [
            v.api,
            v.engine!.backend,
            ['pbr', 'solid', 'wireframe'][mode],
            v.canvas.width,
            v.canvas.height,
            Number(v.engine?.backend === 'WebGPU' && input('bundle').checked),
            particleCount,
            physics,
            ...row,
          ].join(','),
        );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' }));
    a.download = 'dual-canvas-' + name.replace(/[^\w-]/g, '-') + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  function details() {
    if (!model || $('#options').hidden || !$<HTMLDetailsElement>('#details').open) return;
    const lines = [
      integer(model.vertices) +
        ' sommets · ' +
        integer(model.parts.length) +
        (model.parts.length === 1 ? ' primitive' : ' primitives'),
      'Données du modèle ≈ ' + decimal(model.bytes / 1048576) + ' Mio',
      $('#rate').textContent + ' · ' + $('#ft').textContent + ' par image',
    ];
    for (const v of active()) {
      const arr = v.metrics.history;
      lines.push(
        '',
        v.api + (v.engine!.backend === 'CPU' ? ' (aperçu CPU)' : ''),
        'P95 des images · ' + decimal(percentile(arr, 0.95)) + ' ms',
        'Triangles · ' + integer(mode === 2 ? 0 : model.triangles),
        'Dessins · ' + integer(model.parts.length + Number(particleCount > 0)),
        'Triangles/s · ' + integer(mode === 2 ? 0 : v.metrics.fps * model.triangles),
        'Préparation du modèle · ' + decimal(v.load) + ' ms',
      );
      if (v.engine?.pipelineMs != null) {
        const bytes = model.parts.reduce(
          (n, p) => n + p.indices.byteLength + p.data.byteLength + (p.edges?.byteLength ?? 0) + 160,
          0,
        );
        lines.push(
          'Buffers du modèle · ' + decimal(bytes / 1048576) + ' Mio',
          'Création pipeline (CPU) · ' + decimal(v.engine.pipelineMs) + ' ms',
        );
        if (v.i && input('bundle').checked) lines.push('1 exécution du bundle par image');
      }
    }
    $('.measurements').textContent = lines.join('\n');
  }
  let particleCount = 0,
    physics = 1,
    elapsed = 0;
  let seed = new Float32Array(0);
  const preferred = [20000, 1000];
  const count = select('count');
  const enabled = input('particles');
  enabled.checked = false;
  function showPaths() {
    for (const v of views) {
      const path = $('.execution', v.el);
      const gpu = v.engine?.backend === 'WebGPU';
      const parts = [];
      if (particleCount) parts.push(gpu ? 'Compute shader' : 'Simulation CPU');
      if (gpu && input('bundle').checked) parts.push('Render Bundle');
      path.textContent = parts.join(' · ');
      path.hidden = !parts.length;
    }
  }
  function configureParticles() {
    const gpuOnly = solo === 1 && views[1].engine?.backend === 'WebGPU';
    const max = physics ? (gpuOnly ? 5000 : 1000) : gpuOnly ? 1000000 : 20000;
    for (const opt of count.options) opt.disabled = Number(opt.value) > max;
    count.value = String(Math.min(max, preferred[physics]));
    count.title = physics
      ? 'N-corps · ' + integer(max) + ' particules maximum'
      : 'Explosion · jusqu’à 1 million en WebGPU seul';
    particleCount = enabled.checked ? Number(count.value) : 0;
    all('[data-physics]').forEach((b) => press(b, enabled.checked && Number(b.dataset.physics) === physics));
    $('#restart').disabled = !particleCount;
    input('bundle').disabled = views[1].engine?.backend !== 'WebGPU' || solo === 0;
    seed = seedParticles(particleCount, physics);
    elapsed = 0;
    for (const v of views) v.engine?.simulate?.(v.el.hidden ? new Float32Array() : seed, physics);
    showPaths();
    clear();
  }
  enabled.onchange = configureParticles;
  for (const button of all('[data-physics]'))
    button.onclick = () => {
      physics = Number(button.dataset.physics);
      enabled.checked = true;
      configureParticles();
    };
  count.onchange = () => {
    preferred[physics] = Number(count.value);
    enabled.checked = true;
    configureParticles();
  };
  $('#restart').onclick = configureParticles;
  function compare(list: View[]) {
    const first = list[0]?.metrics;
    if (!first?.ready) return;
    const max = Math.max(0.1, ...list.map((v) => percentile(v.metrics.costs, 0.98))) * 1.12;
    for (const v of list) {
      v.metrics.chart(max);
      v.metrics.ready = false;
    }
    $('#rate').textContent = integer(first.fps) + ' FPS';
    $('#ft').textContent = decimal(first.ms) + ' ms';
    const diff = $('#difference');
    const native = list.length === 2 && list.every((v) => v.engine?.backend === v.api);
    diff.hidden = !native || !sync || first.costs.length < 10;
    if (!diff.hidden) {
      const delta = views[0].metrics.cost - views[1].metrics.cost;
      diff.textContent =
        Math.abs(delta) < 0.01
          ? 'Écart CPU < 0,01 ms'
          : (delta > 0 ? 'WebGPU' : 'WebGL2') + ' · −' + decimal(Math.abs(delta)) + ' ms CPU';
      if (model && ((particleCount && !physics) || (model.parts.length > 1 && input('bundle').checked))) {
        const gl = workload('WebGL2', model.parts.length, particleCount, false);
        const gpu = workload('WebGPU', model.parts.length, particleCount, input('bundle').checked);
        const info = document.createElement('span');
        info.textContent =
          particleCount && !physics
            ? 'CPU → GPU · ' +
              (gl.bytes! / gpu.bytes!).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) +
              '× en WebGL2'
            : 'Commandes · ' + gl.commands + ' GL / ' + gpu.commands + ' GPU';
        diff.append(info);
      }
      diff.title =
        'Écart de coût CPU moyen sur la dernière fenêtre, hors temps GPU. Le rapport CPU → GPU compare les octets dynamiques par image de WebGL2 à ceux de WebGPU, hors initialisation.';
    }
  }
  const observer = new ResizeObserver(resize);
  views.forEach((v) => observer.observe(v.canvas.parentElement!));
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => (last = 0));
  window.addEventListener('pagehide', (e) => {
    if (e.persisted) return;
    alive = false;
    cancelAnimationFrame(animation);
    observer.disconnect();
    views.forEach((v) => v.engine?.dispose());
  });
  let stamp = 0,
    step = 0,
    phase = 0;
  function tick(now: number) {
    animation = requestAnimationFrame(tick);
    if (!model || document.hidden) return;
    const dt = last ? now - last : 0;
    last = now;
    if (particleCount && physics === 0 && (elapsed += Math.min(dt, 50)) > 2100) {
      elapsed = 0;
      for (const v of active()) v.engine?.simulate?.(seed, 0);
    }
    const list = active();
    if (step++ % 2) list.reverse();
    const delta = spin && !dragging ? Math.min(dt, 160) * 0.00032 * speed : 0;
    phase += delta;
    for (const v of list) {
      if (slug === 'trefoil') {
        v.cam.roll += delta * 0.61;
        v.cam.yaw += Math.cos(phase) * delta * 0.29;
      } else v.cam.yaw += delta;
      const f = frame(
        v.cam,
        v.canvas.width,
        v.canvas.height,
        mode,
        input('bundle').checked,
        Math.min(dt, 50) / 1000,
      );
      const t = performance.now();
      try {
        v.engine!.draw(f);
      } catch (err) {
        fallback(v, (err as Error).message);
        continue;
      }
      const cpu = performance.now() - t;
      v.metrics.add(now, dt, cpu, model, mode, v.engine!.backend, particleCount, f.bundle);
      axis(v.axis, f);
    }
    compare(list);
    if (sync && list.length === 1) Object.assign(views[1 - list[0].i].cam, list[0].cam);
    if (now - stamp > 500) {
      details();
      stamp = now;
    }
  }
  resize();
  views.forEach(init);
  load('trefoil', 'Nœud torique');
  tick(performance.now());
}
