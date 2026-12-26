// Pre-bakes compact mono WAV disguised versions of Day 0 voice clips (reversed & pitch-shifted)
// so original unmodified audio never needs to be published to public/ during Midday missions.

const TARGET_SAMPLE_RATE = 12_000;
const MAX_DURATION_SEC = 2.6;
const MAX_DATA_URL_LEN = 155_000;

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function encodeMonoWavDataUrl(samples: Float32Array, sampleRate: number): string {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  let pos = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    pos += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function mixAndResample(decoded: AudioBuffer, targetRate: number): Float32Array {
  const channels = decoded.numberOfChannels;
  const srcLen = decoded.length;
  const mono = new Float32Array(srcLen);
  for (let c = 0; c < channels; c++) {
    const data = decoded.getChannelData(c);
    for (let i = 0; i < srcLen; i++) mono[i] += data[i] / channels;
  }
  const maxSrcSamples = Math.min(srcLen, Math.floor(decoded.sampleRate * MAX_DURATION_SEC));
  const outLen = Math.max(1, Math.floor((maxSrcSamples * targetRate) / decoded.sampleRate));
  const out = new Float32Array(outLen);
  const ratio = maxSrcSamples / outLen;
  for (let i = 0; i < outLen; i++) {
    const idx = i * ratio;
    const i0 = Math.floor(idx);
    const i1 = Math.min(maxSrcSamples - 1, i0 + 1);
    const frac = idx - i0;
    out[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
  }
  return out;
}

function shiftPitchSamples(samples: Float32Array, rate: number): Float32Array {
  const outLen = Math.max(1, Math.floor(samples.length / rate));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const idx = i * rate;
    const i0 = Math.floor(idx);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = idx - i0;
    out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
  }
  return out;
}

export async function preBakeDisguisedAudio(blob: Blob): Promise<{
  reversedAudioDataUrl?: string;
  pitchedAudioDataUrl?: string;
}> {
  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) return {};

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    const arrayBuf = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf);
    const mono = mixAndResample(decoded, TARGET_SAMPLE_RATE);

    const reversed = new Float32Array(mono.length);
    for (let i = 0; i < mono.length; i++) reversed[i] = mono[mono.length - 1 - i];
    const reversedUrl = encodeMonoWavDataUrl(reversed, TARGET_SAMPLE_RATE);

    const pitchRate = Math.random() < 0.5 ? 0.82 : 1.22;
    const pitched = shiftPitchSamples(mono, pitchRate);
    const pitchedUrl = encodeMonoWavDataUrl(pitched, TARGET_SAMPLE_RATE);

    return {
      ...(reversedUrl.length < MAX_DATA_URL_LEN ? { reversedAudioDataUrl: reversedUrl } : {}),
      ...(pitchedUrl.length < MAX_DATA_URL_LEN ? { pitchedAudioDataUrl: pitchedUrl } : {}),
    };
  } catch {
    return {};
  } finally {
    if (ctx) ctx.close().catch(() => undefined);
  }
}
