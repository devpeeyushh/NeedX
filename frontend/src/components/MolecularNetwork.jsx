import { useEffect, useRef } from 'react'

// Seeded clusters keep the open center clear as the viewport changes.
function makeAtoms() {
  let seed = 35
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const atoms = []
  for (const [u, v, n, r] of [
    [0.03, 0.42, 17, 0.25],
    [0.12, 0.83, 13, 0.19],
    [0.64, 0.03, 15, 0.2],
    [0.92, 0.22, 23, 0.23],
    [0.96, 0.82, 19, 0.24],
    [0.45, 1.05, 9, 0.19],
  ]) {
    for (let i = 0; i < n; i++)
      atoms.push([u + (rand() - 0.5) * r * 1.65, v + (rand() - 0.5) * r * 2, rand() * 2 - 1, rand() * 6])
  }

  return atoms
}
const atoms = makeAtoms()
export default function MolecularNetwork() {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    let w,
      h,
      frame,
      last = 0,
      clock = 0,
      shiftX = 0,
      shiftY = 0,
      targetX = 0,
      targetY = 0
    function move(e) {
      targetX = (e.clientX / innerWidth - 0.5) * 27
      targetY = (e.clientY / innerHeight - 0.5) * 19
    }
    function glow(x, y, r, color, alpha) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, color)
      g.addColorStop(1, color + '00')
      ctx.globalAlpha = alpha
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    function draw() {
      ctx.clearRect(0, 0, w, h)
      glow(w * 0.91, h * 0.23, h * 0.55, '#4924a5', 0.37)
      glow(w * 0.09, h * 0.45, h * 0.5, '#016b94', 0.36)
      const points = atoms.map(([u, v, z, phase]) => [
        u * w + shiftX * z * 1.55 + Math.cos(phase + clock * 0.29) * 13,
        v * h + shiftY * z * 1.55 + Math.sin(phase + clock * 0.22) * 15,
        z,
      ])
      const limit = Math.min(185, w * 0.165)
      const color = (x) => (x > w * 0.62 ? '#ac87ff' : '#58e8ff')
      for (let i = 0; i < points.length; i++) {
        const [x, y, z] = points[i]
        for (let j = 0; j < i; j++) {
          const [a, b, depth] = points[j]
          const d2 = (x - a) ** 2 + (y - b) ** 2 + ((z - depth) * 52) ** 2
          if (d2 >= limit ** 2) continue
          ctx.globalAlpha = 0.54 * (1 - Math.sqrt(d2) / limit)
          ctx.strokeStyle = color(x)
          ctx.lineWidth = 1.1 + z * 0.48
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(a, b)
          ctx.stroke()
        }
      }
      for (const [x, y, z] of points.sort((a, b) => a[2] - b[2])) {
        const r = (2 + (z + 1) ** 3 * 1.48) * Math.min(1, w / 950)
        glow(x, y, r * 3.2, color(x), 0.16)
        const surface = ctx.createRadialGradient(x - r * 0.38, y - r * 0.49, r * 0.04, x, y, r)
        surface.addColorStop(0, '#e2ffff')
        surface.addColorStop(0.17, color(x))
        surface.addColorStop(0.47, x > w * 0.62 ? '#5540ae' : '#147ca2')
        surface.addColorStop(0.86, '#091b36')
        surface.addColorStop(1, color(x))
        ctx.fillStyle = surface
        ctx.globalAlpha = 0.64 + z * 0.29
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    function resize() {
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (!w || !h) return
      const ratio = Math.min(window.devicePixelRatio, 1.5, 1920 / w)
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      draw()
    }
    function tick(now) {
      if (w && h && now - last >= 40) {
        clock += Math.min(now - last, 80) / 1000
        shiftX += (targetX - shiftX) * 0.08
        shiftY += (targetY - shiftY) * 0.08
        last = now
        draw()
      }
      frame = requestAnimationFrame(tick)
    }
    function sync() {
      cancelAnimationFrame(frame)
      if (!media.matches && !document.hidden) frame = requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(resize)
    window.addEventListener('pointermove', move)
    observer.observe(canvas)
    resize()
    media.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    sync()
    return () => {
      window.removeEventListener('pointermove', move)
      observer.disconnect()
      cancelAnimationFrame(frame)
      media.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  return <canvas className="molecular-network" ref={ref} aria-hidden="true" />
}
