import MolecularNetwork from './MolecularNetwork'
import { useEffect, useRef, useState } from 'react'
import { Building2, ChartColumn, Radio, Layers3, Package, Globe } from 'lucide-react'
import './explore.css'

const artwork = [
  ['campus', '65 211 255', Building2],
  ['bars', '68 242 202', ChartColumn],
  ['ripple', '255 135 101', Radio],
  ['layers', '177 132 255', Layers3],
  ['packages', '93 210 238', Package],
  ['globe', '130 150 255', Globe],
]

export default function Explore({ sections }) {
  const count = sections.length
  // Keep the angle continuous across the last-to-first boundary.
  const [turn, setTurn] = useState(0)
  const current = ((turn % count) + count) % count
  function select(i) {
    move(((i - current + count * 1.5) % count) - count / 2)
  }
  const track = useRef(null),
    scenes = useRef(null),
    start = useRef(null)
  useEffect(() => {
    let active = true
    import('./exploreScenes')
      .then(({ mountScenes }) => {
        if (!active) return
        scenes.current = mountScenes(track.current)
        scenes.current?.activate(Number(track.current.dataset.active))
      })
      .catch(() => {
        /* The section icons remain available without WebGL. */
      })
    return () => {
      active = false
      scenes.current?.dispose()
      scenes.current = null
    }
  }, [])
  useEffect(() => {
    scenes.current?.activate(current)
  }, [current])
  function move(delta) {
    setTurn((i) => i + delta)
  }
  useEffect(() => {
    const page = track.current.closest('.directory')
    let sum = 0,
      last = 0,
      changed = 0,
      direction = 0
    function wheel(e) {
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      // Leave the margins scrollable if text zoom or a short screen overflows.
      if (document.documentElement.scrollHeight > innerHeight + 12 && !track.current.contains(e.target))
        return
      e.preventDefault()
      const now = performance.now()
      const sign = Math.sign(e.deltaY)
      if (now - last > 150 || sign !== direction) {
        sum = 0
        changed = 0
      }
      last = now
      direction = sign
      if (changed && (now - changed < 410 || Math.abs(e.deltaY) < 5)) return
      sum += Math.abs(e.deltaY) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)
      if (sum >= 35) {
        sum = 0
        changed = now
        move(sign)
      }
    }
    page.addEventListener('wheel', wheel, { passive: false })
    function key(e) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      )
        return
      if (e.target.closest('header, input, select, textarea')) return
      e.preventDefault()
      const delta = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : -1
      move(delta)
      if (track.current.contains(e.target)) {
        requestAnimationFrame(() =>
          track.current?.querySelector('[data-pos="0"] a')?.focus({ preventScroll: true }),
        )
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      page.removeEventListener('wheel', wheel)
    }
  }, [count])
  function down(e) {
    if (!e.isPrimary || e.button !== 0 || e.target.closest('a')) return
    start.current = [e.clientX, e.clientY]
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function up(e) {
    if (start.current === null || !e.isPrimary) return
    const dx = e.clientX - start.current[0],
      dy = start.current[1] - e.clientY
    const travel = Math.abs(dy) > Math.abs(dx) ? dy : dx
    start.current = null
    if (Math.abs(travel) > 40) move(Math.sign(travel))
    else {
      const card = document.elementFromPoint(e.clientX, e.clientY)?.closest('.explore-card')
      if (card) select(Number(card.dataset.index))
    }
  }
  return (
    <section className="directory" aria-label="Explore NeedX" aria-roledescription="carousel">
      <MolecularNetwork />
      <h1>
        Explore Need<span>X</span>
      </h1>
      <div
        className="explore-track"
        ref={track}
        data-active={current}
        onPointerDown={down}
        onPointerUp={up}
        onPointerCancel={() => {
          start.current = null
        }}
      >
        {sections.map(([href, title, description], i) => {
          const pos = ((current - i + count * 1.5) % count) - count / 2
          const [scene, tint, Icon] = artwork[i]
          return (
            <article
              key={href}
              className="explore-card"
              data-pos={pos}
              data-index={i}
              style={{
                '--tint': tint,
                '--angle': ((turn - i) * 360) / count + 'deg',
                '--lean': Math.sign(pos) * Math.min(42, Math.abs(pos) * 21) + 'deg',
              }}
              aria-hidden={!!pos}
            >
              <div className="num">
                <small>0{i + 1}</small> / 0{count}
              </div>
              <canvas width="780" height="560" data-scene={scene} aria-hidden="true" />
              <Icon size={96} strokeWidth={1} aria-hidden="true" />
              <h2>{title}</h2>
              <p>{description}</p>
              <a href={href} tabIndex={pos ? -1 : 0} aria-label={'Open section: ' + title}>
                Open section <span aria-hidden="true">↗</span>
              </a>
            </article>
          )
        })}
      </div>
      <div className="explore-controls">
        <span>↕ Scroll or swipe to rotate</span>
        <div className="explore-fan">
          {sections.map(([href, title], i) => {
            const [, tint, Icon] = artwork[i]
            return (
              <button
                key={href}
                aria-label={title}
                title={title}
                style={{ '--tint': tint, '--slot': i - (count - 1) / 2 }}
                aria-pressed={current === i}
                onClick={() => select(i)}
              >
                <Icon aria-hidden="true" size={19} />
              </button>
            )
          })}
        </div>
      </div>
      <span className="spoken" aria-live="polite">
        {current + 1} of {count} · {sections[current][1]}
      </span>
    </section>
  )
}
