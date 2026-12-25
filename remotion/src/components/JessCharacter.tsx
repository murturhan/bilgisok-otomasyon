// REV 003/25DEC26 - Correct balonu kalkti: SpeechBubble'in saga bakan kuyrugu geri alindi
// REV 002/25DEC26 - SpeechBubble: sagdan konumlama ve saga bakan kuyruk
// REV 001/25DEC26 - long soru ekrani: JessStage + SpeechBubble eklendi (JessCharacter aynen)
import React from "react";
import { useCurrentFrame, interpolate, Img } from "remotion";
import { FONTS, SORU_EKRANI } from "../styles/theme";
import { TwemojiText } from "./TwemojiText";

interface JessCharacterProps {
  pose: "intro" | "question" | "thinking" | "correct" | "outro" | "transition";
  poses: { [key: string]: string | undefined };
  position?: "center" | "bottom-right" | "bottom-left" | "bottom-center" | "right" | "left";
  size?: number;
  animate?: boolean;
  customStyle?: React.CSSProperties;
}

export const JessCharacter: React.FC<JessCharacterProps> = ({
  pose,
  poses,
  position = "bottom-right",
  size = 350,
  animate = true,
  customStyle,
}) => {
  const frame = useCurrentFrame();
  
  const posePath = poses[pose];
  if (!posePath) {
    return null;
  }
  
  const bobbing = animate ? Math.sin(frame * 0.08) * 8 : 0;
  const rotating = animate ? Math.sin(frame * 0.05) * 1.5 : 0;

  const positionStyles: { [key: string]: React.CSSProperties } = {
    "center": {
      position: "absolute",
      left: "50%",
      top: "50%",
      transform: `translate(-50%, calc(-50% + ${bobbing}px)) rotate(${rotating}deg)`,
    },
    "bottom-right": {
      position: "absolute",
      right: 40,
      bottom: 40 + bobbing,
      transform: `rotate(${rotating}deg)`,
    },
    "bottom-left": {
      position: "absolute",
      left: 40,
      bottom: 40 + bobbing,
      transform: `rotate(${rotating}deg)`,
    },
    "bottom-center": {
      position: "absolute",
      left: "50%",
      bottom: 20,
      transform: `translateX(-50%) translateY(${-bobbing}px) rotate(${rotating}deg)`,
    },
    "right": {
      position: "absolute",
      right: 40,
      top: "50%",
      transform: `translateY(calc(-50% + ${bobbing}px)) rotate(${rotating}deg)`,
    },
    "left": {
      position: "absolute",
      left: 40,
      top: "50%",
      transform: `translateY(calc(-50% + ${bobbing}px)) rotate(${rotating}deg)`,
    },
  };

  return (
    <div style={{ ...positionStyles[position], zIndex: 10, ...customStyle }}>
      <Img
        src={posePath}
        style={{
          width: size,
          height: "auto",
          filter: "drop-shadow(0 12px 20px rgba(0,0,0,0.4))",
        }}
      />
    </div>
  );
};

/**
 * Long soru ekrani: Jess'i yukseklik + yatay merkez ile konumlar.
 * Poz PNG'leri kare; `centerX` gorselin merkezidir.
 */
export const JessStage: React.FC<{
  src?: string;
  height: number;
  centerX: number;
  bottom: number;
  zIndex?: number;
}> = ({ src, height, centerX, bottom, zIndex = 10 }) => {
  const frame = useCurrentFrame();
  if (!src) return null;
  return (
    <Img
      src={src}
      style={{
        position: "absolute", height, width: "auto", left: centerX, bottom, zIndex,
        transformOrigin: "50% 100%",
        transform: `translateX(-50%) rotate(${Math.sin(frame * 0.05) * 1.2}deg) scale(${1 + Math.sin(frame * 0.1) * 0.008})`,
        filter: "drop-shadow(0 14px 22px rgba(0,0,0,.45))",
      }}
    />
  );
};

/** Jess konusma balonu. Kuyruk altta, Jess'e bakar. */
export const SpeechBubble: React.FC<{ text: string; left: number; bottom: number; scale: number }> = ({
  text, left, bottom, scale,
}) => (
  <div
    style={{
      position: "absolute", left, bottom, zIndex: 35,
      transform: `scale(${scale}) rotate(-2deg)`, transformOrigin: "25% 120%",
      background: "#FFFFFF", border: `7px solid ${SORU_EKRANI.lacivert}`, borderRadius: 40, padding: "16px 30px",
      fontFamily: FONTS.soru, fontWeight: 700, fontSize: 46, lineHeight: 1.1,
      color: SORU_EKRANI.lacivert, whiteSpace: "nowrap", boxShadow: "0 10px 0 rgba(27,17,71,.5)",
    }}
  >
    <TwemojiText text={text} />
    <div
      style={{
        position: "absolute", left: 70, bottom: -20, width: 28, height: 28, background: "#FFFFFF",
        borderRight: `7px solid ${SORU_EKRANI.lacivert}`, borderBottom: `7px solid ${SORU_EKRANI.lacivert}`,
        transform: "rotate(45deg)",
      }}
    />
  </div>
);
