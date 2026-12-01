"use client";

/**
 * Browser Web Audio utilities for Gemini Live API:
 * - MicStreamer: captures mono mic audio -> 16 kHz 16-bit little-endian PCM (base64)
 * - PcmAudioPlayer: plays 24 kHz 16-bit little-endian PCM chunks with instant barge-in interrupt
 */

const WORKLET_CODE = `
class NetBitePcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(2048);
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }
    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this._buffer[this._offset++] = channel[i];
      if (this._offset >= this._buffer.length) {
        const out = new Float32Array(this._buffer);
        this.port.postMessage(out, [out.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("netbite-pcm-capture", NetBitePcmCaptureProcessor);
`;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function resampleFloat32To16kPcm(
  input: Float32Array,
  inputSampleRate: number
): Int16Array {
  if (inputSampleRate === 16000) {
    const pcm = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const s = Math.max(-1, Math.min(1, input[i]));
      pcm[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
    }
    return pcm;
  }

  const ratio = inputSampleRate / 16000;
  const targetLength = Math.max(1, Math.floor(input.length / ratio));
  const pcm = new Int16Array(targetLength);

  for (let i = 0; i < targetLength; i += 1) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    pcm[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }

  return pcm;
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    sum += s * s;
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 3.5);
}

export class MicStreamer {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private workletUrl: string | null = null;
  private muted = false;
  private stopped = false;

  constructor(
    private readonly onAudioChunk: (base64Pcm16k: string, rms: number) => void,
    private readonly onLevel?: (rms: number) => void
  ) {}

  async start(): Promise<void> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture is not supported in this browser.");
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    try {
      this.audioCtx = new AudioCtx({ sampleRate: 16000 });
    } catch {
      this.audioCtx = new AudioCtx();
    }

    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume();
    }

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.stream);
    this.silentGain = this.audioCtx.createGain();
    this.silentGain.gain.value = 0;
    this.silentGain.connect(this.audioCtx.destination);

    const handleSamples = (floatSamples: Float32Array) => {
      if (this.stopped) return;
      if (this.muted) {
        this.onLevel?.(0);
        return;
      }
      const rms = computeRms(floatSamples);
      this.onLevel?.(rms);
      const pcm = resampleFloat32To16kPcm(
        floatSamples,
        this.audioCtx?.sampleRate ?? 16000
      );
      const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
      this.onAudioChunk(bytesToBase64(bytes), rms);
    };

    if (this.audioCtx.audioWorklet && typeof Blob !== "undefined") {
      try {
        const blob = new Blob([WORKLET_CODE], {
          type: "application/javascript",
        });
        this.workletUrl = URL.createObjectURL(blob);
        await this.audioCtx.audioWorklet.addModule(this.workletUrl);
        if (this.stopped) return;

        this.workletNode = new AudioWorkletNode(
          this.audioCtx,
          "netbite-pcm-capture"
        );
        this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (event.data instanceof Float32Array) {
            handleSamples(event.data);
          }
        };
        this.sourceNode.connect(this.workletNode);
        this.workletNode.connect(this.silentGain);
        return;
      } catch {
        // Fallback to ScriptProcessorNode below
      }
    }

    const processor = this.audioCtx.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (ev) => {
      const ch = ev.inputBuffer.getChannelData(0);
      handleSamples(new Float32Array(ch));
    };
    this.scriptNode = processor;
    this.sourceNode.connect(processor);
    processor.connect(this.silentGain);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.onLevel?.(0);
  }

  stop(): void {
    this.stopped = true;
    try {
      this.workletNode?.disconnect();
      this.scriptNode?.disconnect();
      this.sourceNode?.disconnect();
      this.silentGain?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.stream?.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore stop errors
      }
    });
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      void this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    this.stream = null;
    this.sourceNode = null;
    this.workletNode = null;
    this.scriptNode = null;
    this.silentGain = null;
  }
}

export class PcmAudioPlayer {
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private outputMuted = false;

  constructor(
    private readonly onSpeakingChange?: (speaking: boolean, level: number) => void
  ) {}

  warmUp(): void {
    try {
      this.ensureContext();
    } catch {
      // Ignore Web Audio pre-warm errors until playback is requested
    }
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      try {
        this.audioCtx = new AudioCtx({ sampleRate: 24000 });
      } catch {
        this.audioCtx = new AudioCtx();
      }
      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = this.outputMuted ? 0 : 1;
      this.masterGain.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === "suspended") {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  enqueueBase64Pcm24k(base64: string): void {
    if (!base64) return;
    const ctx = this.ensureContext();
    if (!this.masterGain) return;

    const bytes = base64ToBytes(base64);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount === 0) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
    const floatSamples = new Float32Array(sampleCount);
    let sumSq = 0;
    for (let i = 0; i < sampleCount; i += 1) {
      const int16 = view.getInt16(i * 2, true);
      const val = int16 / 32768;
      floatSamples[i] = val;
      sumSq += val * val;
    }
    const level = Math.min(1, Math.sqrt(sumSq / sampleCount) * 3.5);

    const buffer = ctx.createBuffer(1, sampleCount, 24000);
    buffer.copyToChannel(floatSamples, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.masterGain);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    this.onSpeakingChange?.(true, level);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.onSpeakingChange?.(false, 0);
      }
    };

    source.start(startAt);
  }

  interrupt(): void {
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped source errors
      }
    }
    this.activeSources.clear();
    if (this.audioCtx) {
      this.nextStartTime = this.audioCtx.currentTime;
    } else {
      this.nextStartTime = 0;
    }
    this.onSpeakingChange?.(false, 0);
  }

  setOutputMuted(muted: boolean): void {
    this.outputMuted = muted;
    if (this.masterGain) {
      this.masterGain.gain.value = muted ? 0 : 1;
    }
  }

  close(): void {
    this.interrupt();
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      void this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    this.masterGain = null;
  }
}
