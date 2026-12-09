// La battaglia in 3D (three.js): il tavolo di pietra dello scontro, le cinque corsie per lato, le carte vere con cornice
// e illustrazione. Non decide niente: mette in scena le battute di lib/battle.ts come fa il campo 2D.
// Le scritte (targhe, racconto, numeri che salgono, ATK e DEF sotto le carte piccole) restano HTML sopra il canvas:
// questa classe dice dove cadono le corsie sullo schermo (onLayout) e lascia loro lo spazio libero che chiedono.
//
// Il lore entra nella scena: la fazione umana ha torce e luce calda, quella artificiale piloni di pietra e metallo
// arrugginito con l'occhio ciano. Le corsie sono incise nel tavolo col colore della fazione che le occupa.
import * as THREE from 'three'
import { cardArt, creatureFrame, supportFrame } from '../data/cardArt'
import { factions } from '../data/factions'
import type { FactionId, GameCard } from '../types/deck'
import { cardOn, type BattleGame, type Beat, type Board, type CardPlay, type Float, type LaneKey } from './battle'
import { abilityFront } from './cardAbilities'
import { tx } from './i18n'
import { creatureTier, rankLabel } from './cards'
import type { Seat } from './series'

/** Un rettangolo sullo schermo, in pixel della pagina. */
export type SlotRect = { x: number; y: number; w: number; h: number }
/** Dove cadono sullo schermo l'asse del tavolo e le corsie di ogni lato: serve alle scritte HTML sopra il canvas. */
export type StageLayout = { axisY: number; slots: Record<Seat, SlotRect[]> }
/** Lo spazio del canvas per il tavolo (pixel della pagina): sotto la targa in alto, sopra quella in basso. */
export type StageBounds = { top: number; bottom: number; gap: number; below: number }
type Options = { calm: boolean; fonts: { display: string; sans: string }; onLayout: (l: StageLayout) => void; onLost: () => void }

const CW = 1 // carta: 2:3, come le cornici 800×1200
const CH = 1.5
const LANE_STEP = 1.2 // su schermi stretti le corsie si avvicinano (laneStep)
const HALF_W = 2 * LANE_STEP + CW / 2
const IMPACT_AT = 0.52 // come BattleScreen: il colpo arriva a metà battuta
const SPAWN_MS = 700
const FALL_MS = 650
const LEAVE_MS = 480
const DRAW_MS = 820 // magia o equipaggiamento: dal mazzo alla mano
const FLY_MS = 680 // equipaggiamento: dalla mano alla creatura
const BURN_MS = 1500 // magia: brucia in mano e si polverizza
// l'equipaggiamento agganciato: sotto la creatura, ne spunta l'angolo in alto a sinistra
const GEAR_POS = new THREE.Vector3(-0.14, 0.2, -0.004)
const GEAR_RZ = 0.1
// La fiamma che consuma la magia: il rumore (burnTexture) dice quando brucia ogni punto; sul bordo una striscia di brace, dietro la carta annerita.
const BURN_GLSL = `
float bn = texture2D( burnMap, vMapUv ).r;
if ( burn > 0.0 ) {
  float edge = bn - burn;
  if ( edge < 0.0 ) discard;
  float band = 1.0 - smoothstep( 0.0, 0.07, edge );
  float scorch = 1.0 - smoothstep( 0.0, 0.24, edge );
  diffuseColor.rgb *= 1.0 - scorch * 0.78;
  diffuseColor.rgb += vec3( 1.0, 0.48, 0.14 ) * band * 1.7;
}
#include <alphatest_fragment>
`

const COLOR: Record<FactionId, THREE.Color> = { artificiali: new THREE.Color('#5FD3DB'), umani: new THREE.Color('#FF9F55') }
const EMBER = new THREE.Color('#FFB27A')
const TONE: Record<Float['tone'], THREE.Color> = { danno: new THREE.Color('#FF9A5C'), cura: new THREE.Color('#9FEBC8'), forza: new THREE.Color('#8FD6DB') }

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)
const easeIn = (t: number) => Math.min(1, Math.max(0, t)) ** 2
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const lerp = THREE.MathUtils.lerp

// ---------- immagini e texture disegnate ----------
const images = new Map<string, Promise<HTMLImageElement | null>>()
function image(src: string) {
  let p = images.get(src)
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = src
    })
    images.set(src, p)
  }
  return p
}

/** La sagoma della carta: rettangolo con gli angoli smussati a 45°, come le cornici. */
function chamfer(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w * 0.0325
  const cy = h * 0.0217
  ctx.beginPath()
  ctx.moveTo(cx, 0)
  ctx.lineTo(w - cx, 0)
  ctx.lineTo(w, cy)
  ctx.lineTo(w, h - cy)
  ctx.lineTo(w - cx, h)
  ctx.lineTo(cx, h)
  ctx.lineTo(0, h - cy)
  ctx.lineTo(0, cy)
  ctx.closePath()
}

function radialTexture(stops: [number, string][]) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, col] of stops) g.addColorStop(at, col)
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Il piano del tavolo: pietra scura con venature e crepe, che sfuma nel buio ai bordi. */
function stoneTexture() {
  const s = 1024
  const c = document.createElement('canvas')
  c.width = c.height = s
  const x = c.getContext('2d')!
  x.fillStyle = '#1a2328'
  x.fillRect(0, 0, s, s)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 9000; i++) {
    const v = 18 + rnd() * 26
    x.fillStyle = `rgba(${v},${v + 6},${v + 10},${0.25 + rnd() * 0.4})`
    const r = 1 + rnd() * 5
    x.fillRect(rnd() * s, rnd() * s, r, r)
  }
  x.strokeStyle = 'rgba(4,8,10,.55)'
  for (let i = 0; i < 26; i++) {
    x.lineWidth = 0.6 + rnd() * 1.8
    x.beginPath()
    let px = rnd() * s
    let py = rnd() * s
    x.moveTo(px, py)
    for (let k = 0; k < 7; k++) {
      px += (rnd() - 0.5) * 90
      py += (rnd() - 0.5) * 90
      x.lineTo(px, py)
    }
    x.stroke()
  }
  // lastre: giunture larghe
  x.strokeStyle = 'rgba(6,10,13,.7)'
  x.lineWidth = 3
  for (let i = 1; i < 4; i++) {
    x.beginPath()
    x.moveTo(0, (i * s) / 4 + (rnd() - 0.5) * 30)
    x.lineTo(s, (i * s) / 4 + (rnd() - 0.5) * 30)
    x.stroke()
  }
  // bordo che sfuma nel buio
  const fade = x.createRadialGradient(s / 2, s / 2, s * 0.22, s / 2, s / 2, s * 0.5)
  fade.addColorStop(0, 'rgba(0,0,0,1)')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  x.globalCompositeOperation = 'destination-in'
  x.fillStyle = fade
  x.fillRect(0, 0, s, s)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Una linea luminosa orizzontale (la crepa al centro, i bordi che si accendono). */
function lineTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const x = c.getContext('2d')!
  const v = x.createLinearGradient(0, 0, 0, 64)
  v.addColorStop(0, 'rgba(255,255,255,0)')
  v.addColorStop(0.5, 'rgba(255,255,255,1)')
  v.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = v
  x.fillRect(0, 0, 256, 64)
  x.globalCompositeOperation = 'destination-in'
  const h = x.createLinearGradient(0, 0, 256, 0)
  h.addColorStop(0, 'rgba(0,0,0,0)')
  h.addColorStop(0.15, 'rgba(0,0,0,1)')
  h.addColorStop(0.85, 'rgba(0,0,0,1)')
  h.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = h
  x.fillRect(0, 0, 256, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Quando brucia ogni punto della magia: dal basso verso l'alto, con lingue irregolari (rumore a tre ottave). */
function burnTexture() {
  const W = 96
  const H = 144
  const seed = Array.from({ length: 64 * 64 }, () => Math.random())
  const at = (i: number, j: number) => seed[(((j % 64) + 64) % 64) * 64 + (((i % 64) + 64) % 64)]
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const noise = (x: number, y: number) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const u = smooth(x - i)
    const v = smooth(y - j)
    return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v)
  }
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d')!
  const img = x.createImageData(W, H)
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const fx = px / 12
      const fy = py / 12
      const n = noise(fx, fy) * 0.55 + noise(fx * 2.1, fy * 2.1) * 0.3 + noise(fx * 4.3, fy * 4.3) * 0.15
      const v = Math.round(255 * Math.min(1, 0.56 * (1 - py / (H - 1)) + 0.44 * n))
      const k = (py * W + px) * 4
      img.data[k] = img.data[k + 1] = img.data[k + 2] = v
      img.data[k + 3] = 255
    }
  }
  x.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  return t
}

