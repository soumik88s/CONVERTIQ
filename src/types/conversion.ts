export type ThemeMode = 'light' | 'dark';

export type WorkspaceStatus = 'idle' | 'loading' | 'success' | 'error' | 'unavailable';

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export interface ImageToTextResult {
  success?: boolean;
  extractedText: string;
  imageDescription: string;
  detectedLanguage: string | null;
  warnings: string[];
  model?: string;
  processingTimeMs?: number;
}

export interface VoiceToTextResult {
  transcription: string;
  detectedLanguage: string | null;
  warnings: string[];
  model?: string;
  processingTimeMs?: number;
}

export interface TextToVoiceResult {
  audioUrl: string;
  mimeType: string;
  selectedLanguage: string;
  selectedVoice: string;
  model: string;
  warnings: string[];
  processingTimeMs?: number;
}

export interface ContactFormValues {
  name: string;
  email: string;
  topic: 'general' | 'support' | 'pro-inquiry' | 'privacy';
  message: string;
}

export type ContactFormErrors = Partial<Record<keyof ContactFormValues, string>>;
