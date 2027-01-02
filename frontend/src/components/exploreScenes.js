import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function buildScene(mode, canvas, R) {
  const output = canvas.getContext('2d')
  let extras = () => {}
  const S = new T.Scene(),
    C = new T.OrthographicCamera(-6, 6, 5, -5, 0.1, 100),
    root = new T.Group()
  S.add(root)
  C.position.set(0, mode === 'globe' ? 3 : 13, 22)
  C.lookAt(0, 0, 0)
  S.add(new T.HemisphereLight(0xc2eeff, 0x435aab, 1.65))
  for (let [x, y, z, c, v] of [
    [6, 12, 4, 0xdaffff, 2.15],
    [-8, 5, -7, 0x77ccff, 3],
    [0, 3, 9, 0x829afa, 1],
  ]) {
    const l = new T.DirectionalLight(c, v)
    l.position.set(x, y, z)
    S.add(l)
  }
  const cyan = '#62faff',
    teal = '#1dbad6',
    purple = '#b390ff',
    ice = '#dafdff',
    navy = '#12334e',
    dark = '#081d34'
  const P = (...p) => new T.Vector3(...p),
    pi = Math.PI,
    cos = Math.cos,
    sin = Math.sin
  let seed = 137
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let batch = {},
    moving = [],
    targets = [],
    layers = []
  const put = (g, m, parent = root) => {
    const mesh = new T.Mesh(g, m)
    parent.add(mesh)
    return mesh
  }
  function box(x, y, z, w, h, d, color, lit = false) {
    const key = color + lit
    if (!batch[key])
      batch[key] = {
        g: [],
        m: lit
          ? new T.MeshBasicMaterial({ color })
          : new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.25 }),
      }
    batch[key].g.push(new T.BoxGeometry(w, h, d).translate(x, y, z))
  }
  function flush(parent = root) {
    for (const { g, m } of Object.values(batch)) {
      put(mergeGeometries(g), m, parent)
      g.forEach((x) => x.dispose())
    }
    batch = {}
  }
  function line(pts, color = cyan, opacity = 1, parent = root) {
    const l = new T.Line(
      new T.BufferGeometry().setFromPoints(pts),
      new T.LineBasicMaterial({ color, opacity, transparent: true, depthWrite: false }),
    )
    parent.add(l)
    return l
  }
  const ring = (x, y, z, r, c, o = 1, parent = root) =>
    line(
      Array.from({ length: 121 }, (_, i) =>
        P(x + r * cos((i * pi) / 60), y, z + r * sin((i * pi) / 60)),
      ),
      c,
      o,
      parent,
    )
  const img = document.createElement('canvas')
  img.width = img.height = 128
  const ctx = img.getContext('2d'),
    gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (let [f, a] of [
    [0, 1],
    [0.08, 0.96],
    [0.19, 0.45],
    [0.44, 0.12],
    [1, 0],
  ])
    gr.addColorStop(f, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = gr
  ctx.fillRect(0, 0, 128, 128)
  const tex = new T.CanvasTexture(img)
  function light(p, c = cyan, s = 1, parent = root) {
    const a = new T.Sprite(
      new T.SpriteMaterial({
        map: tex,
        color: c,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    a.position.copy(p)
    a.scale.setScalar(s)
    parent.add(a)
    return a
  }
  function route(a, b, h, c = cyan, parent = root) {
    const mid = a.clone().lerp(b, 0.5)
    mid.y += h
    const path = new T.QuadraticBezierCurve3(a, mid, b)
    line(path.getPoints(60), c, 0.68, parent)
    moving.push([light(a, c, 0.75, parent), path, rand()])
  }
  function beacon(p, c = cyan, parent = root) {
    const l = light(p, c, 1.2, parent)
    targets.push(l)
    const node = put(
      new T.SphereGeometry(0.075, 12, 10),
      new T.MeshBasicMaterial({ color: ice }),
      parent,
    )
    node.position.copy(p)
  }
  if (mode === 'campus') {
    for (const [y, w, h, c] of [
      [-2.08, 7.35, 0.25, dark],
      [-1.92, 7.43, 0.06, teal],
      [-1.72, 7.55, 0.34, navy],
      [-1.52, 7.6, 0.06, '#326079'],
    ])
      box(0, y, 0, w, h, w, c, c === teal)
    for (let j of [-1, 1]) {
      box(0, -1.47, j * 2.82, 7.5, 0.04, 0.83, dark)
      box(j * 2.98, -1.47, 0, 0.73, 0.04, 7.5, dark)
      for (let k = -3.5; k < 3.6; k += 0.45) {
        box(k, -1.44, j * 2.82, 0.2, 0.01, 0.028, ice)
        box(j * 2.98, -1.44, k, 0.028, 0.01, 0.2, ice)
      }
    }
    function tower(x, z, w, d, n) {
      const y = -1.43 + n * 0.54
      box(x, -1.43 + n * 0.27, z, w, n * 0.54, d, '#42859c')
      for (let k = 0; k < n; k++) {
        let a = -1.43 + 0.54 * k
        box(x, a + 0.055, z, w + 0.12, 0.11, d + 0.12, '#b7dfec')
        for (let side of [-1, 1]) {
          for (let i = -w / 2 + 0.19; i < w / 2 - 0.08; i += 0.34)
            box(
              x + i,
              a + 0.31,
              z + side * (d / 2 + 0.015),
              0.25,
              0.29,
              0.035,
              rand() > 0.6 ? cyan : '#104265',
              true,
            )
          for (let i = -d / 2 + 0.19; i < d / 2 - 0.08; i += 0.34)
            box(
              x + side * (w / 2 + 0.015),
              a + 0.31,
              z + i,
              0.035,
              0.29,
              0.25,
              rand() > 0.51 ? '#acf5ff' : '#1b547b',
              true,
            )
        }
      }
      box(x, y, z, w + 0.15, 0.16, d + 0.15, '#cbecf2')
      box(x, y + 0.1, z, w - 0.21, 0.055, d - 0.22, '#346381')
      return y
    }
    const top = tower(-0.45, -0.55, 2.65, 1.85, 8)
    tower(1.62, -0.15, 1.32, 2.9, 5)
    tower(-1.62, 0.86, 1.35, 1.6, 4)
    tower(0.15, 1.1, 1.95, 1.1, 2)
    box(-0.45, 1.02, 0.45, 1.05, 3.99, 0.2, '#0d4a6b')
    for (let [w, h] of [
      [0.66, 0.21],
      [0.21, 0.66],
    ])
      box(-0.45, 2.46, 0.57, w, h, 0.06, ice, true)
    light(P(-0.45, 2.46, 0.65), cyan, 1.8)
    ring(-0.48, top + 0.14, -0.53, 0.72, ice)
    for (let x of [-0.67, -0.29]) box(x, top + 0.145, -0.53, 0.1, 0.02, 0.65, ice, true)
    box(-0.48, top + 0.145, -0.53, 0.45, 0.02, 0.09, ice, true)
    box(0.12, -0.81, 1.98, 1.8, 0.1, 0.81, cyan, true)
    for (let x of [-0.6, 0.82]) box(x, -1.12, 2.28, 0.07, 0.69, 0.07, ice)
    for (let i = 0; i < 7; i++) box(i * 0.14 - 0.3, -1.41, 2.83, 0.076, 0.01, 0.65, ice)
    for (let i = 0; i < 18; i++) {
      const x = i % 2 ? 3.55 : -3.55,
        z = (i % 9) * 0.78 - 3.1
      const tree = put(
        new T.ConeGeometry(0.18, 0.55 + rand() * 0.4, 6),
        new T.MeshStandardMaterial({ color: '#1da69c' }),
      )
      tree.position.set(x, -1.16, z)
    }
    for (let x of [-1.95, 1.65]) {
      box(x, -1.24, 2.86, 0.77, 0.34, 0.37, ice)
      box(x + 0.2, -1.13, 2.86, 0.21, 0.16, 0.38, dark)
      box(x - 0.15, -1.04, 2.86, 0.15, 0.08, 0.3, '#ff786e', true)
    }
    for (const [i, p] of [
      [0, [-1.75, 3.13, -1.4]],
      [1, [2.22, 1.39, 1.24]],
      [2, [-2.26, 0.86, 1.6]],
      [3, [-3, -1.27, -3]],
      [4, [3, -1.27, 2.83]],
      [5, [-3, -1.27, 2.83]],
    ])
      beacon(P(...p))
    route(P(-3, -1.32, 2.8), P(-1.8, 3.11, -1.4), 2.65)
    route(P(2.22, 1.39, 1.24), P(3, -1.27, -2.83), 3)
    flush()
  } else if (mode === 'globe') {
    const pos = [],
      cols = [],
      pts = []
    const sphere = put(new T.SphereGeometry(3.56, 80, 60), new T.MeshBasicMaterial({ color: '#041423' }))
    for (let i = 0; i < 23500; i++) {
      const y = 1 - (2 * i) / 23500,
        a = i * 2.39996323,
        r = Math.sqrt(1 - y * y),
        x = r * cos(a),
        z = r * sin(a)
      const n = sin(7 * x + sin(6 * z)) + cos(y * 10 + sin(9 * x)) + sin(9 * z + 3 * y) + rand() * 0.5
      if (n < 0.4 && rand() > 0.21) continue
      pos.push(x * 3.6, y * 3.6, z * 3.6)
      cols.push(
        ...new T.Color(n > 0.4 ? cyan : teal)
          .multiplyScalar((n > 0.4 ? 0.27 : 0.08) + rand() * 0.55)
          .toArray(),
      )
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
    root.add(
      new T.Points(
        geo,
        new T.PointsMaterial({ vertexColors: true, size: 2.05, sizeAttenuation: false }),
      ),
    )
    for (let j = 0; j < 3; j++) {
      const o = ring(0, 0, 0, 4.3 + j * 0.4, j === 1 ? purple : cyan, 0.47)
      o.rotation.x = 0.22 + j * 0.2
      o.rotation.z = -0.35 + j * 0.42
    }
    for (let i = 0; i < 16; i++) {
      let a = i * 2.4,
        y = 0.83 * sin(i * 13.7),
        r = Math.sqrt(1 - y * y)
      let p = P(r * sin(a), y, r * cos(a)).multiplyScalar(3.66)
      pts.push(p)
      beacon(p, i % 3 ? cyan : purple)
    }
    pts.forEach((p, i) => {
      const q = pts[(i + 3) % 16],
        v = Array.from({ length: 71 }, (_, j) =>
          p
            .clone()
            .lerp(q, j / 70)
            .normalize()
            .multiplyScalar(3.65 + Math.sin((j * pi) / 70) * (0.52 + 0.65 * randHeight(i))),
        )
      function randHeight(i) {
        return 0.5 + 0.5 * cos(i)
      }
      line(v, i % 3 ? cyan : purple, 0.77)
      moving.push([light(p, ice, 0.72), new T.CatmullRomCurve3(v), rand()])
    })
    for (let i = 0; i < 200; i++) {
      let p = P(rand() - 0.5, rand() - 0.5, rand() - 0.5)
        .normalize()
        .multiplyScalar(4 + rand() * 1.4)
      light(p, teal, 0.09 + rand() * 0.14)
    }
  } else if (mode === 'layers') {
    for (let j = 0; j < 3; j++) {
      const g = new T.Group()
      root.add(g)
      layers.push(g)
      g.position.y = (j - 1) * 2.18
      const c = [purple, teal, cyan][j]
      put(
        new T.BoxGeometry(6.25, 0.105, 5.6),
        new T.MeshBasicMaterial({
          color: ['#4e30ca', '#0076b8', '#0586a3'][j],
          transparent: true,
          opacity: 0.29,
          depthWrite: false,
        }),
        g,
      )
      line(
        [P(-3.13, 0, -2.8), P(3.13, 0, -2.8), P(3.13, 0, 2.8), P(-3.13, 0, 2.8), P(-3.13, 0, -2.8)],
        c,
        1,
        g,
      )
      for (let n = -5; n <= 5; n++) {
        line([P(n * 0.53, 0, -2.8), P(n * 0.53, 0, 2.8)], c, 0.17, g)
        line([P(-3.13, 0, n * 0.5), P(3.13, 0, n * 0.5)], c, 0.17, g)
      }
      for (let x of [-3.13, 3.13])
        for (let z of [-2.8, 2.8]) {
          light(P(x, 0, z), c, 0.7, g)
          if (j === 1) line([P(x, -2.18, z), P(x, 2.18, z)], c, 0.38, g)
        }
      if (j === 0)
        for (let n = 0; n < 28; n++) {
          const r = 0.25 + n * 0.073
          line(
            Array.from({ length: 101 }, (_, i) => {
              let a = i * 0.06283,
                b = r * (1 + 0.16 * cos(a * 4 + r) + 0.12 * sin(a * 3))
              return P(b * 1.17 * cos(a), 0.07, b * sin(a))
            }),
            purple,
            0.68,
            g,
          )
        }
      if (j === 1) {
        for (let x = -4; x <= 4; x++)
          for (let z = -3; z <= 3; z++) {
            const h = 0.12 + rand() ** 2 * 1.18
            box(x * 0.6, h / 2, z * 0.61, 0.32, h, 0.32, '#196c9b')
            box(x * 0.6, h, z * 0.61, 0.33, 0.04, 0.33, h > 1 ? purple : cyan, true)
          }
        flush(g)
      }
      if (j === 2) {
        const hubs = [
          [-2, -1],
          [-1.8, 1.55],
          [0, 0],
          [1.9, 1.1],
          [1.77, -1.7],
          [0.3, -2],
        ].map(([x, z]) => P(x, 0.16, z))
        hubs.forEach((p, i) => {
          beacon(p, cyan, g)
          ring(p.x, 0.13, p.z, 0.28, cyan, 1, g)
          if (i !== 2) route(p, hubs[2], 1.1, cyan, g)
        })
      }
    }
  }
  if (mode === 'bars') {
    const bars = []
    for (let i = 0; i < 7; i++) {
      const x = i - 3,
        h = [2.1, 3.9, 3.2, 5.5, 3.8, 6.3, 5.2][i]
      const g = new T.Group()
      root.add(g)
      g.position.set(x, -2.7, 0)
      box(0, h / 2, 0, 0.73, h, 1.5, i % 2 ? '#00b9bd' : '#267bc1')
      for (let j = 0.1; j < h; j += 0.42) box(0, j, 0, 0.74, 0.028, 1.51, navy)
      box(0, h, 0, 0.75, 0.08, 1.55, cyan, true)
      flush(g)
      bars.push(g)
    }
    box(0, -2.9, 0, 8, 0.4, 3.4, navy)
    box(0, -3.14, 0, 7.95, 0.05, 3.36, cyan, true)
    flush()
    const points = [
      [-3, -1.5],
      [-2, 0.5],
      [-1, -0.3],
      [0, 1.5],
      [1, 0.5],
      [2, 2.1],
      [3, 1.3],
    ].map(([x, y]) => P(x, y, 1.54))
    line(points, ice)
    points.forEach((p) => beacon(p))
    extras = (t) => bars.forEach((g, i) => (g.scale.y = 0.93 + 0.07 * sin(t * 2 + i)))
  }
  if (mode === 'ripple') {
    const bands = []
    for (let j = 0; j < 24; j++) {
      const r = 0.2 + j * 0.18
      const path = Array.from({ length: 121 }, (_, i) =>
        P(r * cos((i * pi) / 60), 0, r * sin((i * pi) / 60)),
      )
      bands.push(line(path, j < 9 ? '#ff8c69' : cyan, 0.88 - j * 0.023))
    }
    for (let i = 0; i < 7; i++) {
      const x = i ? 3.35 * cos((i * pi) / 3) : 0,
        z = i ? 3.35 * sin((i * pi) / 3) : 0
      const h = i ? 1.32 : 2.8,
        c = i ? cyan : '#ff8165'
      box(x, h / 2, z, 0.73, h, 0.73, i ? navy : '#932d39')
      for (let y = 0.24; y < h; y += 0.37) box(x, y, z, 0.76, 0.04, 0.76, c, true)
      box(x, h, z, 0.8, 0.09, 0.8, c, true)
      beacon(P(x, h + 0.11, z), c)
      if (i) route(P(0, 2.9, 0), P(x, h, z), 1.55, '#ff987c')
    }
    flush()
    extras = (t) => bands.forEach((g, i) => (g.position.y = 0.53 * cos(i * 0.52 - t * 2.6) - 0.35))
  }
  if (mode === 'packages') {
    const packages = []
    for (const x of [-2.6, 2.6]) {
      box(x, -1.45, 0, 3.1, 0.4, 4, navy)
      box(x, -1.68, 0, 3.13, 0.065, 4.03, teal, true)
      for (let i = 0; i < 4; i++) {
        const z = i % 2 ? 1 : -1,
          h = i < 2 ? -0.55 : 0.95
        box(x, h, z, 1.9, 1.35, 1.72, i % 2 ? '#286482' : '#236178')
        box(x, h + 0.7, z, 2, 0.1, 1.8, cyan, true)
        for (const [w, y] of [
          [0.66, 0.2],
          [0.2, 0.66],
        ])
          box(x, h, z + 0.87, w, y, 0.06, ice, true)
      }
    }
    flush()
    for (let i = 0; i < 2; i++) {
      const path = new T.QuadraticBezierCurve3(
        P(-2.6, 1.9, i ? 1 : -1),
        P(0, 5, i ? 1 : -1),
        P(2.6, 1.9, i ? 1 : -1),
      )
      line(path.getPoints(56), cyan, 0.84)
      const g = new T.Group()
      root.add(g)
      box(0, 0, 0, 0.68, 0.68, 0.68, '#a283ff')
      box(0, 0, 0, 0.18, 0.7, 0.7, ice, true)
      flush(g)
      packages.push([path, g])
    }
    extras = (t) =>
      packages.forEach(([path, g], i) => g.position.copy(path.getPoint((0.5 + i * 0.33 + t * 0.2) % 1)))
  }
  const s = mode === 'globe' ? 5.38 : mode === 'ripple' ? 4.7 : 4.96
  C.top = s
  C.bottom = -s
  C.right = (s * 780) / 560
  C.left = -C.right
  C.updateProjectionMatrix()
  return {
    dispose() {
      S.traverse((obj) => {
        obj.geometry?.dispose()
        obj.material?.dispose()
      })
      tex.dispose()
    },
    draw(t) {
      root.rotation.y =
        mode === 'globe'
          ? t * 0.16
          : (mode === 'bars' || mode === 'packages' ? -0.38 : -0.61) + sin(t * 0.7) * 0.18
      root.position.y = (mode === 'campus' ? -0.16 : mode === 'layers' ? -0.3 : 0) + sin(t * 1.5) * 0.075
      moving.forEach(([l, path, f]) => l.position.copy(path.getPoint((t * 0.28 + f) % 1)))
      targets.forEach((a, i) => a.scale.setScalar(1.1 + sin(t * 2 + i) * 0.3))
      layers.forEach((g, j) => (g.position.y = (j - 1) * (2.18 + 0.13 * sin(t * 1.4))))
      extras(t)
      R.render(S, C)
      output.clearRect(0, 0, 780, 560)
      output.drawImage(R.domElement, 0, 0)
    },
  }
}

// One WebGL context draws each thumbnail once, then updates only the selected card.
export function mountScenes(track) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) return null
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setSize(780, 560, false)
  const cards = Array.from(track.querySelectorAll('canvas'))
  const scenes = new Map()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let frame,
    index = 0,
    last = 0,
    elapsed = 0
  function render(i) {
    const card = cards[i]
    if (!scenes.has(i)) scenes.set(i, buildScene(card.dataset.scene, card, renderer))
    scenes.get(i).draw(i === index ? elapsed : 0)
    card.classList.add('ready')
  }
  function tick(now) {
    if (now - last >= 40) {
      elapsed += Math.min(0.07, (now - last) / 1000)
      last = now
      render(index)
    }
    if (elapsed < 4.8 && !reduced.matches && !document.hidden) frame = requestAnimationFrame(tick)
  }
  function activate(i) {
    index = i
    elapsed = 0
    cancelAnimationFrame(frame)
    render(index)
    if (!reduced.matches) frame = requestAnimationFrame(tick)
  }
  function resume() {
    activate(index)
  }
  reduced.addEventListener('change', resume)
  document.addEventListener('visibilitychange', resume)
  cards.forEach((_, i) => render(i))
  return {
    activate,
    dispose() {
      cancelAnimationFrame(frame)
      reduced.removeEventListener('change', resume)
      document.removeEventListener('visibilitychange', resume)
      scenes.forEach((scene) => scene.dispose())
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
