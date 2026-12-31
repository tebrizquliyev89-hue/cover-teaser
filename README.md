# Cover Teaser

<img src="docs/test-card.png" width="154" align="right" alt="Example frame with a sunset test card and frequency bars">

Turn a cover image and a local audio file into a short portrait video. A slow zoom keeps the cover in view, and 48 bars respond to the audio. The standalone app works offline. The renderer can also be used from your own browser app.

[Русская инструкция](README.ru.md) · [Contributing](CONTRIBUTING.md)

## Try it in under a minute

1. Download this repository as a ZIP and extract it. Open **CoverTeaser.html** in a desktop browser. If you have only the HTML file, open it directly.
2. Select **Use test files**. This draws an original test card and builds two seconds of quiet noise on your device.
3. Choose **Create clip**. Keep the tab visible until recording finishes.
4. Play the result and select **Download**. To use your own media, replace either file.

The GitHub code viewer displays the source. Download the file before opening it. You do not need an account, API key, server, package manager or microphone.

| Property | Behavior |
| --- | --- |
| Picture | JPEG, PNG or WebP up to 12 MiB and 40 million decoded pixels |
| Sound | A browser-decodable audio file up to 64 MiB. Try MP3 or WAV first |
| Frame | 720 × 1280, portrait 9:16, target 24 fps |
| Duration | From the beginning to the end of the audio or 15 seconds, whichever comes first |
| Container | Auto attempts MP4 first, then WebM. You can also request one container |
| Languages | English and Russian, switchable without losing a completed export |

## Browser integration

Copy [the ES module](dist/cover-teaser.mjs) into an app served over HTTPS or localhost. This example expects two file inputs, a button, and a download link. The ready-made HTML includes cancellation, progress, cleanup and language switching.

```html
<input id="cover" type="file" accept="image/png,image/jpeg,image/webp">
<input id="audio" type="file" accept="audio/*">
<button id="make">Create clip</button>
<a id="save" hidden>Download</a>
<p id="status" role="status"></p>
<script type="module">
  import { renderCoverTeaser } from './cover-teaser.mjs';
  const get = id => document.getElementById(id);
  let url;
  get('make').onclick = async () => {
    get('make').disabled = true;
    get('save').hidden = true;
    if (url) URL.revokeObjectURL(url);
    try {
      const result = await renderCoverTeaser({
        cover: get('cover').files[0],
        audio: get('audio').files[0],
        format: 'auto',
        onProgress: value => { get('status').textContent = Math.floor(value * 100) + '%'; }
      });
      url = URL.createObjectURL(result.blob);
      get('save').href = url;
      get('save').download = 'teaser.' + result.extension;
      get('save').hidden = false;
    } catch (error) {
      get('status').textContent = 'Export failed (' + error.code + ')';
    } finally {
      get('make').disabled = false;
    }
  };
</script>
```

Call the renderer directly from a click so the page can start its audio context. Pass an optional `AbortSignal` as `signal` and call `abort()` on its controller to cancel. The promise resolves with a Blob and the actual extension. The caller owns any object URL created for the result. The renderer revokes its input URLs and stops its media tracks when finished.

### Handling errors

- `cover` or `audio` means the file failed validation or decoding. Try a smaller JPEG or PCM WAV.
- `unsupported` means the browser lacks a recording feature or the requested container. Try another format.
- `encode` means the recording failed or produced unusable output. If MP4 failed after starting, select WebM and try again.
- `cancelled` follows a cancellation request. The standalone app also cancels when hidden.
- `timeout` means the 65-second deadline expired.

### What stays local

The standalone file loads no remote fonts, media or scripts. Its content security policy blocks network connections. Audio goes into a recording stream and is audible when you play the resulting clip. Use files you have rights to use. Check your result before sharing it.

### Limits

The browser supplies Canvas, Web Audio and MediaRecorder. Codec support, frame cadence and exact stream length vary by device. Playback of an input file does not guarantee recording in the same format. Auto can fall back when an encoder refuses to **start**. Late recorder failures require another attempt. The app does not transcode finished clips or resume interrupted recordings.

## Build and test

Use Node.js 24 or newer. No packages need to be installed.

```sh
node tools/build.mjs
node --test test/*.test.mjs
```

[The TypeScript source](src/cover-teaser.ts) is the authoritative renderer. Edit the interface in `demo/`. The build strips erasable TypeScript types and produces `dist/cover-teaser.mjs` and the single-file app. The automated tests use deterministic media doubles. See [the browser checklist](CONTRIBUTING.md) to verify device codecs and playback.

This is an early release. Feedback with a reproducible browser, device and output format is particularly helpful.

## License

[MIT](LICENSE). The license covers this tool. You retain responsibility for the media you import.
