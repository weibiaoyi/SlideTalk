<!--
  SlideTalk - PPT 视频制作工具 (https://github.com/weibiaoyi/SlideTalk)
  Copyright (C) 2026 魏彪毅 (weibiaoyi)

  This program is free software: you can redistribute it and/or modify
  it under the terms of the GNU Affero General Public License as published
  by the Free Software Foundation, either version 3 of the License, or
  (at your option) any later version.

  This program is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
  GNU Affero General Public License for more details.

  You should have received a copy of the GNU Affero General Public License
  along with this program. If not, see <https://www.gnu.org/licenses/>.
-->

<script setup lang="ts">
import { ref, watch, nextTick } from 'vue'
import { Play, Pause } from 'lucide-vue-next'
import { useToast } from '@/composables/useToast'

const props = defineProps<{ src: string; autoPlay?: boolean; volume?: number }>()
const toast = useToast()

const audioRef = ref<HTMLAudioElement | null>(null)
const playing = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const notified = ref(false)

// volume: 0-1，实时设置到 audio 元素
function applyVolume() {
  if (audioRef.value && props.volume !== undefined) {
    audioRef.value.volume = Math.min(1, Math.max(0, props.volume))
  }
}

function formatTime(s: number): string {
  if (!s || isNaN(s)) return '0:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function toggle() {
  if (!audioRef.value) return
  if (playing.value) {
    audioRef.value.pause()
  } else {
    audioRef.value.play().catch(() => {
      // play() 失败也会触发 error 事件
    })
  }
}

function onPlay() { playing.value = true }
function onPause() { playing.value = false }
function onTimeUpdate() {
  if (audioRef.value) currentTime.value = audioRef.value.currentTime
}
function onLoadedMetadata() {
  if (audioRef.value) duration.value = audioRef.value.duration
}
function onError() {
  playing.value = false
  if (!notified.value) {
    notified.value = true
    const reason = audioRef.value?.error?.code
    let msg = '音频加载失败'
    if (reason === 4) msg = '音频格式不支持或源不可访问'
    else if (reason === 1) msg = '加载被中止'
    else if (reason === 2) msg = '网络错误'
    else if (reason === 3) msg = '解码失败'
    toast.error(msg)
  }
}

function onSeek(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  if (audioRef.value) audioRef.value.currentTime = v
  currentTime.value = v
}

// immediate: 首次挂载时也要触发自动播放（否则第一首要手动再点一次）
watch(() => props.src, async () => {
  notified.value = false
  playing.value = false
  currentTime.value = 0
  duration.value = 0
  await nextTick()
  applyVolume()
  if (props.autoPlay) {
    // 失败由 error 事件兜底提示
    audioRef.value?.play().catch(() => {})
  }
}, { immediate: true })

// 音量变化实时生效
watch(() => props.volume, applyVolume)
</script>

<template>
  <div class="audio-player">
    <audio
      ref="audioRef"
      :src="src"
      @play="onPlay"
      @pause="onPause"
      @timeupdate="onTimeUpdate"
      @loadedmetadata="onLoadedMetadata"
      @error="onError"
    />
    <button class="play-btn" :class="{ playing }" @click="toggle">
      <Play v-if="!playing" :size="14" />
      <Pause v-else :size="14" />
    </button>
    <span class="time">{{ formatTime(currentTime) }}</span>
    <input
      type="range"
      class="progress"
      :value="currentTime"
      :max="duration || 100"
      :disabled="!duration"
      @input="onSeek"
    />
    <span class="time">{{ formatTime(duration) }}</span>
  </div>
</template>

<style scoped>
.audio-player {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 12px;
  color: var(--text-2);
}
.play-btn {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  flex-shrink: 0;
  transition: var(--transition);
}
.play-btn:hover { background: var(--primary-2); }
.play-btn.playing { background: var(--bg-4); color: var(--text-1); }
.time {
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
  min-width: 32px;
}
.progress {
  flex: 1;
  -webkit-appearance: none;
  appearance: none;
  height: 4px;
  border-radius: 2px;
  background: var(--bg-4);
  outline: none;
  cursor: pointer;
}
.progress::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--primary-2);
  cursor: pointer;
}
.progress:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
