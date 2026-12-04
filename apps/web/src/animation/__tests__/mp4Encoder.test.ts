// @vitest-environment node
/**
 * BUG-307: mp4-muxer needs frames in decode order = presentation order. H.264 Main / High may use B-frames, which
 * Firefox on Linux (ffmpeg / x264) does: the muxer then threw "Timestamps must be monotonically increasing" on every
 * frame and the MP4 export failed. Baseline has no B-frames, so the encoder asks for it first.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeMp4 } from '../mp4Encoder';

vi.mock('mp4-muxer', () => ({
    ArrayBufferTarget: class {
        buffer = new ArrayBuffer(0);
    },
    Muxer: class {
        addVideoChunk() {}
        addAudioChunk() {}
        finalize() {}
    },
}));

function stubEncoder(supported: (codec: string) => boolean) {
    const configured: string[] = [];
    class FakeEncoder {
        state = 'configured';
        encodeQueueSize = 0;
        static isConfigSupported = async (c: { codec: string }) => ({
            supported: supported(c.codec),
        });
        configure(c: { codec: string }) {
            configured.push(c.codec);
        }
        encode() {}
        async flush() {}
        close() {
            this.state = 'closed';
        }
    }
    vi.stubGlobal('VideoEncoder', FakeEncoder);
    vi.stubGlobal('VideoFrame', class {});
    return configured;
}

const job = {
    out: { width: 64, height: 64 } as HTMLCanvasElement,
    fps: 30,
    bitrate: 1e6,
    total: 0,
    paint() {},
};

afterEach(() => vi.unstubAllGlobals());

describe('encodeMp4 codec choice', () => {
    it('asks for Baseline (no B-frames) when the browser has it, even if High is there too', async () => {
        const configured = stubEncoder(() => true);
        await encodeMp4(job);
        expect(configured).toHaveLength(1);
        expect(configured[0]).toMatch(/^avc1\.42/);
    });

    it('falls back to Main / High only when Baseline is missing', async () => {
        const configured = stubEncoder((codec) => !codec.startsWith('avc1.42'));
        await encodeMp4(job);
        expect(configured[0]).toMatch(/^avc1\.(4d|64)/);
    });
});
