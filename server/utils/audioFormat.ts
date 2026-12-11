/**
 * Ensures returned audio bytes from Gemini TTS are in a browser-playable format.
 * Unary `gemini-3.8-flash-lite-tts` calls return a complete RIFF WAV file (`audio/wav`).
 * If raw PCM (`audio/l16` or headerless PCM) is ever returned, this wraps it with a
 * standard 44-byte WAV header so HTML5 <audio> can decode and play it directly.
 */
export interface NormalizedAudioResult {
  buffer: Buffer;
  mimeType: string;
  convertedToWav: boolean;
}

function hasRiffWavHeader(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  return (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WAVE'
  );
}

function parseSampleRateFromMime(mimeType: string): number {
  const match = /rate=(\d+)/i.exec(mimeType);
  if (match) {
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000) {
      return parsed;
    }
  }
  return 24000;
}

export function wrapPcm16LeAsWav(
  pcmBuffer: Buffer,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

export function ensureBrowserPlayableAudio(
  audioBuffer: Buffer,
  rawMimeType: string | undefined
): NormalizedAudioResult {
  const normalizedMime = (rawMimeType || 'audio/wav').split(';')[0].trim().toLowerCase();

  if (hasRiffWavHeader(audioBuffer)) {
    return {
      buffer: audioBuffer,
      mimeType: 'audio/wav',
      convertedToWav: false,
    };
  }

  // Browser-native encoded formats (mp3, ogg, mpeg, mp4, webm) pass through directly
  if (
    normalizedMime === 'audio/mpeg' ||
    normalizedMime === 'audio/mp3' ||
    normalizedMime === 'audio/ogg' ||
    normalizedMime === 'audio/webm' ||
    normalizedMime === 'audio/mp4'
  ) {
    return {
      buffer: audioBuffer,
      mimeType: normalizedMime,
      convertedToWav: false,
    };
  }

  // Raw PCM (`audio/l16`, `audio/pcm`, or `audio/wav` missing RIFF header)
  const sampleRate = parseSampleRateFromMime(rawMimeType || '');
  const wavBuffer = wrapPcm16LeAsWav(audioBuffer, sampleRate, 1, 16);
  return {
    buffer: wavBuffer,
    mimeType: 'audio/wav',
    convertedToWav: true,
  };
}
