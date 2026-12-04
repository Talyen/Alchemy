declare module "*scripts/trailers/media.mjs" {
  export const CAPTURE_ENCODER_POLICY: Readonly<{ maxBitrate: number; bufferBits: number }>;
  export function assertFrameDimensions(buffer: Buffer, width: number, height: number): void;
  export function captureEncoderArgs(fps: number, policy?: string): string[];
  export function musicAudioFilter(
    music: { volume: number; fadeIn: number; fadeOut: number },
    duration: number,
  ): string;
  export function ffmpegPath(): string;
  export function validateSourceVideo(
    video: {
      width: number;
      height: number;
      codec_name: string;
      pix_fmt: string;
      r_frame_rate: string;
      nb_frames: string;
      nb_read_packets: string;
    },
    settings: { width: number; height: number; fps: number },
    frameCount: number,
  ): void;
}
