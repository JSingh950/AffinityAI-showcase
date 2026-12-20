// The MP4 contains short, independently decodable groups without reordered frames.
// The sidecar indexes their sample offsets so scrolling never has to seek a
// media element on browsers with WebCodecs.
function journeyFrames(video, wake, fail) {
  const abort = new AbortController();
  const { signal } = abort;
  const source = video.dataset.source;
  const cache = new Map();
  let decoder, bytes, index, blobUrl;
  let received = 0;
  let target = 0;
  let direction = 1;
  let decoding = false;
  let native = false;

  function releaseFrames() {
    for (const frame of cache.values()) frame.close();
    cache.clear();
  }

  async function useVideo() {
    if (native || signal.aborted) return;
    native = true;
    if (decoder?.state === 'configured') decoder.close();
    releaseFrames();
    try {
      // A local blob also permits backwards seeking on hosts without range support.
      let blob;
      if (bytes && received === bytes.length) {
        blob = new Blob([bytes], { type: 'video/mp4' });
      } else {
        const response = await fetch(source, { signal });
        if (!response.ok) return fail();
        blob = await response.blob();
      }
      if (signal.aborted) return;
      bytes = null;
      blobUrl = URL.createObjectURL(blob);
    } catch {
      if (!signal.aborted) fail();
      return;
    }
    video.addEventListener('loadeddata', wake, { signal });
    video.addEventListener('seeked', wake, { signal });
    video.addEventListener('error', fail, { signal });
    video.src = blobUrl;
  }

  // Hold the current group and its immediate neighbors. A reversal should
  // reuse the same frames, with no stale async result drawn over a newer one.
  async function fill() {
    if (!decoder || decoding || native || signal.aborted) return;
    const { gop, offsets, fps } = index;
    const base = Math.floor(target / gop) * gop;
    for (const [i, frame] of cache) {
      if (i < base - gop || i >= base + 2 * gop) {
        frame.close();
        cache.delete(i);
      }
    }
    const first = [base, base + direction * gop, base - direction * gop].find(i =>
      i >= 0 && offsets[i + gop] <= received && !cache.has(i));
    if (first === undefined) return;

    decoding = true;
    try {
      for (let i = first; i < first + gop; i++) {
        decoder.decode(new EncodedVideoChunk({
          type: i === first ? 'key' : 'delta',
          timestamp: Math.round(i * 1e6 / fps),
          data: bytes.subarray(offsets[i], offsets[i + 1])
        }));
      }
      await decoder.flush();
      decoding = false;
      fill();
    } catch {
      useVideo();
    }
  }

  async function load() {
    if (!window.VideoDecoder || !window.EncodedVideoChunk) return useVideo();
    try {
      const manifest = await fetch(video.dataset.index, { signal });
      if (!manifest.ok) return useVideo();
      index = await manifest.json();
      const config = {
        codec: index.codec,
        description: new Uint8Array(index.description),
        optimizeForLatency: true
      };
      if (!(await VideoDecoder.isConfigSupported(config)).supported) return useVideo();
      const response = await fetch(source, { signal });
      if (!response.ok) return fail();
      if (!response.body) return useVideo();
      const reader = response.body.getReader();
      bytes = new Uint8Array(index.offsets.at(-1));
      decoder = new VideoDecoder({
        output(frame) {
          const i = Math.round(frame.timestamp * index.fps / 1e6);
          if (signal.aborted || native) return frame.close();
          cache.set(i, frame);
          if (i === target) wake();
        },
        error: useVideo
      });
      decoder.configure(config);
      while (!signal.aborted && !native) {
        const { done, value } = await reader.read();
        if (done) {
          if (received !== bytes.length) useVideo();
          break;
        }
        bytes.set(value, received);
        received += value.length;
        wake();
        fill();
      }
    } catch {
      useVideo();
    }
  }

  load();
  return {
    get length() {
      return native || !index ? 360 : index.offsets.length - 1;
    },
    get buffered() {
      if (native) return video.readyState >= 1 ? 1 : 0;
      if (!index || !received) return 0;
      const end = index.offsets.findLastIndex(offset => offset <= received);
      return Math.max(0, Math.floor(end / index.gop) * index.gop - 1) / (this.length - 1);
    },
    paint(context, i, shown) {
      if (i !== target) direction = Math.sign(i - target);
      target = i;
      if (native) {
        if (video.seeking || video.readyState < 2) return shown;
        const ready = Math.floor(video.currentTime * 60 + .001);
        // Paint completed seeks only when they're still on the way to the goal.
        if (ready !== shown && (ready - shown) * (i - ready) >= 0) {
          context.drawImage(video, 0, 0);
          shown = ready;
        }
        if (ready !== i) video.currentTime = (i + .25) / 60;
        return shown;
      }
      fill();
      const frame = cache.get(i);
      if (!frame) return shown;
      context.drawImage(frame, 0, 0);
      return i;
    },
    close() {
      abort.abort();
      if (decoder?.state === 'configured') decoder.close();
      releaseFrames();
      if (native) {
        video.removeAttribute('src');
        video.load();
      }
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    }
  };
}
