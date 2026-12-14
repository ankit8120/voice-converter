/**
 * Low-latency Web Audio engine for Gemini Live Translation.
 * - Captures microphone input as 16kHz 16-bit little-endian PCM (base64).
 * - Plays model output as 24kHz 16-bit little-endian PCM with gapless scheduling.
 */

export function downsampleTo16kHz(samples: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000) return samples;
  const ratio = sourceRate / 16000;
  const newLength = Math.max(1, Math.floor(samples.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[idx] ?? 0;
    const s1 = samples[Math.min(idx + 1, samples.length - 1)] ?? s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

export function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * 4));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export class LiveAudioEngine {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private outputGainNode: GainNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private speakerVolume = 1;
  private speakerMuted = false;

  async start(onPcmChunk: (base64Pcm16k: string) => void): Promise<void> {
    this.stop();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Microphone capture is not supported in this browser.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.mediaStream = stream;

    // 16kHz AudioContext for microphone capture
    const inputCtx = new AudioContext({ sampleRate: 16000 });
    this.inputCtx = inputCtx;
    if (inputCtx.state === "suspended") {
      await inputCtx.resume();
    }

    // 24kHz AudioContext for gapless model output playback
    const outputCtx = new AudioContext({ sampleRate: 24000 });
    this.outputCtx = outputCtx;
    if (outputCtx.state === "suspended") {
      await outputCtx.resume();
    }

    // Output audio graph: sources -> outputGainNode -> outputAnalyser -> destination
    const outputGain = outputCtx.createGain();
    outputGain.gain.value = this.speakerMuted ? 0 : this.speakerVolume;
    const outputAnalyser = outputCtx.createAnalyser();
    outputAnalyser.fftSize = 128;
    outputAnalyser.smoothingTimeConstant = 0.72;
    outputGain.connect(outputAnalyser);
    outputAnalyser.connect(outputCtx.destination);
    this.outputGainNode = outputGain;
    this.outputAnalyser = outputAnalyser;

    // Input audio graph: mic -> inputAnalyser & processor -> silentGain(0) -> destination
    const source = inputCtx.createMediaStreamSource(stream);
    const inputAnalyser = inputCtx.createAnalyser();
    inputAnalyser.fftSize = 128;
    inputAnalyser.smoothingTimeConstant = 0.72;
    source.connect(inputAnalyser);

    const processor = inputCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = inputCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(inputCtx.destination);

    processor.onaudioprocess = (event) => {
      const channelData = event.inputBuffer.getChannelData(0);
      const resampled = downsampleTo16kHz(channelData, inputCtx.sampleRate);
      const base64 = float32ToPcm16Base64(resampled);
      onPcmChunk(base64);
    };

    this.sourceNode = source;
    this.inputAnalyser = inputAnalyser;
    this.processorNode = processor;
    this.silentGainNode = silentGain;
    this.nextStartTime = 0;
  }

  playChunk(base64Pcm24k: string): void {
    const ctx = this.outputCtx;
    const dest = this.outputGainNode;
    if (!ctx || !dest) return;

    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const float32 = pcm16Base64ToFloat32(base64Pcm24k);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(dest);

    const now = ctx.currentTime;
    const startTime = Math.max(now + 0.01, this.nextStartTime);
    source.start(startTime);
    this.nextStartTime = startTime + audioBuffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };
  }

  clearPlaybackQueue(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
  }

  setSpeakerVolume(volume: number): void {
    this.speakerVolume = Math.max(0, Math.min(1, volume));
    if (this.outputGainNode && this.outputCtx) {
      this.outputGainNode.gain.setTargetAtTime(
        this.speakerMuted ? 0 : this.speakerVolume,
        this.outputCtx.currentTime,
        0.02
      );
    }
  }

  setSpeakerMuted(muted: boolean): void {
    this.speakerMuted = muted;
    if (this.outputGainNode && this.outputCtx) {
      this.outputGainNode.gain.setTargetAtTime(
        this.speakerMuted ? 0 : this.speakerVolume,
        this.outputCtx.currentTime,
        0.02
      );
    }
  }

  getInputLevels(barCount = 24): number[] {
    return this.sampleBars(this.inputAnalyser, barCount);
  }

  getOutputLevels(barCount = 24): number[] {
    return this.sampleBars(this.outputAnalyser, barCount);
  }

  isOutputPlaying(): boolean {
    return this.activeSources.size > 0;
  }

  private sampleBars(analyser: AnalyserNode | null, barCount: number): number[] {
    if (!analyser) return new Array<number>(barCount).fill(0);
    const freqData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(freqData);
    const step = Math.max(1, Math.floor(freqData.length / barCount));
    const bars: number[] = [];
    for (let i = 0; i < barCount; i++) {
      let sum = 0;
      const start = i * step;
      const end = Math.min(freqData.length, start + step);
      for (let j = start; j < end; j++) {
        sum += freqData[j];
      }
      const avg = end > start ? sum / (end - start) : 0;
      bars.push(Math.min(1, avg / 210));
    }
    return bars;
  }

  stop(): void {
    this.clearPlaybackQueue();

    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.processorNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // Ignore
      }
      this.silentGainNode = null;
    }

    this.inputAnalyser = null;
    this.outputAnalyser = null;
    this.outputGainNode = null;

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.inputCtx) {
      void this.inputCtx.close();
      this.inputCtx = null;
    }

    if (this.outputCtx) {
      void this.outputCtx.close();
      this.outputCtx = null;
    }
  }
}
