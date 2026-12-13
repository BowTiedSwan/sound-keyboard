// Only send a loudness value per 20 ms window to the display.
class Level extends AudioWorkletProcessor {
  sum = 0
  samples = 0
  process([input]) {
    if (input[0]) for (const sample of input[0]) {
      this.sum += sample * sample
      if (++this.samples >= sampleRate / 50) {
        this.port.postMessage(Math.sqrt(this.sum / this.samples))
        this.samples = this.sum = 0
      }
    }
    return true
  }
}
registerProcessor('level', Level)
