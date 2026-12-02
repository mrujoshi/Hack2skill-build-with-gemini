function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export class PcmAudioEngine {
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private noiseGainNode: GainNode | null = null;
  private noiseSourceNode: AudioBufferSourceNode | null = null;
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private muted = false;

  async startCapture(options: {
    onPcmChunk: (base64Pcm16: string) => void;
    onLevel: (rms: number) => void;
    noiseLevel?: number;
  }): Promise<void> {
    await this.stopCapture();

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    this.captureCtx = new AudioContext({ sampleRate: 16000 });
    await this.captureCtx.audioWorklet.addModule("/pcm-processor.js");

    const micSource = this.captureCtx.createMediaStreamSource(this.mediaStream);
    const mixDestination = this.captureCtx.createGain();
    mixDestination.gain.value = 1.0;

    // Synthesize realistic warehouse floor noise (conveyor rumble + tape/ambient)
    const bufferSize = this.captureCtx.sampleRate * 3;
    const noiseBuffer = this.captureCtx.createBuffer(
      1,
      bufferSize,
      this.captureCtx.sampleRate
    );
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      // Add subtle periodic mechanical pulse
      const conveyorHum = 0.04 * Math.sin((2 * Math.PI * 110 * i) / this.captureCtx.sampleRate);
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.06 + conveyorHum;
    }

    this.noiseSourceNode = this.captureCtx.createBufferSource();
    this.noiseSourceNode.buffer = noiseBuffer;
    this.noiseSourceNode.loop = true;

    this.noiseGainNode = this.captureCtx.createGain();
    this.noiseGainNode.gain.value = options.noiseLevel ?? 0;

    this.noiseSourceNode.connect(this.noiseGainNode);
    this.noiseGainNode.connect(mixDestination);
    this.noiseSourceNode.start();

    micSource.connect(mixDestination);

    this.workletNode = new AudioWorkletNode(
      this.captureCtx,
      "pcm-capture-processor"
    );

    this.workletNode.port.onmessage = (event) => {
      if (this.muted) {
        options.onLevel(0);
        return;
      }
      const { pcm16, rms } = event.data as { pcm16: ArrayBuffer; rms: number };
      options.onLevel(rms);
      options.onPcmChunk(arrayBufferToBase64(pcm16));
    };

    mixDestination.connect(this.workletNode);
    // Keep audio graph active without feeding mic back to speakers
    const silentGain = this.captureCtx.createGain();
    silentGain.gain.value = 0;
    this.workletNode.connect(silentGain);
    silentGain.connect(this.captureCtx.destination);
  }

  setNoiseLevel(level: number): void {
    if (this.noiseGainNode && this.captureCtx) {
      this.noiseGainNode.gain.setTargetAtTime(
        Math.max(0, Math.min(1, level)),
        this.captureCtx.currentTime,
        0.05
      );
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  async stopCapture(): Promise<void> {
    try {
      this.noiseSourceNode?.stop();
    } catch {
      // ignore
    }
    this.noiseSourceNode = null;
    this.noiseGainNode = null;
    this.workletNode?.disconnect();
    this.workletNode = null;
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    if (this.captureCtx) {
      await this.captureCtx.close();
      this.captureCtx = null;
    }
  }

  enqueuePlaybackPcm(base64Pcm: string, mimeType = "audio/pcm;rate=24000"): void {
    const rateMatch = mimeType.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;

    if (!this.playbackCtx || this.playbackCtx.state === "closed") {
      this.playbackCtx = new AudioContext({ sampleRate });
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
    if (this.playbackCtx.state === "suspended") {
      this.playbackCtx.resume().catch(() => {});
    }

    const int16 = base64ToInt16Array(base64Pcm);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = this.playbackCtx.createBuffer(1, float32.length, sampleRate);
    audioBuffer.copyToChannel(float32, 0);

    const source = this.playbackCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.playbackCtx.destination);

    const now = this.playbackCtx.currentTime;
    if (this.nextPlayTime < now) {
      this.nextPlayTime = now + 0.02;
    }
    source.start(this.nextPlayTime);
    this.nextPlayTime += audioBuffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };
  }

  interruptPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore already stopped
      }
    }
    this.activeSources.clear();
    if (this.playbackCtx) {
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
  }

  async dispose(): Promise<void> {
    this.interruptPlayback();
    await this.stopCapture();
    if (this.playbackCtx) {
      await this.playbackCtx.close();
      this.playbackCtx = null;
    }
  }
}
