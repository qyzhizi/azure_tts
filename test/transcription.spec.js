import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.js';

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('transcription endpoint', () => {
    it('sends the recording to Azure with the configured secret and returns recognized text', async () => {
        const azureFetch = vi.fn(async (url, options) => {
            expect(url).toContain('https://westus.api.cognitive.microsoft.com/');
            expect(url).toContain('/speechtotext/transcriptions:transcribe?api-version=2025-10-15');
            expect(options.headers['Ocp-Apim-Subscription-Key']).toBe('test-secret');
            expect(options.body.get('definition')).toBe('{"locales":["zh-CN","en-US"]}');
            expect(options.body.get('audio').name).toBe('recording.wav');
            return Response.json({
                combinedPhrases: [{ text: '你好。 Hello.' }],
                phrases: [{ locale: 'zh-CN' }, { locale: 'en-US' }, { locale: 'zh-CN' }],
            });
        });
        vi.stubGlobal('fetch', azureFetch);

        const formData = new FormData();
        formData.append('audio', new Blob(['wav data'], { type: 'audio/wav' }), 'recording.wav');
        const response = await worker.fetch(new Request('https://example.com/transcribe', {
            method: 'POST',
            body: formData,
        }), { SECRET_KEY: 'test-secret', REGION: 'westus' });

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ text: '你好。 Hello.', locales: ['zh-CN', 'en-US'] });
        expect(azureFetch).toHaveBeenCalledOnce();
    });

    it('rejects requests without an audio recording', async () => {
        const response = await worker.fetch(new Request('https://example.com/transcribe', {
            method: 'POST',
            body: new FormData(),
        }), { SECRET_KEY: 'test-secret' });

        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: 'An audio recording is required' });
    });

    it('returns an explicit error when the speech service key is missing', async () => {
        const response = await worker.fetch(new Request('https://example.com/transcribe', {
            method: 'POST',
            body: new FormData(),
        }), {});

        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ error: 'Speech service key is not configured' });
    });
});