// ---------- particelle ----------
class Sparks {
  readonly points: THREE.Points
  private pos: Float32Array
  private col: Float32Array
  private vel: Float32Array
  private base: Float32Array
  private life: Float32Array
  private max: Float32Array
  private grav: Float32Array
  private next = 0
  private n: number
  constructor(n: number, map: THREE.Texture, size: number) {
    this.n = n
    this.pos = new Float32Array(n * 3).fill(-50)
    this.col = new Float32Array(n * 3)
    this.vel = new Float32Array(n * 3)
    this.base = new Float32Array(n * 3)
    this.life = new Float32Array(n)
    this.max = new Float32Array(n).fill(1)
    this.grav = new Float32Array(n)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3))
    const m = new THREE.PointsMaterial({ size, map, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
    this.points = new THREE.Points(g, m)
    this.points.frustumCulled = false
  }
  emit(at: THREE.Vector3, color: THREE.Color, count: number, o: { speed: number; up?: number; life?: number; gravity?: number; spread?: number; dir?: THREE.Vector3 }) {
    for (let k = 0; k < count; k++) {
      const i = this.next
      this.next = (this.next + 1) % this.n
      const sp = o.spread ?? 0.15
      this.pos[i * 3] = at.x + (Math.random() - 0.5) * sp
      this.pos[i * 3 + 1] = at.y + (Math.random() - 0.5) * sp
      this.pos[i * 3 + 2] = at.z + (Math.random() - 0.5) * sp
      const a = Math.random() * Math.PI * 2
      const r = o.speed * (0.35 + Math.random() * 0.65)
      const d = o.dir
      this.vel[i * 3] = Math.cos(a) * r + (d ? d.x : 0)
      this.vel[i * 3 + 1] = (o.up ?? 0) * (0.5 + Math.random()) + Math.random() * r * 0.6 + (d ? d.y : 0)
      this.vel[i * 3 + 2] = Math.sin(a) * r + (d ? d.z : 0)
      const l = (o.life ?? 0.8) * (0.6 + Math.random() * 0.6)
      this.life[i] = l
      this.max[i] = l
      this.grav[i] = o.gravity ?? 2.4
      const bright = 0.7 + Math.random() * 0.5
      this.base[i * 3] = color.r * bright
      this.base[i * 3 + 1] = color.g * bright
      this.base[i * 3 + 2] = color.b * bright
    }
  }
  update(dt: number) {
    let alive = false
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue
      alive = true
      this.life[i] -= dt
      const k = Math.max(0, this.life[i] / this.max[i])
      this.vel[i * 3 + 1] -= this.grav[i] * dt
      this.vel[i * 3] *= 1 - 1.2 * dt
      this.vel[i * 3 + 2] *= 1 - 1.2 * dt
      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      this.col[i * 3] = this.base[i * 3] * k
      this.col[i * 3 + 1] = this.base[i * 3 + 1] * k
      this.col[i * 3 + 2] = this.base[i * 3 + 2] * k
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -50
    }
    if (alive) {
      this.points.geometry.attributes.position.needsUpdate = true
      this.points.geometry.attributes.color.needsUpdate = true
    }
  }
}

// ---------- carte ----------
type CardObj = {
  side: Seat
  lane: number
  id: string
  card: GameCard
  group: THREE.Group
  face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  back: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
  drawn: string
  bornAt: number
  diedAt: number | null
  leftAt: number | null
  dim: number
  glowNow: number
  fallZ: number
  /** equipaggiamenti agganciati: figli del suo gruppo, la seguono */
  gear: Support3D[]
}

type SupportState = 'pesca' | 'mano' | 'vola' | 'agganciata' | 'brucia'
/** Una magia o un equipaggiamento in scena. */
type Support3D = {
  key: string
  kind: CardPlay['kind']
  side: Seat
  card: GameCard
  group: THREE.Group
  face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  back: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  tex: THREE.CanvasTexture
  burn: { value: number }
  state: SupportState
  t0: number
  queue: { state: SupportState; at: number; to?: LaneKey }[]
  from: { pos: THREE.Vector3; quat: THREE.Quaternion } | null
  host: CardObj | null
  pulse: number
}

type Side3D = {
  faction: FactionId
  props: THREE.Object3D[]
  lights: THREE.PointLight[]
  flames: THREE.Sprite[]
  frames: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>[]
  deck: THREE.Mesh
  edge: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  edgeHit: number
}

/**
 * La scena 3D della battaglia: crea il canvas WebGL, mette in scena le battute e lo libera con `dispose()`.
 *
 * Non decide niente sulla partita: riceve il campo e le animazioni già calcolate da lib/battle.ts.
 */
