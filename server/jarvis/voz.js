// Pilar 7 · Voz opcional (ElevenLabs). Inactivo hasta que existan ELEVENLABS_API_KEY y ELEVENLABS_VOICE_ID en .env.
// Solo genera el archivo de audio; enviarlo a un cliente siempre requiere aprobación humana.
"use strict";
const fs = require("fs");

async function generarNotaVoz(texto, salida) {
  const clave = process.env.ELEVENLABS_API_KEY, voz = process.env.ELEVENLABS_VOICE_ID;
  if (!clave || !voz) return { activo: false, motivo: "Falta ELEVENLABS_API_KEY o ELEVENLABS_VOICE_ID en .env" };
  const t = String(texto || "").trim();
  if (!t || t.length > 600) throw new Error("Texto vacío o demasiado largo (máx. 600 caracteres)");
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voz)}`, {
    method: "POST",
    headers: { "xi-api-key": clave, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text: t, model_id: process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2" }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`ElevenLabs respondió ${res.status}`);
  fs.writeFileSync(salida, Buffer.from(await res.arrayBuffer()), { mode: 0o600 });
  return { activo: true, archivo: salida };
}

module.exports = { generarNotaVoz };
