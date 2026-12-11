import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ImageClientError, parseImageApiResponseBody } from './imageClient.ts';

describe('parseImageApiResponseBody', () => {
  it('parses a complete HTTP 200 JSON response with success: true', () => {
    const result = parseImageApiResponseBody({
      rawText: JSON.stringify({
        success: true,
        extractedText: 'INVOICE #4021\nTotal: $125.00',
        imageDescription: 'A printed invoice on white paper.',
        detectedLanguage: 'English',
        warnings: [],
        model: 'gemini-4-hydrogen',
        processingTimeMs: 412,
      }),
      contentType: 'application/json; charset=utf-8',
      status: 200,
      ok: true,
    });

    assert.equal(result.success, true);
    assert.equal(result.extractedText, 'INVOICE #4021\nTotal: $125.00');
    assert.equal(result.imageDescription, 'A printed invoice on white paper.');
    assert.equal(result.detectedLanguage, 'English');
    assert.deepEqual(result.warnings, []);
    assert.equal(result.model, 'gemini-4-hydrogen');
    assert.equal(result.processingTimeMs, 412);
  });

  it('succeeds on HTTP 200 even when optional/expected fields are missing', () => {
    const partial = parseImageApiResponseBody({
      rawText: JSON.stringify({
        extractedText: 'Only extracted text returned',
      }),
      contentType: 'application/json',
      status: 200,
      ok: true,
    });

    assert.equal(partial.success, true);
    assert.equal(partial.extractedText, 'Only extracted text returned');
    assert.equal(partial.imageDescription, '');
    assert.equal(partial.detectedLanguage, null);
    assert.deepEqual(partial.warnings, []);

    const emptyObject = parseImageApiResponseBody({
      rawText: '{}',
      contentType: 'application/json',
      status: 200,
      ok: true,
    });

    assert.equal(emptyObject.success, true);
    assert.equal(emptyObject.extractedText, '');
    assert.equal(emptyObject.imageDescription, '');
    assert.equal(emptyObject.detectedLanguage, null);
    assert.deepEqual(emptyObject.warnings, []);
  });

  it('handles HTTP 200 plain text responses without throwing', () => {
    const result = parseImageApiResponseBody({
      rawText: 'Plain text OCR output',
      contentType: 'text/plain; charset=utf-8',
      status: 200,
      ok: true,
    });

    assert.equal(result.success, true);
    assert.equal(result.extractedText, 'Plain text OCR output');
    assert.equal(result.warnings.length, 1);
  });

  it('detects HTML SPA fallback served with HTTP 200', () => {
    assert.throws(
      () =>
        parseImageApiResponseBody({
          rawText: '<!doctype html><html><body>CONVERTIQ</body></html>',
          contentType: 'text/html; charset=utf-8',
          status: 200,
          ok: true,
        }),
      (err: unknown) => {
        assert.ok(err instanceof ImageClientError);
        assert.equal(err.code, 'UNEXPECTED_HTML_RESPONSE');
        assert.equal(err.status, 200);
        return true;
      }
    );
  });

  it('handles malformed JSON separately from missing fields', () => {
    assert.throws(
      () =>
        parseImageApiResponseBody({
          rawText: '{"extractedText": "broken',
          contentType: 'application/json',
          status: 200,
          ok: true,
        }),
      (err: unknown) => {
        assert.ok(err instanceof ImageClientError);
        assert.equal(err.code, 'INVALID_JSON_RESPONSE');
        assert.equal(err.status, 200);
        return true;
      }
    );
  });

  it('handles HTTP 200 empty response body cleanly', () => {
    assert.throws(
      () =>
        parseImageApiResponseBody({
          rawText: '   ',
          contentType: 'application/json',
          status: 200,
          ok: true,
        }),
      (err: unknown) => {
        assert.ok(err instanceof ImageClientError);
        assert.equal(err.code, 'EMPTY_SERVER_RESPONSE');
        assert.equal(err.status, 200);
        return true;
      }
    );
  });

  it('surfaces backend error JSON for 4xx/5xx or success: false responses', () => {
    assert.throws(
      () =>
        parseImageApiResponseBody({
          rawText: JSON.stringify({
            success: false,
            error: 'Gemini vision service is temporarily experiencing high demand.',
            code: 'UPSTREAM_SERVICE_UNAVAILABLE',
          }),
          contentType: 'application/json',
          status: 503,
          ok: false,
        }),
      (err: unknown) => {
        assert.ok(err instanceof ImageClientError);
        assert.equal(err.code, 'UPSTREAM_SERVICE_UNAVAILABLE');
        assert.equal(err.status, 503);
        assert.match(err.message, /high demand/);
        return true;
      }
    );
  });
});
