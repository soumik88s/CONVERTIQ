import assert from 'node:assert/strict';
import test from 'node:test';
import { getServerConfig, resolveModelId } from './env.ts';

test('getServerConfig uses gemini-3.8-flash for vision, gemini-3.5-transcribe for voice, and gemini-3.8-flash-lite-tts for TTS by default', () => {
  const prevVision = process.env.GEMINI_VISION_MODEL;
  const prevTranscribe = process.env.GEMINI_TRANSCRIBE_MODEL;
  const prevTts = process.env.GEMINI_TTS_MODEL;

  try {
    delete process.env.GEMINI_VISION_MODEL;
    delete process.env.GEMINI_TRANSCRIBE_MODEL;
    delete process.env.GEMINI_TTS_MODEL;

    const config = getServerConfig();
    assert.equal(config.visionModel, 'gemini-3.8-flash');
    assert.equal(config.transcribeModel, 'gemini-3.5-transcribe');
    assert.equal(config.ttsModel, 'gemini-3.8-flash-lite-tts');
  } finally {
    if (prevVision !== undefined) process.env.GEMINI_VISION_MODEL = prevVision;
    else delete process.env.GEMINI_VISION_MODEL;
    if (prevTranscribe !== undefined) process.env.GEMINI_TRANSCRIBE_MODEL = prevTranscribe;
    else delete process.env.GEMINI_TRANSCRIBE_MODEL;
    if (prevTts !== undefined) process.env.GEMINI_TTS_MODEL = prevTts;
    else delete process.env.GEMINI_TTS_MODEL;
  }
});

test('resolveModelId overrides deprecated 2.5 models and honors valid configured model IDs', () => {
  const prevVision = process.env.GEMINI_VISION_MODEL;
  const prevTts = process.env.GEMINI_TTS_MODEL;

  try {
    process.env.GEMINI_VISION_MODEL = 'gemini-2.5-flash';
    assert.equal(resolveModelId('GEMINI_VISION_MODEL', 'gemini-3.8-flash'), 'gemini-3.8-flash');

    process.env.GEMINI_VISION_MODEL = 'gemini-3.8-flash';
    assert.equal(resolveModelId('GEMINI_VISION_MODEL', 'gemini-3.8-flash'), 'gemini-3.8-flash');

    process.env.GEMINI_TTS_MODEL = 'gemini-2.5-flash-preview-tts';
    assert.equal(
      resolveModelId('GEMINI_TTS_MODEL', 'gemini-3.8-flash-lite-tts'),
      'gemini-3.8-flash-lite-tts'
    );

    process.env.GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
    assert.equal(
      resolveModelId('GEMINI_TTS_MODEL', 'gemini-3.8-flash-lite-tts'),
      'gemini-3.8-flash-tts'
    );
  } finally {
    if (prevVision !== undefined) process.env.GEMINI_VISION_MODEL = prevVision;
    else delete process.env.GEMINI_VISION_MODEL;
    if (prevTts !== undefined) process.env.GEMINI_TTS_MODEL = prevTts;
    else delete process.env.GEMINI_TTS_MODEL;
  }
});
