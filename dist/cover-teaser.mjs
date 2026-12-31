/*!
MIT License

Copyright (c) 2026 tebrizquliyev89-hue

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
export const MAX_COVER_BYTES = 12 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 64 * 1024 * 1024;

export const WIDTH = 720;
export const HEIGHT = 1280;
export const FPS = 24;
export const MAX_SECONDS = 15;
const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const AUDIO_FILENAME = /\.(?:mp3|wav|m4a|aac|ogg|oga|opus|webm|flac)$/i;
const FORMATS = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4',
  'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm',
];

export class CoverTeaserError extends Error {
           code                 ;
  constructor(code                 ) {
    super(code);
    this.code = code;
    this.name = 'CoverTeaserError';
  }
}

function makeCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  return canvas;
}

function framePainter(canvas                   , image                                      , analyser              ) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const backdrop = makeCanvas();
  const base = backdrop.getContext('2d', { alpha: false });
  if (!ctx || !base) throw new CoverTeaserError('unsupported');

  const iw = 'naturalWidth' in image ? image.naturalWidth : image.width;
  const ih = 'naturalHeight' in image ? image.naturalHeight : image.height;
  const fill = Math.max(WIDTH / iw, HEIGHT / ih);
  base.fillStyle = '#141318';
  base.fillRect(0, 0, WIDTH, HEIGHT);
  base.globalAlpha = 0.4;
  base.drawImage(image, (WIDTH - iw * fill) / 2, (HEIGHT - ih * fill) / 2, iw * fill, ih * fill);
  base.globalAlpha = 1;
  const shade = base.createLinearGradient(0, 0, 0, HEIGHT);
  shade.addColorStop(0, 'rgba(11,10,14,.32)');
  shade.addColorStop(0.55, 'rgba(11,10,14,.42)');
  shade.addColorStop(1, 'rgba(11,10,14,.92)');
  base.fillStyle = shade;
  base.fillRect(0, 0, WIDTH, HEIGHT);
  const fit = Math.min(622 / iw, 844 / ih);
  const levels = new Uint8Array(analyser.frequencyBinCount);

  return (fraction        ) => {
    ctx.drawImage(backdrop, 0, 0);
    const zoom = 1 + 0.035 * fraction;
    const w = iw * fit * zoom;
    const h = ih * fit * zoom;
    const x = (WIDTH - w) / 2;
    const y = HEIGHT * 0.456 - h / 2;
    ctx.fillStyle = 'rgba(10,9,13,.4)';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.drawImage(image, x, y, w, h);
    analyser.getByteFrequencyData(levels);
    ctx.fillStyle = '#ecd6ae';
    for (let i = 0; i < 48; i++) {
      const bin = Math.round(Math.pow(levels.length - 1, i / 47));
      const bar = 3 + 62 * (levels[bin] ?? 0) / 255;
      ctx.fillRect(122 + i * 10, 1128 - bar / 2, 5, bar);
    }
  };
}

/** Capability check only. Some devices still cannot start a supported encoder. */
export function canRecord(format               = 'auto')          {
  return typeof AudioContext === 'function' && typeof MediaStream === 'function' &&
    typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function' &&
    FORMATS.some(type => (format === 'auto' || type.startsWith('video/' + format)) &&
      MediaRecorder.isTypeSupported(type));
}

function startRecorder(stream             , format              ) {
  for (const mimeType of FORMATS) {
    if (format !== 'auto' && !mimeType.startsWith('video/' + format)) continue;
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 });
      recorder.start();
      return recorder;
    } catch {
      // Some browsers advertise a container but cannot encode this track combination.
    }
  }
  throw new CoverTeaserError('unsupported');
}

/** Fast checks before allocating a decoder. Real file contents are checked by the browser. */
export function validateCover(cover      ) {
  if (!cover?.size || cover.size > MAX_COVER_BYTES || !(COVER_TYPES.includes(cover.type) ||
      (!cover.type && /\.(?:jpe?g|png|webp)$/i.test(cover.name)))) throw new CoverTeaserError('cover');
}

export function validateAudio(audio      ) {
  if (!audio?.size || audio.size > MAX_AUDIO_BYTES || !(audio.type.startsWith('audio/') ||
      ((!audio.type || audio.type === 'video/mp4' || audio.type === 'video/webm') && AUDIO_FILENAME.test(audio.name)))) {
    throw new CoverTeaserError('audio');
  }
}

