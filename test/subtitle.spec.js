import { describe, expect, it } from 'vitest';
import worker from '../src/index.js';

describe('subtitle endpoint', () => {
    it('returns estimated SRT cues and removes SSML markup', async () => {
        const request = new Request('https://example.com/subtitle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: '<speak>你好。世界！</speak>', duration: 10 }),
        });

        const response = await worker.fetch(request, {});

        expect(response.status).toBe(200);
        expect(response.headers.get('Content-Type')).toContain('text/plain');
        expect(await response.text()).toBe(
            '1\r\n00:00:00,000 --> 00:00:05,300\r\n你好。\r\n\r\n' +
            '2\r\n00:00:05,000 --> 00:00:10,000\r\n世界！',
        );
    });

    it('keeps sentence punctuation attached to a long subtitle cue', async () => {
        const request = new Request('https://example.com/subtitle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: `${'字'.repeat(40)}。后续。`, duration: 10 }),
        });

        const response = await worker.fetch(request, {});
        const subtitle = await response.text();

        expect(response.status).toBe(200);
        expect(subtitle).toContain(`${'字'.repeat(40)}。`);
        expect(subtitle).not.toContain('\r\n。\r\n');
        expect(subtitle.match(/^\d+$/gm)).toHaveLength(2);
    });

    it('rejects invalid duration values', async () => {
        const request = new Request('https://example.com/subtitle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: '字幕', duration: 0 }),
        });

        const response = await worker.fetch(request, {});

        expect(response.status).toBe(400);
    });

    it('rejects malformed JSON bodies', async () => {
        const request = new Request('https://example.com/subtitle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{',
        });

        const response = await worker.fetch(request, {});

        expect(response.status).toBe(400);
    });
});
