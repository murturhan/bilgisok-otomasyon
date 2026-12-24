// REV 001/25DEC26 - tam ekran soru/fun fact arka plani (long soru ekrani)
import React from "react";
import { AbsoluteFill, Img, Loop, OffthreadVideo, Sequence, getInputProps, useVideoConfig } from "remotion";
import { SORU_EKRANI } from "../styles/theme";

// Video kendi suresi kadar oynar, sonra basa doner (QuestionScene LoopedVideo ile ayni kural).
const FullVideo: React.FC<{ src: string; style: React.CSSProperties }> = ({ src, style }) => {
  const { fps } = useVideoConfig();
  const sure = Number((getInputProps() as any)?.video_durations?.[src]) || 0;
  const video = <OffthreadVideo src={src} muted style={style} />;
  if (!(sure > 0)) return video;
  return <Loop durationInFrames={Math.max(1, Math.floor(sure * fps))}>{video}</Loop>;
};

interface MediaLayerProps {
  src?: string;
  videoSrc?: string;
  /** Verilirse video bu karede 0'dan baslar (fact videosu) */
  videoFrom?: number;
  blur?: number;
  brightness?: number;
  saturate?: number;
  contrast?: number;
  opacity?: number;
}

/** Tek gorsel/video, cercevesiz tam ekran. */
export const MediaLayer: React.FC<MediaLayerProps> = ({
  src, videoSrc, videoFrom, blur = 0, brightness = 1, saturate = 1, contrast = 1, opacity = 1,
}) => {
  if (!src && !videoSrc) return null;
  const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
  return (
    <AbsoluteFill
      style={{
        opacity,
        filter: `${blur > 0.05 ? `blur(${blur}px) ` : ""}saturate(${saturate}) contrast(${contrast}) brightness(${brightness})`,
        // blur kenarlarda seffaflasir; hafif buyutme bunu kadraj disina iter
        transform: `scale(${1 + blur * 0.004})`,
      }}
    >
      {videoSrc ? (
        videoFrom !== undefined ? (
          <Sequence from={videoFrom} layout="none"><FullVideo src={videoSrc} style={style} /></Sequence>
        ) : (
          <FullVideo src={videoSrc} style={style} />
        )
      ) : (
        <Img src={src as string} style={style} />
      )}
    </AbsoluteFill>
  );
};

/** Sahne 1 perdesi: tum kareyi kaplar, soru metni okunsun. */
export const QuestionScrim: React.FC<{ opacity: number }> = ({ opacity }) => (
  <AbsoluteFill style={{ opacity, background: SORU_EKRANI.perdeSoru }} />
);

/** Sahne 3-4 perdesi: sadece ust ve alt uclar, ortasi acik. */
export const EdgeScrim: React.FC<{ opacity: number; topHeight: number }> = ({ opacity, topHeight }) => (
  <AbsoluteFill style={{ opacity }}>
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: topHeight, background: "linear-gradient(180deg, rgba(14,8,46,.8), rgba(14,8,46,0))" }} />
    <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 360, background: "linear-gradient(0deg, rgba(14,8,46,.82), rgba(14,8,46,0))" }} />
  </AbsoluteFill>
);

/** En alttaki sabit sari serit. */
export const BottomStripe: React.FC = () => (
  <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 16, background: SORU_EKRANI.sari, zIndex: 60 }} />
);
