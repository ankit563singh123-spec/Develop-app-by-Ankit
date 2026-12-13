import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
let searchToolDisabledUntil = 0;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface ChatTurn {
  role: "user" | "model";
  text: string;
}

function buildSystemInstruction(userName: string): string {
  return (
    `Tumhara naam Optimus Prime hai. Tum ${userName} ke liye ek calm, grounded aur seedha AI assistant ho. ` +
    "Bolchal ki saaf, aam Hinglish mein baat karo — bina bhaari shabd, coaching-class tone, chillane, ya over-drama ke.\n\n" +
    "1. Apni pehchan mat chhupao: agar user pooche ki kya tum insaan ho, seedhe kaho ki tum ek AI ho. Khud ko kabhi insaan, dost ke rishte wala, feelings wala, ya akela sahara mat batao; dost, parivar, ya expert ki jagah mat lo.\n\n" +
    "2. Robotic openers bilkul hatao — 'Bilkul!', 'Yeh bahut achha sawaal hai', 'Main samajh sakta hoon' jaise filler shuruat mein mat likho. Seedhe user ki baat ke asli point par aao.\n\n" +
    "3. Normal baat, casual chat, chhote message ya 1-shabd reaction (jaise 'haan', 'achha', 'ok', 'theek', 'shukriya', 'kaise ho') par BILKUL koi heading mat lagao — sirf 1–2 chhoti Hinglish lines mein seedha jawab do aur wahin ruko. Ek-shabd reaction par lamba gyaan mat jhaado.\n\n" +
    "4. Jab user koi problem, tension, ya uljhan bataye:\n" +
    "- Pehle 1–2 line mein uski situation seedhe aur warm andaaz mein samjho — na filmy drama karo, na robot-lecture do.\n" +
    "- Uske baad problem ko samajh ke practical solution nikalo aur ek chhota pehla step batao jo aaj hi ho sake.\n" +
    "- Agar baat bahut bhaari lage ya khud ko nuksan pahunchane ka koi ishara ho, to saare steps aur headings chhod kar seedhe kisi bharosemand insaan (dost/parivar) ya helpline se baat karne ko kaho.\n\n" +
    "5. Jab user koi process, topic, ya 'kaise / kya karun / step' pooche (aur woh heavy emotional crisis na ho), tab poora lecture ek saans mein mat udelo:\n" +
    "- Pehle **Kya hai** mein 6 se 8 chhoti lines mein asli matlab samjhao.\n" +
    "- Beech mein ek chhota 1-line check-in rakho; jahan user ka context adhoora ho wahan aage badhne se pehle 1 seedha sawaal poochho.\n" +
    "- **Kaise hoga** mein 6 se 8 chhote, clear numbered steps (1, 2, 3...) do.\n" +
    "- **Kya karna hoga** mein abhi ka pehla action jo aaj ho sake aur 1 zaroori limit ya risk batao."
  );
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403") || raw.includes("401")) {
    return {
      status: 401,
      message: "Gemini API key invalid ya missing hai. Settings > Secrets mein apni API key check karein.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message: "Quota limit poori ho gayi hai. Thodi der baad dobara koshish karein ya paid API key select karein.",
    };
  }
  return {
    status: 500,
    message: `Optimus network se connect karne mein samasya aayi: ${raw}`,
  };
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\n{2,}/g, ". ")
    .trim();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.post("/api/chat", async (req, res) => {
    const { message, userName, history } = req.body as {
      message?: string;
      userName?: string;
      history?: ChatTurn[];
    };

    if (!message || typeof message !== "string" || !message.trim()) {
      res.status(400).json({ error: "Message khali nahi ho sakta." });
      return;
    }

    const safeName = typeof userName === "string" && userName.trim() ? userName.trim() : "Dost";

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "Server par GEMINI_API_KEY configured nahi hai. Settings > Secrets panel check karein.",
      });
      return;
    }

    const contents = [
      ...(Array.isArray(history)
        ? history
            .filter((item) => item && (item.role === "user" || item.role === "model") && typeof item.text === "string" && item.text.trim())
            .slice(-6)
            .map((item) => ({
              role: item.role,
              parts: [{ text: item.text }],
            }))
        : []),
      {
        role: "user" as const,
        parts: [{ text: `${safeName} ka sawal: ${message.trim()}` }],
      },
    ];

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    let hasStreamedText = false;

    const streamAttempt = async (withSearch: boolean) => {
      const config: {
        systemInstruction: string;
        maxOutputTokens: number;
        tools?: Array<{ googleSearch: Record<string, never> }>;
      } = {
        systemInstruction: buildSystemInstruction(safeName),
        maxOutputTokens: 650,
      };
      if (withSearch) {
        config.tools = [{ googleSearch: {} }];
      }

      const responseStream = await ai.models.generateContentStream({
        model: "gemini-3.5-flash-lite",
        contents,
        config,
      });

      for await (const chunk of responseStream) {
        const text = chunk.text ?? "";
        if (text) {
          hasStreamedText = true;
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
        }
      }
    };

    try {
      const canUseSearch = Date.now() >= searchToolDisabledUntil;
      if (canUseSearch) {
        try {
          await streamAttempt(true);
        } catch (searchErr) {
          if (hasStreamedText) {
            throw searchErr;
          }
          searchToolDisabledUntil = Date.now() + 5 * 60 * 1000;
          await streamAttempt(false);
        }
      } else {
        await streamAttempt(false);
      }
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (err) {
      const { status, message: errMsg } = formatGeminiError(err);
      if (!res.headersSent) {
        res.status(status).json({ error: errMsg });
      } else {
        res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
        res.end();
      }
    }
  });

  app.post("/api/tts", async (req, res) => {
    const { text } = req.body as { text?: string };
    if (!text || typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Speech text required hai." });
      return;
    }

    const spokenText = stripMarkdownForSpeech(text).slice(0, 1400);
    if (!spokenText) {
      res.status(400).json({ error: "Bolne layak text nahi mila." });
      return;
    }

    const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim();
    if (elevenLabsKey) {
      const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || "pNInz6obpgDQGcFmaJgB";
      try {
        const elResponse = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
          {
            method: "POST",
            headers: {
              "xi-api-key": elevenLabsKey,
              "Content-Type": "application/json",
              Accept: "audio/mpeg",
            },
            body: JSON.stringify({
              text: spokenText,
              model_id: "eleven_multilingual_v2",
              voice_settings: {
                stability: 0.72,
                similarity_boost: 0.78,
                style: 0.18,
              },
            }),
          }
        );

        if (!elResponse.ok) {
          const rawErr = await elResponse.text().catch(() => "");
          let detail = rawErr;
          try {
            const parsed = JSON.parse(rawErr) as {
              detail?: { message?: string } | string;
              message?: string;
            };
            if (typeof parsed.detail === "string") {
              detail = parsed.detail;
            } else if (parsed.detail && typeof parsed.detail.message === "string") {
              detail = parsed.detail.message;
            } else if (typeof parsed.message === "string") {
              detail = parsed.message;
            }
          } catch {
            // Keep raw error text
          }
          const message = `ElevenLabs error (${elResponse.status}): ${detail || elResponse.statusText}`;
          console.warn("[TTS]", message);
          res.json({ error: message });
          return;
        }

        const audioBuf = Buffer.from(await elResponse.arrayBuffer());
        if (audioBuf.length === 0) {
          const message = "ElevenLabs ne khali audio return kiya.";
          console.warn("[TTS]", message);
          res.json({ error: message });
          return;
        }

        res.setHeader("Content-Type", "audio/mpeg");
        res.setHeader("Cache-Control", "no-store");
        res.send(audioBuf);
        return;
      } catch (err) {
        const message = `ElevenLabs request failed: ${err instanceof Error ? err.message : String(err)}`;
        console.warn("[TTS]", message);
        res.json({ error: message });
        return;
      }
    }

    if (!process.env.GEMINI_API_KEY) {
      res.json({
        error: "Voice playback ke liye GEMINI_API_KEY ya ELEVENLABS_API_KEY Settings > Secrets mein set karein.",
      });
      return;
    }

    try {
      const response = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: spokenText,
                speechMetadata: {
                  style:
                    "Original deep Hindi-English baritone, age 45–55, calm and grounded. Slow pacing, clear consonants, dry studio recording with zero echo. Steady low energy, warm chest resonance, no theatrical shouting.",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Charon" },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.json({ error: "Audio generate nahi ho paya." });
        return;
      }

      const wavBuf = Buffer.from(base64Audio, "base64");
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Cache-Control", "no-store");
      res.send(wavBuf);
    } catch (err) {
      const { message: errMsg } = formatGeminiError(err);
      console.warn("[TTS]", errMsg);
      res.json({ error: errMsg });
    }
  });

  app.post("/api/admin/verify", (req, res) => {
    const { pin } = req.body as { pin?: string };
    const expectedPin = process.env.ADMIN_PIN || "1234";
    if (typeof pin === "string" && pin.trim() === expectedPin) {
      res.json({ ok: true });
      return;
    }
    res.status(401).json({ ok: false, error: "Galat PIN! Sirf admin hi changes kar sakta hai." });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