/** Call directly from a click or tap to let the browser start its audio context. */
export async function renderCoverTeaser({
  cover, audio, signal = new AbortController().signal, onProgress = () => {}, format = 'auto',
}             )                                                     {
  if (signal.aborted) throw new CoverTeaserError('cancelled');
  validateCover(cover);
  validateAudio(audio);
  if (!canRecord(format)) throw new CoverTeaserError('unsupported');

  const image = new Image();
  const player = document.createElement('audio');
  const canvas = makeCanvas();
  let context                          ;
  let recorder                           ;
  let canvasStream                         ;
  let audioStream                         ;
  let frame = 0;
  let endTimer                                           ;
  const urls           = [];
  let stopped = false;
  let interrupt                                     ;
  const interrupted = new Promise       ((_, reject) => { interrupt = reject; });
  const cancel = () => interrupt(new CoverTeaserError('cancelled'));
  signal.addEventListener('abort', cancel, { once: true });
  const deadline = setTimeout(() => interrupt(new CoverTeaserError('timeout')), 65_000);

  try {
    // Resume during the original click. Audio only feeds the recording stream.
    context = new AudioContext();
    const source = context.createMediaElementSource(player);
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    const destination = context.createMediaStreamDestination();
    source.connect(analyser);
    analyser.connect(destination);
    audioStream = destination.stream;
    const coverUrl = URL.createObjectURL(cover);
    urls.push(coverUrl);
    const audioUrl = URL.createObjectURL(audio);
    urls.push(audioUrl);
    image.src = coverUrl;
    const metadata = new Promise      ((resolve, reject) => {
      player.onloadedmetadata = () => resolve();
      player.onerror = () => reject(new CoverTeaserError('audio'));
    });
    player.preload = 'auto';
    player.src = audioUrl;
    await Promise.race([interrupted, Promise.all([
      context.resume().catch(() => { throw new CoverTeaserError('unsupported'); }),
      image.decode().catch(() => { throw new CoverTeaserError('cover'); }), metadata,
    ])]);
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40_000_000) {
      throw new CoverTeaserError('cover');
    }
    // Local WebM files can report Infinity until playback ends.
    if (!(player.duration > 0)) throw new CoverTeaserError('audio');
    const duration = Math.min(MAX_SECONDS, player.duration);
    const draw = framePainter(canvas, image, analyser);
    draw(0);
    canvasStream = canvas.captureStream(FPS);
    if (!canvasStream.getVideoTracks().length || !audioStream.getAudioTracks().length) throw new CoverTeaserError('unsupported');
    recorder = startRecorder(new MediaStream([...canvasStream.getVideoTracks(), ...audioStream.getAudioTracks()]), format);
    const active = recorder;
    const output = new Promise      ((resolve, reject) => {
      const chunks         = [];
      active.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      active.onerror = () => reject(new CoverTeaserError('encode'));
      active.onstop = () => {
        if (!chunks.length) reject(new CoverTeaserError('encode'));
        else {
          const type = (chunks[0] .type || active.mimeType).split(';')[0] .trim().toLowerCase();
          if (!['video/mp4', 'video/webm'].includes(type) ||
              (format !== 'auto' && type !== 'video/' + format)) {
            reject(new CoverTeaserError('encode'));
          } else resolve(new Blob(chunks, { type }));
        }
      };
    });
    player.onerror = () => interrupt(new CoverTeaserError('audio'));
    const finish = () => {
      if (stopped || active.state === 'inactive') return;
      stopped = true;
      player.pause();
      active.stop();
    };
    player.onended = finish;
    const checkEnd = () => {
      if (stopped || active.state === 'inactive') return;
      const remaining = duration - player.currentTime;
      if (remaining <= 0.015) finish();
      else endTimer = setTimeout(checkEnd, Math.max(20, remaining * 1000));
    };
    let nextFrame = 0;
    const paint = (now        ) => {
      if (stopped || active.state === 'inactive') return;
      if (now >= nextFrame) {
        // Keep the 24 fps phase even when the display refreshes at 60 Hz.
        nextFrame = nextFrame && now - nextFrame < 1000 / FPS ? nextFrame + 1000 / FPS : now + 1000 / FPS;
        const progress = Math.min(0.999, player.currentTime / duration);
        try {
          draw(progress);
          onProgress(progress);
        } catch {
          interrupt(new CoverTeaserError('encode'));
          return;
        }
      }
      frame = requestAnimationFrame(paint);
    };
    draw(0);
    frame = requestAnimationFrame(paint);
    endTimer = setTimeout(checkEnd, duration * 1000);
    const playback = Promise.resolve(player.play()).catch(() => { throw new CoverTeaserError('audio'); });
    const [blob] = await Promise.race([interrupted, Promise.all([output, playback])]);
    if (signal.aborted) throw new CoverTeaserError('cancelled');
    onProgress(1);
    return { blob, extension: blob.type === 'video/mp4' ? 'mp4' : 'webm' };
  } catch (error) {
    if (error instanceof CoverTeaserError) throw error;
    throw new CoverTeaserError('encode');
  } finally {
    stopped = true;
    clearTimeout(deadline);
    clearTimeout(endTimer);
    signal.removeEventListener('abort', cancel);
    if (frame) cancelAnimationFrame(frame);
    player.onloadedmetadata = null;
    player.onended = null;
    player.onerror = null;
    player.pause();
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try { recorder.stop(); } catch { /* The encoder may already have stopped after a media error. */ }
      }
    }
    canvasStream?.getTracks().forEach(track => track.stop());
    audioStream?.getTracks().forEach(track => track.stop());
    if (context && context.state !== 'closed') void context.close().catch(() => {});
    player.removeAttribute('src');
    player.load();
    image.removeAttribute('src');
    urls.forEach(url => URL.revokeObjectURL(url));
  }
}
