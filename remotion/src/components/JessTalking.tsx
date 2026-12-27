// REV 001/26ARA26 - shorts: Jess sese gore salinir ve agzini oynatir (JessStage aynen, long onu kullanmaya devam eder)
import React, { useMemo } from "react";
import { Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { useAudioData } from "@remotion/media-utils";

/** Agiz halleri. "o" pozun kendi agzidir, dosyasi yoktur; digerleri pozun USTUNE konan seffaf yamalar. */
type Mouth = "kapali" | "yari" | "o" | "genis";
// public/jess-agiz: Drive'dan inen public/jess klasorunden AYRI, montajda silinmez. Yamalar jess-question.png'e gore kesildi.
const MOUTH_FILES: Record<Exclude<Mouth, "o">, string> = {
  kapali: "jess-agiz/soru-kapali.png",
  yari: "jess-agiz/soru-yari.png",
  genis: "jess-agiz/soru-genis.png",
};
const MOUTH_HOLD = 3; // her hal en az 3 kare
const MAX_LIFT = 12; // px
const TILT_IDLE = 0.5; // derece
const TILT_TALK = 1.3; // derece; toplam 2'yi gecmez

interface Speech {
  body: number[]; // 0..1, yumusatilmis: govde
  mouth: Mouth[]; // agiz hali
}

/** Ham dalgadan kare basina siddet (RMS) → govde zarfi ve agiz halleri. Sadece sese bagli, her karede ayni sonuc. */
function analyseSpeech(wave: Float32Array, sampleRate: number, fps: number): Speech {
  const per = sampleRate / fps;
  const n = Math.ceil(wave.length / per);
  const rms = Array.from({ length: n }, (_, f) => {
    const from = Math.floor(f * per);
    const to = Math.min(wave.length, Math.floor((f + 1) * per));
    let sum = 0;
    for (let i = from; i < to; i++) sum += wave[i] * wave[i];
    return Math.sqrt(sum / Math.max(1, to - from));
  });
  // Dosyanin kendi yuksek seviyesine gore olcekle: kisik ve gur kayitlar ayni gorunur
  const loud = [...rms].sort((a, b) => a - b)[Math.floor(n * 0.92)] || 1;
  const level = rms.map((v) => Math.min(1, v / loud));

  const body = level.map((_, f) => {
    let sum = 0, weight = 0;
    for (let k = -8; k <= 8; k++) {
      const w = Math.exp(-(k * k) / 32);
      sum += w * (level[f + k] ?? 0);
      weight += w;
    }
    return Math.min(1, sum / weight / 0.75);
  });

  const mouth: Mouth[] = [];
  while (mouth.length < n) {
    const part = level.slice(mouth.length, mouth.length + MOUTH_HOLD);
    const v = part.reduce((a, b) => a + b, 0) / part.length;
    const state: Mouth = v < 0.1 ? "kapali" : v < 0.35 ? "yari" : v < 0.68 ? "o" : "genis";
    for (let k = 0; k < MOUTH_HOLD; k++) mouth.push(state);
  }
  return { body, mouth };
}

interface JessTalkingProps {
  src?: string;
  height: number;
  centerX: number;
  bottom: number;
  zIndex?: number;
  /** Konusma dosyasi (staticFile adresi) ve sahnede basladigi kare */
  audioSrc?: string;
  audioFrom: number;
  /** Agiz yamalari sadece jess-question pozu icin var */
  mouths?: boolean;
}

const JessBody: React.FC<JessTalkingProps & { speech?: Speech | null }> = ({
  src, height, centerX, bottom, zIndex = 10, audioFrom, mouths, speech,
}) => {
  const frame = useCurrentFrame();
  if (!src) return null;
  const at = frame - audioFrom;
  const body = speech?.body[at] ?? 0;
  const mouth: Mouth = speech ? speech.mouth[at] ?? "kapali" : "o";
  const tilt = Math.sin(frame * 0.05) * TILT_IDLE + Math.sin(frame * 0.13) * TILT_TALK * body;
  return (
    <div
      style={{
        position: "absolute", width: height, height, left: centerX, bottom, zIndex,
        transformOrigin: "50% 80%",
        transform: `translateX(-50%) translateY(${-MAX_LIFT * body}px) rotate(${tilt}deg)`,
        filter: "drop-shadow(0 14px 22px rgba(0,0,0,.45))",
      }}
    >
      <Img src={src} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      {mouths && (Object.keys(MOUTH_FILES) as Array<keyof typeof MOUTH_FILES>).map((key) => (
        // Hepsi hep yuklu durur, sadece gorunurluk degisir: hal degisirken bos kare olmaz
        <Img
          key={key}
          src={staticFile(MOUTH_FILES[key])}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: mouth === key ? 1 : 0 }}
        />
      ))}
    </div>
  );
};

const JessWithAudio: React.FC<JessTalkingProps & { audioSrc: string }> = (props) => {
  const { fps } = useVideoConfig();
  const data = useAudioData(props.audioSrc);
  const speech = useMemo(
    () => (data ? analyseSpeech(data.channelWaveforms[0], data.sampleRate, fps) : null),
    [data, fps]
  );
  return <JessBody {...props} speech={speech} />;
};

export const JessTalking: React.FC<JessTalkingProps> = (props) =>
  props.audioSrc ? <JessWithAudio {...props} audioSrc={props.audioSrc} /> : <JessBody {...props} />;
