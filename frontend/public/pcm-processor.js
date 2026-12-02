class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.buffer = [];
    this.chunkSamples = 1600; // ~100ms at 16kHz
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channelData = input[0];
    if (!channelData || channelData.length === 0) return true;

    const inputRate = sampleRate;
    if (inputRate === this.targetRate) {
      for (let i = 0; i < channelData.length; i++) {
        this.buffer.push(channelData[i]);
      }
    } else {
      const ratio = inputRate / this.targetRate;
      let offset = 0;
      while (offset < channelData.length) {
        const idx = Math.floor(offset);
        this.buffer.push(channelData[idx]);
        offset += ratio;
      }
    }

    while (this.buffer.length >= this.chunkSamples) {
      const slice = this.buffer.splice(0, this.chunkSamples);
      const pcm16 = new Int16Array(slice.length);
      let energy = 0;
      for (let i = 0; i < slice.length; i++) {
        const s = Math.max(-1, Math.min(1, slice[i]));
        energy += s * s;
        pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      const rms = Math.sqrt(energy / slice.length);
      this.port.postMessage({ pcm16: pcm16.buffer, rms }, [pcm16.buffer]);
    }

    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
