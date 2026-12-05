<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { Check } from 'lucide-vue-next'

const emit = defineEmits<{ done: [] }>()

/** 与 ActivationModal 试用提示中的解锁权益保持一致 */
const benefits = [
  '导出视频无水印',
  '声音克隆',
  '第三方集成等高级功能'
]

const cvsRef = ref<HTMLCanvasElement | null>(null)
const visible = ref(false)
let closing = false
let autoTimer: number | undefined

function close() {
  if (closing) return
  closing = true
  visible.value = false
  stopFireworks()
  // 等淡出动画播完再卸载
  setTimeout(() => emit('done'), 260)
}

onMounted(() => {
  visible.value = true
  startFireworks()
  autoTimer = window.setTimeout(close, 5600)
})

onUnmounted(() => {
  stopFireworks()
  if (autoTimer) window.clearTimeout(autoTimer)
})

/* ---------- 手写 canvas 烟花（无第三方依赖） ---------- */

interface Rocket {
  x: number
  y: number
  vy: number
  targetY: number
  color: string
}
interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  color: string
  size: number
}

const COLORS = ['#FFD166', '#00c2cc', '#EF476F', '#B388FF', '#06D6A0', '#FF9E00']
const rockets: Rocket[] = []
const particles: Particle[] = []
let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let launchTimer: number | undefined
let running = false

function launch() {
  const cvs = cvsRef.value
  if (!cvs) return
  rockets.push({
    x: cvs.width * (0.15 + Math.random() * 0.7),
    y: cvs.height,
    vy: -(cvs.height * 0.012 + Math.random() * cvs.height * 0.004),
    targetY: cvs.height * (0.12 + Math.random() * 0.3),
    color: COLORS[Math.floor(Math.random() * COLORS.length)]
  })
}

function explode(r: Rocket) {
  const count = 60 + Math.floor(Math.random() * 30)
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2
    const speed = 1.5 + Math.random() * 4
    particles.push({
      x: r.x,
      y: r.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0,
      maxLife: 60 + Math.random() * 40,
      // 混一些金色，视觉更喜庆
      color: Math.random() < 0.25 ? '#FFD166' : r.color,
      size: 1.5 + Math.random() * 1.5
    })
  }
}

function tick() {
  const cvs = cvsRef.value
  if (!ctx || !cvs) return

  // 用 destination-out 淡出旧帧，保留透明背景的同时产生拖尾
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.fillRect(0, 0, cvs.width, cvs.height)
  ctx.globalCompositeOperation = 'lighter'

  // 上升的礼花弹
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i]
    r.y += r.vy
    ctx.globalAlpha = 1
    ctx.fillStyle = r.color
    ctx.beginPath()
    ctx.arc(r.x, r.y, 2, 0, Math.PI * 2)
    ctx.fill()
    if (r.y <= r.targetY) {
      explode(r)
      rockets.splice(i, 1)
    }
  }

  // 爆炸粒子
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.life++
    if (p.life >= p.maxLife) {
      particles.splice(i, 1)
      continue
    }
    p.x += p.vx
    p.y += p.vy
    p.vy += 0.045 // 重力
    p.vx *= 0.985
    p.vy *= 0.985
    // 闪烁
    const alpha = (1 - p.life / p.maxLife) * (0.7 + 0.3 * Math.sin(p.life * 0.3))
    ctx.globalAlpha = Math.max(alpha, 0)
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  if (running) raf = window.requestAnimationFrame(tick)
}

function startFireworks() {
  const cvs = cvsRef.value
  if (!cvs) return
  // 覆盖全屏（DPR 取 1 即可，视觉够用且性能更好）
  cvs.width = cvs.clientWidth || window.innerWidth
  cvs.height = cvs.clientHeight || window.innerHeight
  ctx = cvs.getContext('2d')

  running = true
  // 开场三连发，营造密集的开场爆发
  launch()
  launch()
  launch()
  launchTimer = window.setInterval(launch, 480)
  raf = window.requestAnimationFrame(tick)
}

function stopFireworks() {
  running = false
  if (launchTimer) window.clearInterval(launchTimer)
  window.cancelAnimationFrame(raf)
  rockets.length = 0
  particles.length = 0
  ctx = null
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="celebration" @click="close">
      <canvas ref="cvsRef" class="fireworks" />
      <div class="panel">
        <div class="emoji">🎉</div>
        <div class="title">恭喜，已解锁完整版！</div>
        <div class="sub">转映 Pro 已就绪，以下能力即刻生效</div>
        <ul class="benefits">
          <li
            v-for="(b, i) in benefits"
            :key="b"
            :style="{ animationDelay: `${0.45 + i * 0.28}s` }"
          >
            <span class="check"><Check :size="15" /></span>
            <span class="text">{{ b }}</span>
          </li>
        </ul>
        <div class="close-hint">点击任意位置继续</div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.celebration {
  position: fixed;
  inset: 0;
  z-index: 2000; /* 盖过 BaseModal(z-index:1000) */
  background: rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  animation: overlay-in 0.25s ease both;
}
.fireworks {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.panel {
  position: relative;
  text-align: center;
  color: #fff;
  max-width: 380px;
  padding: 0 24px;
}
.emoji {
  font-size: 52px;
  line-height: 1;
  animation: emoji-in 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.title {
  margin-top: 14px;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 1px;
  animation: title-in 0.5s 0.12s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.sub {
  margin-top: 10px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
  animation: fade-up 0.5s 0.25s ease both;
}
.benefits {
  margin-top: 26px;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.benefits li {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 15px;
  animation: fade-up 0.45s ease both;
  opacity: 0;
}
.check {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: rgba(6, 214, 160, 0.25);
  color: #06d6a0;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.text {
  color: rgba(255, 255, 255, 0.92);
}
.close-hint {
  margin-top: 34px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
  animation: fade-up 0.5s 1.8s ease both;
  opacity: 0;
}

@keyframes overlay-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes emoji-in {
  from { opacity: 0; transform: scale(0.3) rotate(-20deg); }
  to { opacity: 1; transform: scale(1) rotate(0deg); }
}
@keyframes title-in {
  from { opacity: 0; transform: scale(0.8); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes fade-up {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
/* benefits 的 opacity:0 与动画 both 模式配合，入场前隐藏、动画结束后保持终态 */
</style>
