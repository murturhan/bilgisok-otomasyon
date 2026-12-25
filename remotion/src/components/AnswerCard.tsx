// REV 005/25DEC26 - AnswerPill: okunan sik vurgusu (highlight: 1.06 buyume + sari kontur)
// REV 004/25DEC26 - CorrectCard: emoji tik yerine SVG tik (yesil ustunde secilsin)
// REV 003/25DEC26 - long soru ekrani: AnswerPill + CorrectCard eklendi (AnswerCard shorts icin aynen)
// REV 002/25JUN26 - flag raw text → TwemojiText (Flagpedia image render)
import React from "react";
import { useCurrentFrame, useVideoConfig, interpolate, spring } from "remotion";
import { BRAND, FONTS, ANSWER_BADGE_COLORS, SORU_EKRANI } from "../styles/theme";
import { TwemojiText } from "./TwemojiText";

export type AnswerState = "idle" | "revealedCorrect" | "revealedDim";

interface AnswerCardProps {
  letter: "A" | "B" | "C";
  text: string;
  flag?: string;
  state: AnswerState;
  enterFrame: number;
  revealFrame?: number;
  large?: boolean;
  /**
   * Aktif okunma kontrolü:
   * Bu şıkkın "okunmaya başladığı" ve "okunmasının bittiği" frame'ler.
   * Bu aralıkta şık hafif sallanır + büyür + parlar.
   */
  readingStartFrame?: number;
  readingEndFrame?: number;
}

export const AnswerCard: React.FC<AnswerCardProps> = ({
  letter,
  text,
  flag,
  state,
  enterFrame,
  revealFrame = 0,
  large = false,
  readingStartFrame,
  readingEndFrame,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  
  // Entry animasyonu - sağdan kayarak gelir, alt-aşağı hafif bounce
  const enterAnim = spring({
    frame: frame - enterFrame,
    fps,
    config: { damping: 12, stiffness: 110 },
  });
  const enterTranslateX = interpolate(enterAnim, [0, 1], [400, 0]);
  const enterTranslateY = interpolate(enterAnim, [0, 0.7, 1], [-20, 8, 0]);
  const enterOpacity = interpolate(enterAnim, [0, 0.5, 1], [0, 1, 1]);
  
  const revealAnim = spring({
    frame: frame - revealFrame,
    fps,
    config: { damping: 12, stiffness: 100 },
  });
  
  let targetScale = 1;
  let targetOpacity = 1;
  let bgColor = "rgba(255, 255, 255, 0.92)";
  let textColor = BRAND.black;
  let badgeColor: string = ANSWER_BADGE_COLORS[letter];
  let borderWidth = 0;
  let extraShadow = "";
  let dimFilter = "";
  
  if (state === "revealedCorrect") {
    targetScale = 1.15;
    bgColor = "#FFFFFF";
    textColor = BRAND.black;
    badgeColor = BRAND.correctGreen;
    borderWidth = 5;
    extraShadow = `, 0 0 40px ${BRAND.correctGreen}, 0 0 80px ${BRAND.correctGreen}`;
  } else if (state === "revealedDim") {
    targetScale = 0.92;
    targetOpacity = 0.55;
    dimFilter = "saturate(0.4) brightness(0.9)";
  }
  
  const isRevealed = state !== "idle";
  const revealProgress = isRevealed
    ? interpolate(revealAnim, [0, 1], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;
  
  const currentScale = 1 + (targetScale - 1) * revealProgress;
  const currentOpacity = 1 + (targetOpacity - 1) * revealProgress;
  
  const correctPulse = state === "revealedCorrect"
    ? 1 + Math.sin(frame * 0.2) * 0.03
    : 1;
  
  // OKUNAN ŞIK SALLANMASI - bu şık şu an okunuyorsa hafif titreşim + büyüme + parlama
  let readingWobble = 0;
  let readingScale = 1;
  let readingGlow = "";
  if (
    state === "idle" &&
    readingStartFrame !== undefined &&
    readingEndFrame !== undefined &&
    frame >= readingStartFrame &&
    frame < readingEndFrame
  ) {
    const localFrame = frame - readingStartFrame;
    // Hızlı sallanma: ~6 derece sinüs
    readingWobble = Math.sin(localFrame * 0.35) * 2.5;
    // Hafif büyüme spring
    const wobbleSpring = spring({
      frame: localFrame,
      fps,
      config: { damping: 12, stiffness: 130 },
    });
    readingScale = 1 + interpolate(wobbleSpring, [0, 1], [0, 0.08]);
    // Sarı parlama (highlighted vibe)
    readingGlow = `, 0 0 28px rgba(255, 200, 50, 0.55), 0 0 50px rgba(255, 215, 100, 0.35)`;
  }
  
  const BOUNCE_PHASE = letter === "A" ? 15 : letter === "B" ? 30 : 45;
  const idleBounce = state === "idle" ? Math.sin((frame + BOUNCE_PHASE) * 0.08) * 4 : 0;

  const cardPadding = large ? "28px 42px" : "24px 34px";
  const badgeSize = large ? 86 : 74;
  const textSize = large ? 52 : 44;
  const letterSize = large ? 42 : 38;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        padding: cardPadding,
        backgroundColor: bgColor,
        borderRadius: 50,
        border: borderWidth > 0 ? `${borderWidth}px solid ${BRAND.correctGreen}` : "none",
        opacity: enterOpacity * currentOpacity,
        transform: `translateX(${enterTranslateX}px) translateY(${enterTranslateY + idleBounce}px) scale(${currentScale * correctPulse * readingScale}) rotate(${readingWobble}deg)`,
        boxShadow: `0 8px 24px rgba(0,0,0,0.35)${extraShadow}${readingGlow}`,
        width: "100%",
        filter: dimFilter,
      }}
    >
      <div
        style={{
          minWidth: badgeSize,
          width: badgeSize,
          height: badgeSize,
          backgroundColor: badgeColor,
          color: BRAND.white,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: letterSize,
          fontFamily: FONTS.display,
          fontWeight: 900,
          border: `3px solid ${BRAND.white}`,
          boxShadow: `0 4px 8px rgba(0,0,0,0.3), inset 0 -3px 6px rgba(0,0,0,0.2)`,
          flexShrink: 0,
        }}
      >
        {letter}
      </div>
      
      {flag && flag.trim().length > 0 && (
        <div
          style={{
            fontSize: large ? 48 : 42,
            lineHeight: 1,
            flexShrink: 0,
          }}
        >
          <TwemojiText text={flag} />
        </div>
      )}
      
      <div
        style={{
          fontSize: textSize,
          fontFamily: FONTS.display,
          fontWeight: 900,
          color: textColor,
          flex: 1,
          letterSpacing: 0.8,
          textTransform: "uppercase",
        }}
      >
        <TwemojiText text={text} />
      </div>
    </div>
  );
};

