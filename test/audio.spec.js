import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.js';

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('audio endpoint', () => {
    it('sets the SSML language from the selected voice and omits an empty style', async () => {
        const azureFetch = vi.fn(async (_url, options) => {
            expect(options.body).toContain('xml:lang="zh-CN"');
            expect(options.body).toContain('<voice name="zh-CN-XiaoxiaoNeural">');
            expect(options.body).not.toContain('express-as');
            return new Response(new Uint8Array([1, 2, 3]));
        });
        vi.stubGlobal('fetch', azureFetch);

        const response = await worker.fetch(new Request('https://example.com/audio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: '你好',
                voice: 'zh-CN-XiaoxiaoNeural',
                voiceStyle: '',
                rate: '0',
                pitch: '0',
            }),
        }), { SECRET_KEY: 'test-secret', REGION: 'westus' });

        expect(response.status).toBe(200);
        expect(azureFetch).toHaveBeenCalledOnce();
    });
});