export class BattleStage {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 80)
  private timer = new THREE.Timer()
  private raf = 0
  private disposed = false
  private texSize: [number, number]
  private anisotropy: number

  private game: BattleGame | null = null
  private cards = new Map<string, CardObj>() // per corsia: "A:3"
  private leaving: CardObj[] = []
  private supports = new Map<string, Support3D>() // magie ed equipaggiamenti non ancora agganciati, per "lato:id"
  private sides = {} as Record<Seat, Side3D>
  private sideRoot = new THREE.Group()

  private beat: Beat | null = null
  private beatStart = 0
  private duration = 1000
  private speed = 1
  private fired = new Set<number>()

  private rowZ: Record<'near' | 'far', number> = { near: 1.6, far: -1.6 }
  private lean = 0.4
  private elev = 0.95
  private dist = 14
  private look = new THREE.Vector3()
  private shake = 0
  private flash: THREE.PointLight
  private flashLeft = 0
  private seam: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private sparks: Sparks
  private motes: Sparks
  private moteTimer = 0
  private narrow = false
  private laneStep = LANE_STEP
  private halfW = HALF_W
  private size = { w: 1, h: 1 }
  private bounds: StageBounds = { top: 0, bottom: 1, gap: 0, below: 0 }

  private planeGeo = new THREE.PlaneGeometry(CW, CH).translate(0, CH / 2, 0)
  private glowGeo = new THREE.PlaneGeometry(CW * 2, CH * 1.7)
  private glowTex = radialTexture([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']])
  private shadowTex = radialTexture([[0, 'rgba(0,0,0,.85)'], [0.55, 'rgba(0,0,0,.45)'], [1, 'rgba(0,0,0,0)']])
  private dotTex = radialTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.8)'], [1, 'rgba(255,255,255,0)']])
  private lineTex = lineTexture()
  private burnTex = burnTexture()
  private backTex: THREE.CanvasTexture
  private disposables: { dispose(): void }[] = []

  private canvas: HTMLCanvasElement
  private opts: Options

  /**
   * @param canvas il canvas dove disegnare
   * @param opts `calm` per le animazioni ridotte, i caratteri delle scritte, `onLayout` (dove cadono le corsie) e `onLost` (contesto WebGL perso)
   */
  constructor(canvas: HTMLCanvasElement, opts: Options) {
    this.canvas = canvas
    this.opts = opts
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    this.texSize = coarse ? [384, 576] : [512, 768]
    canvas.addEventListener('webglcontextlost', this.lost)

    this.scene.fog = new THREE.Fog(0x070d11, 16, 34)
    this.scene.add(new THREE.HemisphereLight(0xa9c3ca, 0x0b1216, 1.25))
    const key = new THREE.DirectionalLight(0xe2ecef, 1.5)
    key.position.set(-3, 9, 7)
    this.scene.add(key)

    // il tavolo
    const stone = stoneTexture()
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(10, 64),
      new THREE.MeshStandardMaterial({ map: stone, transparent: true, roughness: 0.95, metalness: 0.05, depthWrite: false }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.renderOrder = -2
    this.scene.add(ground)
    this.disposables.push(stone, ground.geometry, ground.material)

    // la crepa luminosa che divide i due schieramenti
    this.seam = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_W * 2 + 2.4, 0.5),
      new THREE.MeshBasicMaterial({ map: this.lineTex, color: 0xcfe3e8, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    this.seam.rotation.x = -Math.PI / 2
    this.seam.position.y = 0.004
    this.scene.add(this.seam)

    this.flash = new THREE.PointLight(0xffc48c, 0, 6, 2)
    this.scene.add(this.flash)
    this.scene.add(this.sideRoot)

    this.sparks = new Sparks(700, this.dotTex, 0.11)
    this.motes = new Sparks(coarse ? 90 : 180, this.dotTex, 0.07)
    this.scene.add(this.sparks.points, this.motes.points)

    this.backTex = new THREE.CanvasTexture(document.createElement('canvas'))
    void this.paintBack()

    this.timer.connect(document)
    this.raf = requestAnimationFrame(this.frame)
  }

  private lost = (e: Event) => {
    e.preventDefault()
    this.opts.onLost()
  }

  // ---------- partita ----------
  /** Prepara il tavolo per una partita: fazioni dei due lati, mazzi e carte. */
  setGame(game: BattleGame) {
    if (this.game === game) return
    for (const c of [...this.cards.values(), ...this.leaving]) this.dropCard(c)
    for (const x of this.supports.values()) this.dropSupport(x)
    this.supports.clear()
    this.cards.clear()
    this.leaving = []
    this.game = game
    this.beat = null
    this.buildSides()
    this.fit()
  }

  private buildSides() {
    for (const s of Object.values(this.sides)) {
      for (const o of s.props) this.sideRoot.remove(o)
    }
    this.sideRoot.clear()
    const game = this.game!
    for (const side of ['A', 'B'] as Seat[]) {
      const faction = game.factions[side]
      const props: THREE.Object3D[] = []
      const lights: THREE.PointLight[] = []
      const flames: THREE.Sprite[] = []
      const col = COLOR[faction]
      for (let i = 0; i < 2; i++) {
        const g = new THREE.Group()
        if (faction === 'umani') {
          // torcia: palo di legno, braciere e fiamma
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.8, 8), new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.9 }))
          post.position.y = 0.4
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.07, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 0.6, metalness: 0.6 }))
          cup.position.y = 0.84
          const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffa04a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
          flame.position.y = 1.02
          flame.scale.set(0.5, 0.7, 1)
          const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xfff0c8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
          core.position.y = 0.98
          core.scale.set(0.2, 0.3, 1)
          const light = new THREE.PointLight(0xff9a4a, 5, 7, 1.6)
          light.position.y = 1.05
          g.add(post, cup, flame, core, light)
          flames.push(flame, core)
          lights.push(light)
        } else {
          // pilone: pietra e metallo arrugginito, giuntura e occhio ciano
          const stone = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.9, 0.26), new THREE.MeshStandardMaterial({ color: 0x3c3a36, roughness: 0.95 }))
          stone.position.y = 0.45
          const band = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a3422, roughness: 0.7, metalness: 0.5 }))
          band.position.y = 0.32
          const eye = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
          eye.position.set(0, 0.74, 0.14)
          eye.scale.set(0.34, 0.34, 1)
          const joint = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
          joint.position.set(0, 0.32, 0.16)
          joint.scale.set(0.22, 0.12, 1)
          const light = new THREE.PointLight(col, 3.2, 6, 1.6)
          light.position.set(0, 0.8, 0.3)
          g.add(stone, band, eye, joint, light)
          flames.push(eye, joint)
          lights.push(light)
        }
        props.push(g)
      }
      // le cinque corsie incise
      const frames: Side3D['frames'] = []
      for (let lane = 1; lane <= 5; lane++) {
        const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape()), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.32, depthWrite: false }))
        m.rotation.x = -Math.PI / 2
        m.position.y = 0.003
        frames.push(m)
        props.push(m)
      }
      // il mazzo
      const back = new THREE.MeshStandardMaterial({ map: this.backTex, roughness: 0.6, metalness: 0.2 })
      const edgeMat = new THREE.MeshStandardMaterial({ color: 0x2c363b, roughness: 0.7, metalness: 0.4 })
      const deck = new THREE.Mesh(new THREE.BoxGeometry(CW, 1, CH), [edgeMat, edgeMat, back, edgeMat, edgeMat, edgeMat])
      props.push(deck)
      // il bordo del suo lato, che si accende quando la vita viene colpita
      const edge = new THREE.Mesh(
        new THREE.PlaneGeometry(HALF_W * 2 + 1.6, 0.45),
        new THREE.MeshBasicMaterial({ map: this.lineTex, color: col, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }),
      )
      edge.rotation.x = -Math.PI / 2
      edge.position.y = 0.005
      props.push(edge)
      for (const o of props) this.sideRoot.add(o)
      this.sides[side] = { faction, props, lights, flames, frames, deck, edge, edgeHit: 0 }
    }
  }

  private async paintBack() {
    const [w, h] = this.texSize
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const x = c.getContext('2d')!
    chamfer(x, w, h)
    x.fillStyle = '#17242b'
    x.fill()
    const img = await image('/images/carte/retro/retro-tier1-400.webp')
    if (this.disposed) return
    if (img) {
      x.save()
      chamfer(x, w, h)
      x.clip()
      x.drawImage(img, 0, 0, w, h)
      x.restore()
    }
    this.backTex.image = c
    this.backTex.colorSpace = THREE.SRGBColorSpace
    this.backTex.anisotropy = this.anisotropy
    this.backTex.needsUpdate = true
  }

  // ---------- disegno di una carta ----------
  private async paint(c: CardObj) {
    const card = c.card
    const key = `${card.atk}|${card.def}`
    c.drawn = key
    const [w, h] = this.texSize
    const art = cardArt(card.code)
    const tier = creatureTier(card.rank)
    const suit = card.suit?.toLowerCase()
    const [frameImg, artImg, suitImg] = await Promise.all([
      image(creatureFrame(tier).src),
      art ? image(art.src) : Promise.resolve(null),
      suit ? image(`/images/ui/semi/${suit}.png`) : Promise.resolve(null),
    ])
    const { display, sans } = this.opts.fonts
    await document.fonts?.load(`700 40px ${display}`).catch(() => undefined)
    if (this.disposed || c.drawn !== key) return
    const x = c.canvas.getContext('2d')!
    x.clearRect(0, 0, w, h)
    x.save()
    chamfer(x, w, h)
    x.clip()
    x.fillStyle = '#0d171d'
    x.fillRect(0, 0, w, h)
    // l'illustrazione nella finestra
    const ax = w * 0.026
    const ay = h * 0.091
    const aw = w * 0.948
    const ah = h * 0.647
    if (artImg) {
      const r = Math.max(aw / artImg.width, ah / artImg.height)
      const sw = aw / r
      const sh = ah / r
      x.drawImage(artImg, (artImg.width - sw) / 2, (artImg.height - sh) / 2, sw, sh, ax, ay, aw, ah)
    } else {
      const g = x.createLinearGradient(0, ay, 0, ay + ah)
      g.addColorStop(0, '#1c2d35')
      g.addColorStop(1, '#0c161b')
      x.fillStyle = g
      x.fillRect(ax, ay, aw, ah)
      if (suitImg) x.drawImage(suitImg, w / 2 - w * 0.09, ay + ah * 0.24, w * 0.18, w * 0.18)
      x.fillStyle = '#8FD6DB'
      x.font = `700 ${w * 0.2}px ${display}`
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      x.fillText(rankLabel(card.rank), w / 2, ay + ah * 0.68)
    }
    if (frameImg) x.drawImage(frameImg, 0, 0, w, h)
    x.restore()

    const box = (l: number, t: number, bw: number, bh: number) => [w * l, h * t, w * bw, h * bh] as const
    const centered = (text: string, [l, t, bw, bh]: readonly [number, number, number, number], font: string, color: string, spacing = 0) => {
      x.font = font
      x.fillStyle = color
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`
      x.fillText(text, l + bw / 2, t + bh / 2 + h * 0.002)
    }
    x.shadowColor = 'rgba(0,0,0,.7)'
    x.shadowBlur = w * 0.01
    centered(rankLabel(card.rank), box(0.034, 0.024, 0.132, 0.066), `700 ${w * 0.085}px ${display}`, '#8FD6DB')
    // il nome su una riga: si stringe fino a starci, poi i puntini
    const [nl, nt, nw, nh] = box(0.176, 0.024, 0.651, 0.066)
    let size = w * 0.06
    let name = card.name.toUpperCase()
    const fits = () => {
      x.font = `700 ${size}px ${display}`
      if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${size * 0.04}px`
      return x.measureText(name).width <= nw - w * 0.04
    }
    while (!fits() && size > w * 0.04) size -= 1
    while (!fits() && name.length > 3) name = `${name.slice(0, -2)}…`
    centered(name, [nl, nt, nw, nh], `700 ${size}px ${display}`, '#EEF4F5', size * 0.04)
    if (suitImg) {
      const s = w * 0.075
      x.drawImage(suitImg, w * (0.836 + 0.133 / 2) - s / 2, h * (0.024 + 0.066 / 2) - s / 2, s, s)
    }
    centered((card.subfaction ?? '').toUpperCase(), box(0.034, 0.743, 0.933, 0.046), `600 ${w * 0.036}px ${sans}`, '#8FD6DB', w * 0.036 * 0.16)
    const value = (label: string, n: number | null, l: number) => {
      const [bl, bt, bw, bh] = box(l, 0.903, 0.46, 0.073)
      const num = n === null ? '–' : Math.max(0, n).toLocaleString('it-IT')
      x.textBaseline = 'middle'
      x.font = `600 ${w * 0.034}px ${sans}`
      if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${w * 0.034 * 0.1}px`
      const lw = x.measureText(label).width
      x.font = `700 ${w * 0.088}px ${display}`
      if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = '0px'
      const nwid = x.measureText(num).width
      const gap = w * 0.02
      let cx = bl + (bw - lw - gap - nwid) / 2
      x.textAlign = 'left'
      x.font = `600 ${w * 0.034}px ${sans}`
      if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${w * 0.034 * 0.1}px`
      x.fillStyle = '#8FA4AD'
      x.fillText(label, cx, bt + bh / 2)
      cx += lw + gap
      x.font = `700 ${w * 0.088}px ${display}`
      if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = '0px'
      x.fillStyle = '#EEF4F5'
      x.fillText(num, cx, bt + bh / 2 + h * 0.002)
    }
    value('ATK', card.atk, 0.034)
    value('DEF', card.def, 0.506)
    c.tex.needsUpdate = true
  }

  private makeCard(side: Seat, lane: number, id: string, card: GameCard, bornAt: number): CardObj {
    const [w, h] = this.texSize
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = this.anisotropy
    const mat = (map: THREE.Texture) =>
      new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.55, roughness: 0.55, metalness: 0.15, alphaTest: 0.5 })
    const face = new THREE.Mesh(this.planeGeo, mat(tex))
    const back = new THREE.Mesh(this.planeGeo, mat(this.backTex))
    back.rotation.y = Math.PI
    const group = new THREE.Group()
    group.add(face, back)
    group.visible = false
    const glow = new THREE.Mesh(this.glowGeo, new THREE.MeshBasicMaterial({ map: this.glowTex, color: COLOR[this.game!.factions[side]], transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
    glow.rotation.x = -Math.PI / 2
    glow.position.y = 0.006
    const shadow = new THREE.Mesh(this.glowGeo, new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, opacity: 0, depthWrite: false }))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.007
    this.scene.add(group, glow, shadow)
    const c: CardObj = { side, lane, id, card, group, face, back, glow, shadow, canvas, tex, drawn: '', bornAt, diedAt: null, leftAt: null, dim: 1, glowNow: 0, fallZ: (Math.random() - 0.5) * 0.5, gear: [] }
    void this.paint(c)
    return c
  }

  private dropCard(c: CardObj) {
    this.scene.remove(c.group, c.glow, c.shadow)
    for (const g of c.gear) this.dropSupport(g)
    c.gear = []
    c.tex.dispose()
    c.face.material.dispose()
    c.back.material.dispose()
    c.glow.material.dispose()
    c.shadow.material.dispose()
  }

  // ---------- battute ----------
  /**
   * Mostra una battuta: chiamata a ogni cambio, anche quando arriva l'impatto (board aggiornato).
   * @param duration la durata della battuta in millisecondi, già divisa per la velocità
   */
  show(beat: Beat, board: Board, duration: number) {
    const game = this.game
    if (!game) return
    const now = performance.now()
    const fresh = beat !== this.beat
    if (fresh) {
      this.beat = beat
      this.beatStart = now
      this.duration = Math.max(200, duration)
      this.speed = Math.max(0.5, beat.ms / this.duration)
      this.fired.clear()
      this.effectMotes(beat)
    }
    if (fresh) this.stagePlay(beat, now)
    const deal = beat.kind === 'schieramento' && fresh
    for (const side of ['A', 'B'] as Seat[]) {
      const s = this.sides[side]
      s.deck.scale.y = 0.03 + Math.min(40, board[side].deck_count) * 0.007
      board[side].lanes.forEach((state, i) => {
        const lane = i + 1
        const key = `${side}:${lane}`
        const cur = this.cards.get(key)
        if (!state) {
          if (cur) this.leave(cur, now)
          this.cards.delete(key)
          return
        }
        if (cur && cur.id !== state.card_id) {
          this.leave(cur, now)
          this.cards.delete(key)
        }
        let c = this.cards.get(key)
        const card = cardOn(game, side, state)
        if (!card) return
        if (!c) {
          const order = (side === game.me ? 0 : 5) + i
          const delay = deal ? order * (110 / this.speed) : 0
          c = this.makeCard(side, lane, state.card_id, card, now + delay)
          this.cards.set(key, c)
        }
        c.card = card
        if (`${card.atk}|${card.def}` !== c.drawn) void this.paint(c)
        if (state.destroyed && c.diedAt === null) {
          c.diedAt = now
          this.sparks.emit(this.slotCenter(side, lane, 0.4), new THREE.Color('#6b5a50'), this.opts.calm ? 0 : 30, { speed: 0.9, up: 1.2, life: 1.1, gravity: 0.6, spread: 0.6 })
        }
        if (!state.destroyed) c.diedAt = null
      })
    }
  }

  private leave(c: CardObj, now: number) {
    c.leftAt = now
    this.leaving.push(c)
  }

  private effectMotes(beat: Beat) {
    if (this.opts.calm) return
    for (const f of beat.floats) {
      if (f.lane === null) continue
      this.motes.emit(this.slotCenter(f.side, f.lane, 0.15), TONE[f.tone], 22, { speed: 0.25, up: 0.9, life: 1.4, gravity: -0.3, spread: 0.8 })
    }
  }

  // ---------- pescare dal mazzo ----------
  /** La carta si stacca dalla cima del mazzo a faccia in giù, si gira in volo e arriva in end (perno, inclinazione). */
  private fromDeck(side: Seat, u: number, end: { x: number; y: number; z: number; rx: number }) {
    const d = this.deckPos(side)
    const top = this.sides[side].deck.scale.y + 0.012
    // a faccia in giù il perno sta sul bordo lontano: così la carta copre esattamente il mazzo
    const sz = d.z - CH / 2
    const lift = 0.32
    if (u < 0.2) {
      const k = ease(u / 0.2)
      return { x: d.x, y: top + k * lift, z: sz, rx: Math.PI / 2, rz: 0 }
    }
    const k = ease((u - 0.2) / 0.8)
    const sgn = this.rowOf(side) === 'near' ? 1 : -1
    return {
      x: lerp(d.x, end.x, k),
      y: lerp(top + lift, end.y, k) + Math.sin(k * Math.PI) * 0.7,
      z: lerp(sz, end.z, k),
      rx: lerp(Math.PI / 2, end.rx, k),
      rz: (1 - k) * 0.25 * sgn,
    }
  }

  // ---------- magie ed equipaggiamenti ----------
  /** La mano: la carta sta in piedi sul mazzo appena pescata, girata verso chi guarda, senza coprire le corsie.
   *  Sullo stretto il mazzo dell'avversario è in cima allo schermo: lì la carta sta sul bordo della sua fila. */
  private handPose(side: Seat, t: number, slot: number) {
    const near = this.rowOf(side) === 'near'
    const sx = near ? 1 : -1
    const bob = this.opts.calm ? 0 : Math.sin(t * 2.2 + slot) * 0.03
    if (this.narrow && !near) return { pos: new THREE.Vector3(-slot * 0.45, 0.1 + bob, this.pivotZ(side)), rx: -this.elev }
    const d = this.deckPos(side)
    const top = this.sides[side].deck.scale.y
    return { pos: new THREE.Vector3(d.x - sx * slot * 0.45, top + 0.06 + bob, d.z + CH / 2), rx: -this.elev }
  }

  private makeSupport(play: CardPlay, key: string, now: number): Support3D | null {
    const card = cardOn(this.game!, play.side, { card_id: play.id, atk: 0, def: 0, destroyed: false })
    if (!card) return null
    const [w, h] = this.texSize
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = this.anisotropy
    const burn = { value: 0 }
    // trasparente: la cornice della magia sfuma ai bordi; la soglia bassa scarta solo il vuoto intorno
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.04 })
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.burn = burn
      sh.uniforms.burnMap = { value: this.burnTex }
      sh.fragmentShader = `uniform float burn;\nuniform sampler2D burnMap;\n${sh.fragmentShader.replace('#include <alphatest_fragment>', BURN_GLSL)}`
    }
    const face = new THREE.Mesh(this.planeGeo, mat)
    const back = new THREE.Mesh(this.planeGeo, new THREE.MeshStandardMaterial({ map: this.backTex, roughness: 0.6, metalness: 0.2, alphaTest: 0.5 }))
    back.rotation.y = Math.PI
    const glow = new THREE.Mesh(this.glowGeo, new THREE.MeshBasicMaterial({ map: this.glowTex, color: COLOR[this.game!.factions[play.side]], transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
    glow.position.set(0, CH / 2, -0.03)
    glow.scale.setScalar(0.85)
    const group = new THREE.Group()
    group.add(glow, face, back)
    this.scene.add(group)
    const s: Support3D = { key, kind: play.kind, side: play.side, card, group, face, back, glow, tex, burn, state: 'pesca', t0: now, queue: [], from: null, host: null, pulse: 0 }
    void this.paintSupport(s, canvas)
    return s
  }

  private dropSupport(s: Support3D) {
    s.group.removeFromParent()
    s.tex.dispose()
    s.face.material.dispose()
    s.back.material.dispose()
    s.glow.material.dispose()
  }

  /** La carta della battuta: pescata, usata, agganciata o bruciata. */
  private stagePlay(beat: Beat, now: number) {
    const play = beat.play
    const key = play ? `${play.side}:${play.id}` : ''
    const drawEnd = (x: Support3D) => (x.state === 'pesca' ? x.t0 + DRAW_MS / this.speed : now)
    // una magia ancora in mano che questa battuta non nomina: di solito è il suo effetto (scartare, pescare...).
    // Resta in vista per metà battuta, poi brucia.
    for (const x of this.supports.values()) {
      if (x.kind === 'magia' && x.key !== key && x.state !== 'brucia' && !x.queue.some((q) => q.state === 'brucia')) x.queue.push({ state: 'brucia', at: Math.max(drawEnd(x), now + this.duration * 0.45) })
    }
    if (!play) return
    const dur = this.duration
    // l'effetto di un equipaggiamento già agganciato: la creatura che lo porta si accende
    if (play.kind === 'equip' && play.act === 'effetto') {
      for (const c of this.cards.values()) if (c.gear.some((g) => g.key === key)) c.glowNow = 1.3
      const held = this.supports.get(key)
      if (held) held.pulse = 1
      return
    }
    let s = this.supports.get(key)
    if (s && play.act === 'pesca') {
      // la stessa magia lanciata di nuovo mentre la prima sta ancora bruciando
      this.supports.delete(key)
      s.key = `${key}#${now}`
      this.supports.set(s.key, s)
      s = undefined
    }
    if (!s) {
      s = this.makeSupport(play, key, now) ?? undefined
      if (!s) return
      this.supports.set(key, s)
    }
    const ready = drawEnd(s)
    if (play.act === 'effetto') {
      s.pulse = 1
      // scintille dalla carta in mano verso le creature che tocca
      if (!this.opts.calm) {
        const from = this.handPose(s.side, now / 1000, 0).pos.add(new THREE.Vector3(0, CH * 0.45, 0))
        for (const f of beat.focus) {
          const to = this.slotCenter(f.side, f.lane, 0.2)
          this.sparks.emit(from, COLOR[this.game!.factions[s.side]], 18, { speed: 0.15, up: 0, life: 0.85, gravity: 0, spread: 0.3, dir: to.sub(from).multiplyScalar(1.25) })
        }
      }
    }
    if (play.act === 'equipaggia') s.queue.push({ state: 'vola', at: Math.max(ready + 140 / this.speed, now + dur * 0.42), to: play.to })
    if (play.act === 'perso') s.queue.push({ state: 'brucia', at: Math.max(ready, now + dur * 0.4) })
    // dopo il suo ultimo effetto la magia brucia; se la battuta è il lancio, l'effetto arriva nella prossima (scartare, pescare...):
    // resta in mano e brucia lì, a metà (vedi sopra)
    if (play.kind === 'magia' && play.last && play.act !== 'pesca') s.queue.push({ state: 'brucia', at: Math.max(ready + 260 / this.speed, now + dur * 0.55) })
  }

  private enter(s: Support3D, state: SupportState, now: number, to?: LaneKey) {
    if (state === 'vola') {
      const host = to ? this.cards.get(`${to.side}:${to.lane}`) : undefined
      if (!host || host.leftAt !== null) state = 'brucia'
      else {
        s.host = host
        s.group.updateMatrixWorld()
        s.from = { pos: s.group.getWorldPosition(new THREE.Vector3()), quat: s.group.getWorldQuaternion(new THREE.Quaternion()) }
      }
    }
    if (state === 'brucia' && !this.opts.calm) {
      this.flash.position.copy(s.group.getWorldPosition(new THREE.Vector3())).setY(1.2)
      this.flashLeft = Math.max(this.flashLeft, 0.55)
    }
    s.state = state
    s.t0 = now
  }

  /** Un fotogramma di una magia o di un equipaggiamento. false = finito: va tolto. */
  private poseSupport(s: Support3D, now: number, t: number, dt: number, slot: number) {
    while (s.queue.length && now >= s.queue[0].at && s.state !== 'agganciata') {
      const q = s.queue.shift()!
      this.enter(s, q.state, now, q.to)
    }
    const calm = this.opts.calm
    const g = s.group
    const hand = this.handPose(s.side, t, slot)
    const color = COLOR[this.game!.factions[s.side]]
    s.pulse = Math.max(0, s.pulse - dt * 1.4)
    let glow = 0.45 + (calm ? 0 : Math.sin(t * 3.1) * 0.12) + s.pulse * 0.6
    let glowColor = color

    if (s.state === 'pesca') {
      const u = (now - s.t0) / (DRAW_MS / this.speed)
      if (u >= 1 || calm) this.enter(s, 'mano', now)
      else {
        const f = this.fromDeck(s.side, u, { x: hand.pos.x, y: hand.pos.y, z: hand.pos.z, rx: hand.rx })
        g.position.set(f.x, f.y, f.z)
        g.rotation.set(f.rx, 0, f.rz)
        glow *= clamp01((u - 0.5) * 2)
      }
    }
    if (s.state === 'mano' || s.state === 'brucia') {
      g.position.copy(hand.pos)
      g.rotation.set(hand.rx, 0, 0)
    }
    if (s.state === 'brucia') {
      const u = (now - s.t0) / (BURN_MS / this.speed)
      s.burn.value = calm ? 1.2 : lerp(0.02, 1.08, u)
      glowColor = EMBER
      glow = calm ? 0 : 0.9 * (1 - clamp01(u * 1.1))
      if (!calm) {
        // braci sul bordo che sale
        const front = clamp01(s.burn.value * 1.05 - 0.08)
        for (let k = 0; k < 3; k++) {
          const at = g.localToWorld(new THREE.Vector3((Math.random() - 0.5) * CW * 0.92, front * CH + (Math.random() - 0.5) * 0.12, 0.02))
          this.sparks.emit(at, EMBER, 1, { speed: 0.22, up: 0.7, life: 0.8, gravity: -0.5, spread: 0.04 })
        }
      }
      if (u >= 1 || calm) {
        // si polverizza: cenere chiara che si alza e si disperde
        if (!calm) {
          for (let k = 0; k < 46; k++) {
            const at = g.localToWorld(new THREE.Vector3((Math.random() - 0.5) * CW, Math.random() * CH, 0.02))
            this.motes.emit(at, new THREE.Color('#a89a8f'), 1, { speed: 0.4, up: 0.55, life: 1.7, gravity: -0.18, spread: 0.06 })
          }
        }
        return false
      }
    }
    if (s.state === 'vola') {
      const host = s.host
      if (!host || host.leftAt !== null) this.enter(s, 'brucia', now)
      else {
        host.group.updateMatrixWorld()
        const local = new THREE.Matrix4().compose(GEAR_POS, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, GEAR_RZ)), new THREE.Vector3(1, 1, 1))
        const world = host.group.matrixWorld.clone().multiply(local)
        const tp = new THREE.Vector3()
        const tq = new THREE.Quaternion()
        world.decompose(tp, tq, new THREE.Vector3())
        const u = (now - s.t0) / (FLY_MS / this.speed)
        if (u >= 1 || calm || !s.from) {
          // agganciato: diventa parte della creatura e la segue
          host.group.add(g)
          g.position.copy(GEAR_POS)
          g.rotation.set(0, 0, GEAR_RZ)
          s.glow.material.opacity = 0
          s.state = 'agganciata'
          this.supports.delete(s.key)
          host.gear.push(s)
          host.glowNow = 1.4
          if (!calm) this.sparks.emit(this.slotCenter(host.side, host.lane, 0.15), color, 40, { speed: 1.5, up: 0.4, life: 0.6, gravity: 1.2, spread: 0.5 })
          return true
        }
        const k = ease(u)
        g.position.lerpVectors(s.from.pos, tp, k)
        g.position.y += Math.sin(k * Math.PI) * 0.45
        g.quaternion.slerpQuaternions(s.from.quat, tq, k)
        glow *= 1 - k
      }
    }
    s.glow.material.opacity = Math.max(0, glow) * 0.8
    s.glow.material.color.copy(glowColor)
    return true
  }

  // ---------- disegno di una magia o di un equipaggiamento ----------
  private async paintSupport(s: Support3D, canvas: HTMLCanvasElement) {
    const card = s.card
    const [w, h] = this.texSize
    const spell = s.kind === 'magia'
    const art = cardArt(card.code)
    const [frameImg, artImg] = await Promise.all([image(supportFrame(spell ? 'SPELL' : 'EQUIPMENT').src), art ? image(art.src) : Promise.resolve(null)])
    const { display, sans } = this.opts.fonts
    await document.fonts?.load(`700 40px ${display}`).catch(() => undefined)
    if (this.disposed) return
    // le caselle della cornice, in frazioni della carta (come card-frame.css)
    type Box = [number, number, number, number]
    const B: Record<'arte' | 'nome' | 'barra' | 'lore' | 'eff', Box> = spell
      ? { arte: [0.055, 0.1233, 0.89, 0.4967], nome: [0.064, 0.06, 0.871, 0.0483], barra: [0.065, 0.6242, 0.869, 0.0408], lore: [0.059, 0.6783, 0.881, 0.18], eff: [0.06, 0.8775, 0.879, 0.0675] }
      : { arte: [0.0725, 0.1292, 0.855, 0.46], nome: [0.079, 0.0575, 0.841, 0.06], barra: [0.06, 0.595, 0.8875, 0.0525], lore: [0.069, 0.6575, 0.8625, 0.1575], eff: [0.066, 0.8267, 0.866, 0.0958] }
    const px = ([l, tp, bw, bh]: Box) => [w * l, h * tp, w * bw, h * bh] as const
    const x = canvas.getContext('2d')!
    const spacing = (v: number) => {
      if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${v}px`
    }
    // Niente fondo: queste cornici hanno una sagoma loro (angoli tondi, intagli, i riflessi sfumati della magia) con un
    // margine trasparente intorno. La carta è l'illustrazione nella sua finestra più la cornice sopra: fuori resta trasparente.
    x.clearRect(0, 0, w, h)
    x.save()
    const [ax, ay, aw, ah] = px(B.arte)
    x.beginPath()
    x.rect(ax, ay, aw, ah)
    x.clip()
    if (artImg) {
      const r = Math.max(aw / artImg.width, ah / artImg.height)
      const sw = aw / r
      const sh = ah / r
      x.drawImage(artImg, (artImg.width - sw) / 2, (artImg.height - sh) / 2, sw, sh, ax, ay, aw, ah)
    } else {
      const gr = x.createRadialGradient(ax + aw / 2, ay + ah * 0.42, 0, ax + aw / 2, ay + ah * 0.42, aw * 0.7)
      gr.addColorStop(0, spell ? '#1E1A30' : '#2A1E1A')
      gr.addColorStop(1, spell ? '#0B0A14' : '#120C0A')
      x.fillStyle = gr
      x.fillRect(ax, ay, aw, ah)
      x.fillStyle = '#8FD6DB'
      x.font = `700 ${w * 0.22}px ${display}`
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      x.fillText(spell ? 'M' : 'E', ax + aw / 2, ay + ah / 2)
    }
    x.restore()
    if (frameImg) x.drawImage(frameImg, 0, 0, w, h)

    x.shadowColor = 'rgba(0,0,0,.7)'
    x.shadowBlur = w * 0.01
    x.textBaseline = 'middle'
    // il nome su una riga: si stringe fino a starci, poi i puntini
    const [nl, nt, nw, nh] = px(B.nome)
    let size = w * 0.058
    let name = card.name.toUpperCase()
    const fits = () => {
      x.font = `700 ${size}px ${display}`
      spacing(size * 0.04)
      return x.measureText(name).width <= nw - w * 0.03
    }
    while (!fits() && size > w * 0.038) size -= 1
    while (!fits() && name.length > 3) name = `${name.slice(0, -2)}…`
    x.textAlign = 'center'
    x.fillStyle = '#EEF4F5'
    x.fillText(name, nl + nw / 2, nt + nh / 2 + h * 0.002)
    // fazione | tipo
    const [bl, bt, bw, bh] = px(B.barra)
    x.font = `600 ${w * 0.032}px ${sans}`
    spacing(w * 0.032 * 0.12)
    x.fillStyle = '#C9D6DA'
    const faction = factions[card.faction].name.toUpperCase()
    const kind = (spell ? tx('Magia') : tx('Equipaggiamento')).toUpperCase()
    if (spell) {
      x.textAlign = 'left'
      x.fillText(faction, bl + w * 0.03, bt + bh / 2)
      x.textAlign = 'right'
      x.fillText(kind, bl + bw - w * 0.03, bt + bh / 2)
    } else {
      x.textAlign = 'center'
      x.fillText(faction, bl + bw / 4, bt + bh / 2)
      x.fillText(kind, bl + (bw * 3) / 4, bt + bh / 2)
    }
    // l'effetto nella casella grande, a capo parola per parola
    const text = card.abilities?.length ? abilityFront(card.abilities) : ''
    const [ll, lt, lw, lh] = px(B.lore)
    let fs = w * 0.046
    let lines: string[] = []
    const wrap = () => {
      x.font = `500 ${fs}px ${sans}`
      spacing(0)
      lines = []
      let line = ''
      for (const word of text.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word
        if (x.measureText(next).width > lw - w * 0.06 && line) {
          lines.push(line)
          line = word
        } else line = next
      }
      if (line) lines.push(line)
      return lines.length * fs * 1.25 <= lh - h * 0.01
    }
    while (text && !wrap() && fs > w * 0.03) fs -= 1
    x.textAlign = 'center'
    x.fillStyle = '#D5E1E5'
    const top = lt + lh / 2 - ((lines.length - 1) * fs * 1.25) / 2
    lines.forEach((line, i) => x.fillText(line, ll + lw / 2, top + i * fs * 1.25))
    // nella casella in basso il nome dell'abilità
    const first = card.abilities?.[0]
    const label = first ? (first.free ? tx('Effetto') : first.name) : ''
    if (label) {
      const [el, et, ew, eh] = px(B.eff)
      x.font = `700 ${w * 0.042}px ${display}`
      spacing(w * 0.042 * 0.06)
      x.fillStyle = '#8FD6DB'
      x.fillText(label.toUpperCase(), el + ew / 2, et + eh / 2 + h * 0.002)
    }
    s.tex.needsUpdate = true
  }

  // ---------- geometria del tavolo ----------
  private rowOf(side: Seat) {
    return side === this.game?.me ? 'near' : 'far'
  }
  private laneX(lane: number) {
    return (lane - 3) * this.laneStep
  }
  /** Il bordo inferiore della carta a riposo (il perno su cui si inclina). */
  private pivotZ(side: Seat) {
    return this.rowZ[this.rowOf(side)] + (CH * Math.cos(this.lean)) / 2
  }
  private slotCenter(side: Seat, lane: number, y = 0) {
    return new THREE.Vector3(this.laneX(lane), y, this.rowZ[this.rowOf(side)])
  }
  private deckPos(side: Seat) {
    const near = this.rowOf(side) === 'near'
    const z = this.rowZ[near ? 'near' : 'far']
    // sullo stretto la fila vicina ha sotto ATK e DEF in HTML: il mazzo sta più indietro
    if (this.narrow) return new THREE.Vector3(0, 0, z + (near ? 1 : -1) * (CH * 0.5 + (near ? 1.45 : 0.95)))
    return new THREE.Vector3((near ? 1 : -1) * (this.halfW + 0.85), 0, z)
  }
  /** Torce e piloni. Sul largo uno solo, al capo della fila opposto al mazzo; sullo stretto due, dietro la fila. */
  private propPos(side: Seat, i: number) {
    const near = this.rowOf(side) === 'near'
    const z = this.rowZ[near ? 'near' : 'far']
    const sx = i ? 1 : -1
    if (this.narrow) return new THREE.Vector3(sx * (this.halfW - 0.35), 0, z + (near ? 1 : -1) * (CH * 0.5 + (near ? 1.3 : 0.75)))
    return new THREE.Vector3((near ? -1 : 1) * (this.halfW + 0.45), 0, z - 0.1)
  }
  private propShown(i: number) {
    return this.narrow || i === 0
  }

  /** Imposta camera e posizioni per lo spazio dato. */
  resize(w: number, h: number, bounds: StageBounds) {
    this.size = { w: Math.max(1, w), h: Math.max(1, h) }
    this.bounds = bounds
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
    const z = Number.parseFloat(getComputedStyle(document.documentElement).zoom) || 1
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio * z, coarse ? 1.75 : 2))
    this.renderer.setSize(this.size.w, this.size.h, false)
    this.fit()
  }

  private fit() {
    if (!this.game) return
    const { w, h } = this.size
    const b = this.bounds
    const availH = Math.max(40, b.bottom - b.below - b.top)
    const aspect = w / availH
    this.narrow = aspect < 1.15
    this.laneStep = this.narrow ? 1.1 : LANE_STEP
    this.halfW = 2 * this.laneStep + CW / 2
    // le carte sono appoggiate sul tavolo: la telecamera sta alta perché si leggano bene
    this.elev = THREE.MathUtils.degToRad(aspect < 0.8 ? 70 : aspect < 1.3 ? 65 : 60)
    this.lean = 0
    const cam = this.camera
    cam.aspect = w / h
    cam.clearViewOffset()
    const dir = new THREE.Vector3(0, Math.sin(this.elev), Math.cos(this.elev))
    const tmp = new THREE.Vector3()
    const margin = Math.min(16, w * 0.03)

    // i punti che devono stare nello schermo, per un dato spazio tra le file
    const points = (gap: number) => {
      const half = gap / 2 + (CH * Math.cos(this.lean)) / 2
      this.rowZ = { near: half, far: -half }
      const near: THREE.Vector3[] = []
      const far: THREE.Vector3[] = []
      const extra: THREE.Vector3[] = []
      const ch = CH * Math.cos(this.lean)
      const cy = CH * Math.sin(this.lean)
      for (const row of ['near', 'far'] as const) {
        const list = row === 'near' ? near : far
        for (let lane = 1; lane <= 5; lane++) {
          const x = this.laneX(lane)
          const pz = this.rowZ[row] + ch / 2
          for (const dx of [-CW / 2, CW / 2]) {
            list.push(new THREE.Vector3(x + dx, 0, pz), new THREE.Vector3(x + dx, cy + 0.12, pz - ch))
          }
        }
      }
      for (const side of ['A', 'B'] as Seat[]) {
        const d = this.deckPos(side)
        extra.push(new THREE.Vector3(d.x - CW / 2, 0.3, d.z - CH / 2), new THREE.Vector3(d.x + CW / 2, 0, d.z + CH / 2))
        for (const i of [0, 1]) if (this.propShown(i)) extra.push(this.propPos(side, i).add(new THREE.Vector3(0, 1.15, 0)), this.propPos(side, i))
      }
      return { near, far, extra }
    }
    const measure = (pts: ReturnType<typeof points>, d: number) => {
      cam.position.copy(this.look).addScaledVector(dir, d)
      cam.lookAt(this.look)
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      let minX = Infinity
      let maxX = -Infinity
      let minY = Infinity
      let maxY = -Infinity
      let farBottom = -Infinity
      let nearTop = Infinity
      const proj = (p: THREE.Vector3) => {
        tmp.copy(p).project(cam)
        const px = ((tmp.x + 1) / 2) * w
        const py = ((1 - tmp.y) / 2) * h
        minX = Math.min(minX, px)
        maxX = Math.max(maxX, px)
        minY = Math.min(minY, py)
        maxY = Math.max(maxY, py)
        return py
      }
      for (const p of pts.far) farBottom = Math.max(farBottom, proj(p))
      for (const p of pts.near) nearTop = Math.min(nearTop, proj(p))
      for (const p of pts.extra) proj(p)
      return { minX, maxX, minY, maxY, gapPx: nearTop - farBottom, farBottom, nearTop }
    }
    const fitsAt = (pts: ReturnType<typeof points>, d: number) => {
      const m = measure(pts, d)
      return m.minX >= margin && m.maxX <= w - margin && m.maxY - m.minY <= availH
    }
    let best = { gap: 0.5, d: 14 }
    for (let gap = 0.35; gap <= 6; gap += 0.1) {
      const pts = points(gap)
      let lo = 3
      let hi = 120
      for (let i = 0; i < 26; i++) {
        const mid = (lo + hi) / 2
        if (fitsAt(pts, mid)) hi = mid
        else lo = mid
      }
      best = { gap, d: hi }
      if (measure(pts, hi).gapPx >= b.gap) break
    }
    const pts = points(best.gap)
    this.dist = best.d
    const m = measure(pts, best.d)
    // in verticale: il tavolo al centro dello spazio libero
    const want = b.top + availH / 2
    const shift = want - (m.minY + m.maxY) / 2
    cam.setViewOffset(w, h, 0, -shift, w, h)
    cam.updateProjectionMatrix()

    // le corsie incise, i mazzi, le torce e i piloni nelle nuove posizioni
    const ch = CH * Math.cos(this.lean)
    for (const side of ['A', 'B'] as Seat[]) {
      const s = this.sides[side]
      s.frames.forEach((f, i) => {
        const fw = CW + 0.18
        const fd = ch + 0.22
        const outline = (ww: number, dd: number) => {
          const cx = ww * 0.06
          const cz = dd * 0.06
          const sh = new THREE.Shape()
          sh.moveTo(-ww / 2 + cx, -dd / 2)
          sh.lineTo(ww / 2 - cx, -dd / 2)
          sh.lineTo(ww / 2, -dd / 2 + cz)
          sh.lineTo(ww / 2, dd / 2 - cz)
          sh.lineTo(ww / 2 - cx, dd / 2)
          sh.lineTo(-ww / 2 + cx, dd / 2)
          sh.lineTo(-ww / 2, dd / 2 - cz)
          sh.lineTo(-ww / 2, -dd / 2 + cz)
          sh.closePath()
          return sh
        }
        const shape = outline(fw, fd)
        shape.holes.push(outline(fw - 0.05, fd - 0.05))
        f.geometry.dispose()
        f.geometry = new THREE.ShapeGeometry(shape)
        const c = this.slotCenter(side, i + 1)
        f.position.set(c.x, 0.003, c.z)
      })
      const d = this.deckPos(side)
      s.deck.position.set(d.x, 0, d.z)
      s.deck.geometry.dispose()
      s.deck.geometry = new THREE.BoxGeometry(CW, 1, CH).translate(0, 0.5, 0)
      s.props.slice(0, 2).forEach((p, i) => {
        p.position.copy(this.propPos(side, i))
        p.visible = this.propShown(i)
      })
      const near = this.rowOf(side) === 'near'
      s.edge.position.set(0, 0.005, this.rowZ[this.rowOf(side)] + (near ? 1 : -1) * (ch / 2 + 0.5))
    }

    // dove cadono le corsie sullo schermo, per l'HTML sopra
    const slots = { A: [] as SlotRect[], B: [] as SlotRect[] }
    for (const side of ['A', 'B'] as Seat[]) {
      for (let lane = 1; lane <= 5; lane++) {
        const x = this.laneX(lane)
        const pz = this.pivotZ(side)
        const corners = [
          new THREE.Vector3(x - CW / 2, 0, pz),
          new THREE.Vector3(x + CW / 2, 0, pz),
          new THREE.Vector3(x - CW / 2, CH * Math.sin(this.lean), pz - ch),
          new THREE.Vector3(x + CW / 2, CH * Math.sin(this.lean), pz - ch),
        ].map((p) => p.project(cam))
        const xs = corners.map((p) => ((p.x + 1) / 2) * w)
        const ys = corners.map((p) => ((1 - p.y) / 2) * h)
        const r = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
        slots[side].push(r)
      }
    }
    this.opts.onLayout({ axisY: (m.farBottom + m.nearTop) / 2 + shift, slots })
  }

  // ---------- animazione ----------
  private frame = () => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.frame)
    this.timer.update()
    const dt = Math.min(0.05, this.timer.getDelta())
    const now = performance.now()
    const t = now / 1000
    const game = this.game
    const beat = this.beat
    const calm = this.opts.calm

    // camera, con la scossa dei colpi alla vita
    const dir = new THREE.Vector3(0, Math.sin(this.elev), Math.cos(this.elev))
    this.camera.position.copy(this.look).addScaledVector(dir, this.dist)
    this.camera.lookAt(this.look)
    if (this.shake > 0.001 && !calm) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake
      this.camera.position.y += (Math.random() - 0.5) * this.shake
      this.shake *= Math.pow(0.002, dt)
    } else if (!calm) {
      // un respiro lentissimo, perché il tavolo non sembri una foto
      this.camera.position.x += Math.sin(t * 0.21) * 0.05
      this.camera.position.y += Math.sin(t * 0.17) * 0.03
    }

    if (game) {
      // fiamme e occhi che tremano
      for (const side of ['A', 'B'] as Seat[]) {
        const s = this.sides[side]
        const torch = s.faction === 'umani'
        s.lights.forEach((l, i) => {
          const n = Math.sin(t * 11 + i * 3) * 0.5 + Math.sin(t * 23 + i) * 0.3 + Math.sin(t * 5.3 + i * 7) * 0.2
          l.intensity = torch ? 4.6 + (calm ? 0 : n * 1.3) : 3 + (calm ? 0 : Math.sin(t * 1.7 + i) * 0.5)
        })
        s.flames.forEach((f, i) => {
          if (calm) return
          const n = 1 + Math.sin(t * (torch ? 13 : 2) + i * 1.7) * (torch ? 0.12 : 0.08)
          if (torch) f.scale.set((i % 2 ? 0.2 : 0.5) * n, (i % 2 ? 0.3 : 0.7) * (2 - n), 1)
          else f.material.opacity = 0.75 + (n - 1) * 3
        })
        s.edgeHit = Math.max(0, s.edgeHit - dt * 1.6)
        s.edge.material.opacity = 0.1 + s.edgeHit * 0.9
        s.edge.material.color.copy(COLOR[s.faction]).lerp(EMBER, clamp01(s.edgeHit * 1.5))
      }
      // polvere che sale: braci dal lato umano, scintille di dati da quello artificiale
      this.moteTimer -= dt
      if (!calm && this.moteTimer <= 0) {
        this.moteTimer = 0.12
        for (const side of ['A', 'B'] as Seat[]) {
          const c = this.slotCenter(side, 1 + Math.floor(Math.random() * 5), 0.05)
          c.x += (Math.random() - 0.5) * 1.2
          c.z += (Math.random() - 0.5) * 1.6
          const torch = this.sides[side].faction === 'umani'
          this.motes.emit(c, torch ? new THREE.Color('#ff8a3c') : new THREE.Color('#4fc3cc'), 1, { speed: 0.05, up: torch ? 0.35 : 0.22, life: 3.2, gravity: -0.02, spread: 0.2 })
        }
      }
      this.seam.material.opacity = 0.32 + (calm ? 0 : Math.sin(t * 1.3) * 0.06 + Math.sin(t * 7.1) * 0.03)

      const p = beat ? clamp01((now - this.beatStart) / this.duration) : 1
      const impactAt = this.beatStart + this.duration * IMPACT_AT

      // l'impatto, una volta per colpo
      if (beat && now >= impactAt) {
        beat.strikes.forEach((s, i) => {
          if (this.fired.has(i)) return
          this.fired.add(i)
          const at = this.slotCenter(s.to.side, s.to.lane, 0.55)
          if (!calm) {
            this.sparks.emit(at, EMBER, s.killed ? 70 : 46, { speed: 2.6, up: 1.4, life: 0.7, gravity: 3.2, spread: 0.3 })
            this.sparks.emit(at, new THREE.Color('#fff2dc'), 14, { speed: 4, up: 1, life: 0.3, gravity: 0, spread: 0.1 })
          }
          this.flash.position.copy(at).setY(1.1)
          this.flashLeft = 1
          if (s.spill > 0) {
            this.sides[s.to.side].edgeHit = 1
            this.shake = Math.min(0.4, 0.12 + s.spill / 8000)
            if (!calm) {
              const away = new THREE.Vector3(0, 0.2, this.rowOf(s.to.side) === 'near' ? 2.4 : -2.4)
              this.sparks.emit(at, EMBER, 40, { speed: 0.6, up: 0.4, life: 0.9, gravity: 0.4, spread: 0.4, dir: away })
            }
          }
        })
      }
      this.flashLeft = Math.max(0, this.flashLeft - dt * 3.2)
      this.flash.intensity = this.flashLeft * this.flashLeft * 30

      // le carte
      const focus = beat?.focus ?? []
      const inFocus = (k: LaneKey) => focus.some((f) => f.side === k.side && f.lane === k.lane)
      for (const c of this.cards.values()) this.pose(c, now, p, beat, focus.length > 0 && !inFocus(c), inFocus(c), dt)
      this.leaving = this.leaving.filter((c) => {
        const u = (now - c.leftAt!) / (LEAVE_MS / this.speed)
        if (u >= 1) {
          this.dropCard(c)
          return false
        }
        this.pose(c, now, p, null, false, false, dt)
        c.group.position.y -= easeIn(u) * 1.8
        c.glow.material.opacity = 0
        c.shadow.material.opacity *= 1 - u
        return true
      })
      const inHand: Record<Seat, number> = { A: 0, B: 0 }
      for (const [key, x] of this.supports) {
        const slot = x.state === 'mano' || x.state === 'pesca' || x.state === 'brucia' ? inHand[x.side]++ : 0
        if (!this.poseSupport(x, now, t, dt, slot)) {
          this.dropSupport(x)
          this.supports.delete(key)
        }
      }
    }

    this.sparks.update(dt)
    this.motes.update(dt)
    this.renderer.render(this.scene, this.camera)
  }

  private pose(c: CardObj, now: number, p: number, beat: Beat | null, dimmed: boolean, focused: boolean, dt: number) {
    const game = this.game!
    const calm = this.opts.calm
    const side = c.side
    const restX = this.laneX(c.lane)
    const restZ = this.pivotZ(side)
    let x = restX
    let y = 0.012
    let z = restZ
    let rx = -Math.PI / 2 + this.lean
    let rz = 0
    let glow = 0
    let glowColor = COLOR[game.factions[side]]

    const age = now - c.bornAt
    if (age < 0) {
      c.group.visible = false
      c.glow.visible = false
      c.shadow.visible = false
      return
    }
    c.group.visible = c.glow.visible = c.shadow.visible = true

    // dal mazzo alla corsia, girandosi
    const spawn = SPAWN_MS / this.speed
    if (age < spawn && !calm) {
      const f = this.fromDeck(side, age / spawn, { x: restX, y, z: restZ, rx })
      x = f.x
      y = f.y
      z = f.z
      rx = f.rx
      rz = f.rz
    }

    const key: LaneKey = { side, lane: c.lane }
    if (beat) {
      // chi attaccherà in questo turno
      if (beat.kind === 'mani' && beat.attackers[side].includes(c.lane)) {
        y += 0.05 + (calm ? 0 : Math.sin(p * Math.PI) * 0.06)
        rx += calm ? 0.06 : 0.06 + Math.sin(p * Math.PI) * 0.1
        glow = 0.85
      }
      // un effetto speciale: la carta si solleva e brilla
      if (beat.kind === 'effetti' && focused && c.diedAt === null) {
        y += calm ? 0 : Math.sin(p * Math.PI) * 0.22
        glow = 0.75 * Math.sin(Math.max(0.15, p) * Math.PI)
      }
      for (const s of beat.strikes) {
        // l'attaccante: rincorsa, scatto verso il bersaglio, ritorno
        if (s.from.side === key.side && s.from.lane === key.lane) {
          glow = 1
          if (calm) continue
          const tx = this.laneX(s.to.lane)
          const tz = this.pivotZ(s.to.side)
          const hitX = lerp(restX, tx, 0.7)
          const hitZ = lerp(restZ, tz, 0.7) + (this.rowOf(side) === 'near' ? 0.25 : -0.35)
          if (p < 0.34) {
            const k = ease(p / 0.34)
            y += 0.4 * k
            rx += 0.24 * k
          } else if (p < IMPACT_AT) {
            const k = easeIn((p - 0.34) / (IMPACT_AT - 0.34))
            x = lerp(restX, hitX, k)
            z = lerp(restZ, hitZ, k)
            y += 0.4 + Math.sin(k * Math.PI) * 0.3
            rx += 0.24 * (1 - k)
            rz = (tx - restX) * -0.06 * k
          } else if (p < 0.76) {
            const k = ease((p - IMPACT_AT) / (0.76 - IMPACT_AT))
            x = lerp(hitX, restX, k)
            z = lerp(hitZ, restZ, k)
            y += 0.4 * (1 - k)
          }
        }
        // il bersaglio: mirato prima, trema dopo
        if (s.to.side === key.side && s.to.lane === key.lane) {
          glowColor = EMBER
          if (p < IMPACT_AT) glow = Math.max(glow, 0.5 + 0.3 * Math.sin(now / 90))
          else {
            const u = (p - IMPACT_AT) / 0.3
            if (u < 1) {
              glow = Math.max(glow, 1 - u)
              if (!calm) {
                x += Math.sin(u * 40) * 0.07 * (1 - u)
                rz += Math.sin(u * 33) * 0.05 * (1 - u)
              }
            }
          }
        }
      }
    }

    // distrutta: perde le forze e cade sul tavolo
    let gray = 0
    if (c.diedAt !== null) {
      const u = calm ? 1 : ease((now - c.diedAt) / (FALL_MS / this.speed))
      rx = lerp(rx, -Math.PI / 2, u)
      rz += c.fallZ * u
      // si solleva un attimo e ricade sul tavolo, girandosi
      y = lerp(y, 0.014, u) + (calm ? 0 : Math.sin(u * Math.PI) * 0.22 * (1 - u))
      gray = u
      glow *= 1 - u
    }

    c.group.position.set(x, y, z)
    c.group.rotation.set(rx, 0, rz)

    // focus e luce
    const dimTo = dimmed ? 0.42 : 1
    c.dim += (dimTo - c.dim) * Math.min(1, dt * 8)
    const lit = c.dim * (1 - gray * 0.55)
    for (const m of [c.face.material, c.back.material]) {
      m.color.setRGB(lit * (1 - gray * 0.25), lit * (1 - gray * 0.2), lit * (1 - gray * 0.1))
      m.emissiveIntensity = 0.55 * lit * (1 - gray * 0.5)
    }
    c.glowNow += (glow - c.glowNow) * Math.min(1, dt * 10)
    c.glow.material.opacity = c.glowNow * 0.85
    c.glow.material.color.copy(glowColor)
    const mid = z - (CH * Math.cos(this.lean)) / 2
    c.glow.position.set(x, 0.006, mid)
    // l'ombra si allarga e sbiadisce quando la carta si alza
    const lift = Math.max(0, y - 0.012)
    c.shadow.position.set(x, 0.007, mid)
    c.shadow.scale.setScalar(0.62 + lift * 0.25)
    c.shadow.material.opacity = 0.75 * Math.max(0, 1 - lift * 0.6)
  }

  /** Ferma le animazioni e libera la memoria della scheda video. Dopo, la scena non si usa più. */
  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.timer.dispose()
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    for (const c of [...this.cards.values(), ...this.leaving]) this.dropCard(c)
    for (const x of this.supports.values()) this.dropSupport(x)
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry && m.geometry !== this.planeGeo && m.geometry !== this.glowGeo) m.geometry.dispose()
      const mat = (m as { material?: THREE.Material | THREE.Material[] }).material
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    })
    for (const d of [this.planeGeo, this.glowGeo, this.glowTex, this.shadowTex, this.dotTex, this.lineTex, this.burnTex, this.backTex, ...this.disposables]) d.dispose()
    this.renderer.dispose()
  }
}
