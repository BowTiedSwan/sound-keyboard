// Send loudness plus a compact spectral fingerprint per 20 ms window.
const BANDS = [100, 200, 400, 800, 1600, 3200, 6400, 10000, 16000]

class Level extends AudioWorkletProcessor {
  constructor() {
    super()
    this.hop = Math.max(128, Math.round(sampleRate / 50))
    this.size = 2 ** Math.ceil(Math.log2(Math.max(1024, this.hop)))
    this.buf = new Float32Array(this.size)
    this.count = 0
    this.window = new Float32Array(this.size)
    for (let i = 0; i < this.size; i++)
      this.window[i] = .5 - .5 * Math.cos(2 * Math.PI * i / (this.size - 1))
    this.re = new Float32Array(this.size)
    this.im = new Float32Array(this.size)
    this.rev = new Uint16Array(this.size)
    const bits = Math.log2(this.size)
    for (let i = 0; i < this.size; i++) {
      let r = 0
      for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b)
      this.rev[i] = r
    }
    this.bands = new Float32Array(BANDS.length - 1)
    this.binBand = new Uint8Array(this.size / 2 + 1)
    for (let b = 1; b <= this.size / 2; b++) {
      const f = b * sampleRate / this.size
      let k = 0
      while (k < BANDS.length - 2 && f > BANDS[k + 1]) k++
      this.binBand[b] = f < BANDS[0] || f > BANDS[BANDS.length - 1] ? 255 : k
    }
  }
  process([input]) {
    const channel = input[0]
    if (!channel) return true
    for (const sample of channel) {
      this.buf[this.count++] = sample
      if (this.count === this.size) {
        this.measure()
        this.buf.copyWithin(0, this.hop)
        this.count = this.size - this.hop
      }
    }
    return true
  }
  measure() {
    const { size: n, hop, buf, window, re, im, bands, binBand } = this
    let energy = 0, peak = 0
    for (let i = 0; i < n; i++) {
      const s = buf[i]
      if (i >= n - hop) {
        energy += s * s
        const level = Math.abs(s)
        if (level > peak) peak = level
      }
      re[i] = s * window[i]
      im[i] = 0
    }
    this.fft()
    bands.fill(0)
    let total = 0, weighted = 0
    for (let b = 1; b <= n / 2; b++) {
      const k = binBand[b]
      if (k === 255) continue
      const power = re[b] * re[b] + im[b] * im[b]
      bands[k] += power
      total += power
      weighted += power * b
    }
    const centroid = total ? weighted / total * sampleRate / n : 0
    if (total) for (let k = 0; k < bands.length; k++) bands[k] /= total
    this.port.postMessage({ level: Math.sqrt(energy / hop), peak, centroid, bands })
  }
  fft() {
    const { size: n, re, im, rev } = this
    for (let i = 0; i < n; i++) {
      const j = rev[i]
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t
        t = im[i]; im[i] = im[j]; im[j] = t
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1
      const angle = -2 * Math.PI / len
      const wr = Math.cos(angle), wi = Math.sin(angle)
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0
        for (let j = 0; j < half; j++) {
          const a = i + j, b = a + half
          const br = re[b] * cr - im[b] * ci
          const bi = re[b] * ci + im[b] * cr
          re[b] = re[a] - br
          im[b] = im[a] - bi
          re[a] += br
          im[a] += bi
          const t = cr * wr - ci * wi
          ci = cr * wi + ci * wr
          cr = t
        }
      }
    }
  }
}
registerProcessor('level', Level)
