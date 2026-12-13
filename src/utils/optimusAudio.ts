export class OptimusAudioController {
  private activeAudio: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private playbackToken = 0;
  private audioCache = new Map<string, Blob>();
  private readonly maxCacheEntries = 30;

  stop(): void {
    this.playbackToken += 1;

    if (this.activeAudio) {
      try {
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
      } catch {
        // Ignore cleanup errors
      }
      this.activeAudio = null;
    }

    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
  }

  async playElevenLabs(
    text: string,
    callbacks: {
      onPlayStart: () => void;
      onEnded: () => void;
      onError: (errorMessage: string) => void;
    }
  ): Promise<void> {
    this.stop();
    const token = this.playbackToken;
    const cleanText = text.trim();
    if (!cleanText) {
      callbacks.onEnded();
      return;
    }

    try {
      let blob = this.audioCache.get(cleanText);
      if (!blob) {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cleanText }),
        });

        if (token !== this.playbackToken) return;

        const contentType = response.headers.get("content-type") || "";
        if (!response.ok || contentType.includes("application/json")) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || `TTS request failed (${response.status})`);
        }

        const fetchedBlob = await response.blob();
        if (token !== this.playbackToken) return;
        if (fetchedBlob.size === 0) {
          throw new Error("Server se khali audio file mili.");
        }

        if (this.audioCache.size >= this.maxCacheEntries) {
          const oldestKey = this.audioCache.keys().next().value;
          if (oldestKey !== undefined) {
            this.audioCache.delete(oldestKey);
          }
        }
        this.audioCache.set(cleanText, fetchedBlob);
        blob = fetchedBlob;
      }

      const blobUrl = URL.createObjectURL(blob);
      this.activeBlobUrl = blobUrl;

      const audio = new Audio(blobUrl);
      this.activeAudio = audio;

      audio.onended = () => {
        if (this.activeBlobUrl === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          this.activeBlobUrl = null;
        }
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (token === this.playbackToken) {
          callbacks.onEnded();
        }
      };

      audio.onerror = () => {
        if (this.activeBlobUrl === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          this.activeBlobUrl = null;
        }
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (token === this.playbackToken) {
          const msg = "Browser audio element audio file play nahi kar paya.";
          console.warn("[Optimus Audio]", msg);
          callbacks.onError(msg);
        }
      };

      await audio.play();
      if (token === this.playbackToken) {
        callbacks.onPlayStart();
      }
    } catch (err) {
      if (token !== this.playbackToken) return;
      const message = err instanceof Error ? err.message : String(err);
      console.warn("[Optimus Audio]", message);
      callbacks.onError(message);
    }
  }
}
