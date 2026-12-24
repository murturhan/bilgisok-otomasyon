// REV 002/25DEC26 - long soru ekrani: BrandPill eklendi (dikey etiket intro/outro/shorts icin aynen)
// REV 001/26MAY26 - idle bounce eklendi
import React from "react";
import { useCurrentFrame } from "remotion";
import { BRAND, FONTS, SORU_EKRANI } from "../styles/theme";

interface VerticalBrandTagProps {
  text?: string;
  side?: "right" | "left";
  topOffset?: number;
  bottomOffset?: number;
  fontSize?: number;
}

/**
 * Sağ (veya sol) kenarda dikey marka yazısı.
 * Kuyruk YOK - sadece dikey yazı.
 * Kullanıcı talebi: kuyruk SADECE progress bar üzerinde olacak.
 */
export const VerticalBrandTag: React.FC<VerticalBrandTagProps> = ({
  text = "GENIMINI TESTS",
  side = "right",
  topOffset = 200,
  bottomOffset = 200,
  fontSize = 28,
}) => {
  const frame = useCurrentFrame();
  const BOUNCE_PHASE = 60;
  const idleBounce = Math.sin((frame + BOUNCE_PHASE) * 0.08) * 4;
  return (
    <div
      style={{
        position: "absolute",
        top: topOffset,
        bottom: bottomOffset,
        [side]: 8,
        zIndex: 25,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        transform: `translateY(${idleBounce}px)`,
      }}
    >
      <div
        style={{
          writingMode: "vertical-rl",
          textOrientation: "mixed",
          transform: side === "right" ? "rotate(0deg)" : "rotate(180deg)",
          fontSize,
          fontFamily: FONTS.display,
          fontWeight: 900,
          color: BRAND.white,
          letterSpacing: 6,
          textShadow: `
            -2px -2px 0 ${BRAND.black},
            2px -2px 0 ${BRAND.black},
            -2px 2px 0 ${BRAND.black},
            2px 2px 0 ${BRAND.black}
          `,
          opacity: 0.9,
          textTransform: "uppercase",
        }}
      >
        {text}
      </div>
    </div>
  );
};

/** Long soru ekrani: dikey serit yerine sag ustte rozet. */
export const BrandPill: React.FC<{ text?: string }> = ({ text = "GENIMINI TESTS" }) => (
  <div
    style={{
      position: "absolute", top: 34, right: 40, zIndex: 60,
      display: "flex", alignItems: "center", gap: 14, padding: "10px 26px 10px 16px",
      background: "rgba(27,17,71,.85)", border: "5px solid #FFFFFF", borderRadius: 999,
      fontFamily: FONTS.soru, fontWeight: 700, fontSize: 32, lineHeight: 1, color: "#FFFFFF",
      whiteSpace: "nowrap", textTransform: "uppercase",
    }}
  >
    <div style={{ width: 32, height: 32, borderRadius: "50%", background: SORU_EKRANI.sari }} />
    {text}
  </div>
);
