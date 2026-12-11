import { PLATFORM_CONFIG } from '../config/platform';
import type { ContactFormErrors, ContactFormValues, ValidationResult } from '../types/conversion';
import { formatBytes } from './format';

export interface FileLike {
  name: string;
  size: number;
  type: string;
}

function getNormalizedExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex === -1) return '';
  return fileName.slice(dotIndex).toLowerCase();
}

function getBaseMimeType(mimeType: string): string {
  return mimeType.split(';')[0].trim().toLowerCase();
}

export function validateImageFile(file: FileLike | null | undefined): ValidationResult {
  if (!file) {
    return { valid: false, error: 'Please select an image file first.' };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'The selected image file is empty (0 bytes).' };
  }

  const maxBytes = PLATFORM_CONFIG.limits.imageMaxBytes;
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `Image size (${formatBytes(file.size)}) exceeds the ${formatBytes(maxBytes)} limit.`,
    };
  }

  const baseMime = getBaseMimeType(file.type || '');
  const ext = getNormalizedExtension(file.name);
  const allowedMimes: readonly string[] = PLATFORM_CONFIG.limits.imageAcceptedMimeTypes;
  const allowedExts: readonly string[] = PLATFORM_CONFIG.limits.imageAcceptedExtensions;

  const mimeMatch = baseMime !== '' && allowedMimes.includes(baseMime);
  const extMatch = ext !== '' && allowedExts.includes(ext);

  if (!mimeMatch && !extMatch) {
    return {
      valid: false,
      error: 'Unsupported image format. Please upload a JPG, JPEG, PNG, or WebP file.',
    };
  }

  if (baseMime !== '' && !mimeMatch) {
    return {
      valid: false,
      error: `Unsupported image MIME type (${baseMime}). Accepted formats: JPG, JPEG, PNG, WebP.`,
    };
  }

  return { valid: true };
}

export function validateAudioFile(file: FileLike | null | undefined): ValidationResult {
  if (!file) {
    return { valid: false, error: 'Please record audio or select an audio file first.' };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'The audio recording or file is empty (0 bytes).' };
  }

  const maxBytes = PLATFORM_CONFIG.limits.audioMaxBytes;
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `Audio size (${formatBytes(file.size)}) exceeds the ${formatBytes(maxBytes)} limit.`,
    };
  }

  const baseMime = getBaseMimeType(file.type || '');
  const ext = getNormalizedExtension(file.name);
  const allowedMimes: readonly string[] = PLATFORM_CONFIG.limits.audioAcceptedMimeTypes;
  const allowedExts: readonly string[] = PLATFORM_CONFIG.limits.audioAcceptedExtensions;

  const mimeMatch = baseMime !== '' && allowedMimes.includes(baseMime);
  const extMatch = ext !== '' && allowedExts.includes(ext);

  if (!mimeMatch && !extMatch) {
    return {
      valid: false,
      error: 'Unsupported audio format. Accepted formats: MP3, WAV, WebM, OGG, M4A, or AAC.',
    };
  }

  if (baseMime !== '' && !mimeMatch) {
    return {
      valid: false,
      error: `Unsupported audio MIME type (${baseMime}). Accepted formats: MP3, WAV, WebM, OGG, M4A, AAC.`,
    };
  }

  return { valid: true };
}

export function validateTtsText(text: string): ValidationResult {
  const trimmed = text.trim();
  if (trimmed.length < PLATFORM_CONFIG.limits.ttsMinCharacters) {
    return { valid: false, error: 'Enter text to convert into speech.' };
  }

  if (text.length > PLATFORM_CONFIG.limits.ttsMaxCharacters) {
    return {
      valid: false,
      error: `Text length (${text.length.toLocaleString()} characters) exceeds the ${PLATFORM_CONFIG.limits.ttsMaxCharacters.toLocaleString()} character limit.`,
    };
  }

  return { valid: true };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): ValidationResult {
  const trimmed = email.trim();
  if (!trimmed) {
    return { valid: false, error: 'Email address is required.' };
  }
  if (trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
    return { valid: false, error: 'Enter a valid email address (for example, name@domain.com).' };
  }
  return { valid: true };
}

export function validateContactForm(values: ContactFormValues): {
  valid: boolean;
  errors: ContactFormErrors;
} {
  const errors: ContactFormErrors = {};

  const trimmedName = values.name.trim();
  if (trimmedName.length < 2) {
    errors.name = 'Name must be at least 2 characters.';
  } else if (trimmedName.length > 100) {
    errors.name = 'Name must be 100 characters or fewer.';
  }

  const emailResult = validateEmail(values.email);
  if (!emailResult.valid) {
    errors.email = emailResult.error;
  }

  const trimmedMessage = values.message.trim();
  if (trimmedMessage.length < 10) {
    errors.message = 'Message must be at least 10 characters.';
  } else if (trimmedMessage.length > 2000) {
    errors.message = 'Message must be 2,000 characters or fewer.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
