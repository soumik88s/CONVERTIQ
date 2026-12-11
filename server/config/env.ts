export interface VerifiedTtsVoice {
  id: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  label: string;
  description: string;
}

export const VERIFIED_TTS_VOICES: readonly VerifiedTtsVoice[] = [
  { id: 'Kore', label: 'Kore', description: 'Balanced, clear' },
  { id: 'Puck', label: 'Puck', description: 'Bright, upbeat' },
  { id: 'Charon', label: 'Charon', description: 'Deep, steady' },
  { id: 'Fenrir', label: 'Fenrir', description: 'Warm, resonant' },
  { id: 'Zephyr', label: 'Zephyr', description: 'Smooth, conversational' },
] as const;

export const SUPPORTED_TTS_LANGUAGE_CODES = [
  'auto',
  'en',
  'hi',
  'bn',
  'ta',
  'te',
  'mr',
  'es',
  'fr',
  'de',
  'ja',
  'ar',
] as const;

export type SupportedTtsLanguageCode = (typeof SUPPORTED_TTS_LANGUAGE_CODES)[number];

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const AUDIO_MAX_BYTES = 25 * 1024 * 1024; // 25 MB

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type SupportedImageMimeType = (typeof SUPPORTED_IMAGE_MIME_TYPES)[number];

export const SUPPORTED_AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
] as const;

export type SupportedAudioMimeType = (typeof SUPPORTED_AUDIO_MIME_TYPES)[number];

function resolveServerPort(): number {
  const portFlagIndex = process.argv.indexOf('--port');
  if (portFlagIndex !== -1 && process.argv[portFlagIndex + 1]) {
    const cliPort = Number.parseInt(process.argv[portFlagIndex + 1], 10);
    if (Number.isFinite(cliPort) && cliPort > 0 && cliPort <= 65535) {
      return cliPort;
    }
  }

  const envPort = Number.parseInt(process.env.PORT || '', 10);
  const nginxPort = Number.parseInt(process.env.NGINX_PORT || '', 10);
  const defaultAppPort = Number.parseInt(process.env.DEFAULT_APP_PORT || '3000', 10) || 3000;

  if (Number.isFinite(envPort) && envPort > 0) {
    if (Number.isFinite(nginxPort) && envPort === nginxPort) {
      return defaultAppPort;
    }
    return envPort;
  }

  return defaultAppPort;
}

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash-preview-tts',
  'gemini-2.5-pro-preview-tts',
]);

export function resolveModelId(envVarName: string, defaultModel: string): string {
  const raw = process.env[envVarName]?.trim();
  if (!raw) {
    return defaultModel;
  }
  const normalized = raw.toLowerCase();
  if (DEPRECATED_GEMINI_MODELS.has(normalized)) {
    console.warn(
      `[CONVERTIQ Config] Environment variable ${envVarName}="${raw}" points to a deprecated/unavailable model; using "${defaultModel}".`
    );
    return defaultModel;
  }
  if (envVarName === 'GEMINI_TTS_MODEL' && !normalized.includes('tts')) {
    console.warn(
      `[CONVERTIQ Config] Environment variable ${envVarName}="${raw}" is not a Gemini TTS model; using "${defaultModel}".`
    );
    return defaultModel;
  }
  return raw;
}

export function getServerConfig() {
  const parsedMaxChars = Number.parseInt(process.env.TTS_MAX_CHARACTERS || '5000', 10);
  const ttsMaxCharacters =
    Number.isFinite(parsedMaxChars) && parsedMaxChars > 0 && parsedMaxChars <= 20000
      ? parsedMaxChars
      : 5000;

  const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const appUrlOrigin = (() => {
    const raw = process.env.APP_URL;
    if (!raw || raw === 'MY_APP_URL') return null;
    try {
      return new URL(raw).origin;
    } catch {
      return null;
    }
  })();

  const allowedOrigins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    ...extraOrigins,
  ]);
  if (appUrlOrigin) {
    allowedOrigins.add(appUrlOrigin);
  }

  return {
    port: resolveServerPort(),
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
    visionModel: resolveModelId('GEMINI_VISION_MODEL', 'gemini-3.8-flash'),
    transcribeModel: resolveModelId('GEMINI_TRANSCRIBE_MODEL', 'gemini-3.5-transcribe'),
    ttsModel: resolveModelId('GEMINI_TTS_MODEL', 'gemini-3.8-flash-lite-tts'),
    ttsMaxCharacters,
    imageMaxBytes: IMAGE_MAX_BYTES,
    audioMaxBytes: AUDIO_MAX_BYTES,
    allowedOrigins,
  };
}