// ═══ LONG SORU EKRANI (dort sahneli duzen) ═══════════════════════════════
// Yukaridaki AnswerCard shorts tarafindan kullaniliyor, degismedi.

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpColor = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], t))).join(",")})`;
};
/** Fredoka 700 icin yaklasik karakter genisligi ile tek satira sigan font. */
const fitFont = (text: string, avail: number, max: number, min: number) =>
  Math.max(min, Math.min(max, Math.floor(avail / (Math.max(1, text.length) * 0.58))));

export const PILL_HEIGHT = 152;
export const PILL_TILTS = [-1.4, 0.9, -0.8];
export const PILL_LIFTS = [0, -8, 0];

const hasFlag = (flag?: string) => !!flag && !!flag.trim();
const slotFont = (text: string, flag: string | undefined, width: number) =>
  fitFont(text, width - 18 - 40 - 108 - 16 - (hasFlag(flag) ? 70 : 0), 54, 26);

interface PillProps {
  letter: "A" | "B" | "C";
  text: string;
  flag?: string;
  /** Alt siradaki kart genisligi (px) */
  slotWidth: number;
}

const LetterCircle: React.FC<{ letter: string; size: number; border: number; color: string; borderColor: string }> = ({
  letter, size, border, color, borderColor,
}) => (
  <div
    style={{
      width: size, height: size, flexShrink: 0, boxSizing: "border-box", borderRadius: "50%",
      background: color, border: `${border}px solid ${borderColor}`, color: "#FFFFFF",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.56, lineHeight: 1,
    }}
  >
    {letter}
  </div>
);

/** Alt siradaki beyaz sik. */
export const AnswerPill: React.FC<PillProps & { index: number; dim: number; highlight?: number; hidden?: boolean; offsetX?: number }> = ({
  letter, text, flag, slotWidth, index, dim, highlight = 0, hidden = false, offsetX = 0,
}) => (
  <div
    style={{
      flex: 1, minWidth: 0, height: PILL_HEIGHT, boxSizing: "border-box",
      display: "flex", alignItems: "center", gap: 16, padding: "0 26px 0 14px",
      background: "#FFFFFF", border: `9px solid ${lerpColor(SORU_EKRANI.lacivert, SORU_EKRANI.sari, highlight)}`, borderRadius: 999,
      boxShadow: "0 15px 0 rgba(27,17,71,.6), 0 28px 44px rgba(0,0,0,.55)",
      transform: `translate(${offsetX}px, ${PILL_LIFTS[index]}px) rotate(${PILL_TILTS[index]}deg) scale(${1 + 0.06 * highlight})`,
      opacity: lerp(1, 0.38, dim),
      filter: dim > 0 ? `grayscale(${0.85 * dim})` : undefined,
      visibility: hidden ? "hidden" : "visible",
      fontFamily: FONTS.soru, fontWeight: 700, color: SORU_EKRANI.lacivert,
    }}
  >
    <LetterCircle letter={letter} size={108} border={7} color={SORU_EKRANI.harf[letter]} borderColor={SORU_EKRANI.lacivert} />
    {hasFlag(flag) && <TwemojiText text={flag as string} style={{ fontSize: 54, lineHeight: 1, flexShrink: 0 }} />}
    <div style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: slotFont(text, flag, slotWidth), lineHeight: 1 }}>
      <TwemojiText text={text} />
    </div>
  </div>
);

/**
 * Dogru cevap karti: alt siradaki yerinden (fly=0) ekran ortasina (fly=1),
 * oradan ust banda (dock=1) tasinir.
 */
export const CorrectCard: React.FC<PillProps & { index: number; startX: number; startY: number; fly: number; dock: number }> = ({
  letter, text, flag, slotWidth, index, startX, startY, fly, dock,
}) => {
  const { width, height } = useVideoConfig();
  const f3 = (slot: number, big: number, docked: number) => lerp(lerp(slot, big, fly), docked, dock);
  const t = Math.min(1, Math.max(0, fly));
  // Uzun cevaplar kareye sigsin
  const bigFont = fitFont(text, 1100, 86, 40);
  const dockFont = fitFont(text, 780, 74, 36);
  return (
    <div
      style={{
        position: "absolute",
        left: lerp(startX, width / 2, fly),
        top: f3(startY, height * 0.4, 58),
        transform: `translate(-50%, ${lerp(-50, 0, dock)}%) rotate(${f3(PILL_TILTS[index], -1.4, -1.2)}deg)`,
        display: "flex", alignItems: "center", justifyContent: "center", gap: f3(16, 24, 20),
        boxSizing: "border-box",
        minWidth: Math.max(0, slotWidth * (1 - t)),
        minHeight: PILL_HEIGHT,
        padding: `${f3(0, 24, 18)}px ${f3(26, 58, 50)}px ${f3(0, 24, 18)}px ${f3(14, 28, 24)}px`,
        background: lerpColor("#ffffff", SORU_EKRANI.dogruZemin, t),
        border: `${lerp(9, 13, t)}px solid ${lerpColor(SORU_EKRANI.lacivert, SORU_EKRANI.dogruKontur, t)}`,
        borderRadius: 999,
        boxShadow: "0 22px 0 rgba(10,56,28,.7), 0 40px 60px rgba(0,0,0,.6)",
        fontFamily: FONTS.soru, fontWeight: 700, whiteSpace: "nowrap", lineHeight: 1,
        color: lerpColor(SORU_EKRANI.lacivert, SORU_EKRANI.dogruMetin, t),
        zIndex: 40,
      }}
    >
      <LetterCircle
        letter={letter}
        size={f3(108, 128, 108)}
        border={lerp(7, 9, t)}
        color={lerpColor(SORU_EKRANI.harf[letter], SORU_EKRANI.dogruHarf, t)}
        borderColor={lerpColor(SORU_EKRANI.lacivert, SORU_EKRANI.dogruKontur, t)}
      />
      {hasFlag(flag) && <TwemojiText text={flag as string} style={{ fontSize: f3(54, 78, 66) }} />}
      <TwemojiText text={text} style={{ fontSize: f3(slotFont(text, flag, slotWidth), bigFont, dockFont) }} />
      <svg width={72 * t} height={72 * t} viewBox="0 0 72 72" style={{ flexShrink: 0 }}>
        <circle cx={36} cy={36} r={36} fill={SORU_EKRANI.dogruKontur} />
        <path d="M20 37.5 L31.5 49 L53 25.5" fill="none" stroke="#FFFFFF" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
};
