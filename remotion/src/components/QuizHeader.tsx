// REV 005/25DEC26 - KeywordTitle: metin question.anahtar'dan (yoksa eski turetme), 1. kelime sari, 2. kelime ve ? mavi
// REV 004/25DEC26 - KeywordTitle: max-width 1360, font gercek harf genisligine gore kuculur (rozete degmez)
// REV 003/25DEC26 - NumberStar kalici, CountdownRing yildizin etrafinda halka oldu
// REV 002/25DEC26 - long soru ekrani: QuestionTitle, KeywordTitle, NumberStar, CountdownRing eklendi
// REV 001/26MAY26 - HighlightedText + idle bounce
import React from "react";
import { useCurrentFrame, useVideoConfig, interpolate, spring } from "remotion";
import { BRAND, FONTS, ThemeColor, THEME_COLORS, SORU_EKRANI } from "../styles/theme";
import { BurstBadge } from "./BurstBadge";
import { TopBar } from "./TopBar";
import { HighlightedText } from "./HighlightedText";
import { selectColoredIndices } from "../utils/colorWords";

interface QuizHeaderProps {
  questionNumber: number;
  questionText: string;
  showFrame?: number;
  isVertical?: boolean;
  theme?: ThemeColor;
  /** Fact modu - true ise: DID YOU KNOW + yeşil pill */
  isFactMode?: boolean;
  /** Fact modunda gösterilecek doğru cevap */
  correctAnswerText?: string;
  /** Fact modunun başlangıç frame'i */
  factShowFrame?: number;
}

export const QuizHeader: React.FC<QuizHeaderProps> = ({
  questionNumber,
  questionText,
  showFrame = 0,
  isVertical = false,
  theme = THEME_COLORS[0],
  isFactMode = false,
  correctAnswerText = "",
  factShowFrame = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  
  // ─── SORU MODU ANİMASYONLARI ───
  const badgeAnim = spring({
    frame: frame - showFrame,
    fps,
    config: { damping: 10, stiffness: 120 },
  });
  const badgeX = interpolate(badgeAnim, [0, 1], [-150, 0]);
  const badgeOpacity = interpolate(badgeAnim, [0, 0.5], [0, 1]);
  
  const textAnim = spring({
    frame: frame - showFrame - 5,
    fps,
    config: { damping: 14, stiffness: 100 },
  });
  const textY = interpolate(textAnim, [0, 1], [-30, 0]);
  const textOpacity = interpolate(textAnim, [0, 0.5], [0, 1]);
  
  // ─── FACT MODU ANİMASYONLARI ───
  const bulbAnim = spring({
    frame: frame - factShowFrame,
    fps,
    config: { damping: 12, stiffness: 110 },
  });
  const bulbX = interpolate(bulbAnim, [0, 1], [-200, 0]);
  const bulbOpacity = interpolate(bulbAnim, [0, 0.5], [0, 1]);
  const bulbPulse = 1 + Math.sin(frame * 0.15) * 0.06;
  
  const factTitleAnim = spring({
    frame: frame - factShowFrame - 6,
    fps,
    config: { damping: 13, stiffness: 100 },
  });
  const factTitleOpacity = interpolate(factTitleAnim, [0, 0.5], [0, 1]);
  const factTitleY = interpolate(factTitleAnim, [0, 1], [-20, 0]);
  
  const pillAnim = spring({
    frame: frame - factShowFrame - 12,
    fps,
    config: { damping: 11, stiffness: 110 },
  });
  const pillX = interpolate(pillAnim, [0, 1], [300, 0]);
  const pillOpacity = interpolate(pillAnim, [0, 0.5], [0, 1]);
  
  const idleBounce = Math.sin(frame * 0.08) * 4;

  // Boyutlar - soru başlığı font sabit, BAR 1/3 büyütüldü (kullanıcı talebi)
  const badgeSize = isVertical ? 160 : 180;
  const fontSize = isVertical ? 78 : 90;
  const barHeight = isVertical ? 267 : 293;
  const padding = isVertical ? 28 : 50;

  // ═══ FACT MODU: Ampul sol + DID YOU KNOW + yeşil pill sağ ═══
  if (isFactMode) {
    const bulbSize = isVertical ? 110 : 140;
    const didYouKnowFontSize = isVertical ? 72 : 86;
    const pillFontSize = isVertical ? 62 : 76;
    
    return (
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: barHeight, transform: `translateY(${idleBounce}px)` }}>
      <TopBar theme={theme} height={barHeight}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            width: "100%",
            paddingLeft: padding,
            paddingRight: padding,
            gap: 16,
          }}
        >
          {/* SOL: Ampul */}
          <div
            style={{
              transform: `translateX(${bulbX}px) scale(${bulbPulse})`,
              opacity: bulbOpacity,
              fontSize: bulbSize,
              lineHeight: 1,
              filter: `drop-shadow(0 0 25px ${BRAND.yellow})`,
              flexShrink: 0,
            }}
          >
            💡
          </div>
          
          {/* ORTA: DID YOU KNOW */}
          <div
            style={{
              flex: 1,
              opacity: factTitleOpacity,
              transform: `translateY(${factTitleY}px)`,
              fontSize: didYouKnowFontSize,
              fontFamily: FONTS.display,
              fontWeight: 900,
              color: BRAND.yellow,
              textShadow: `
                -3px -3px 0 ${BRAND.black},
                3px -3px 0 ${BRAND.black},
                -3px 3px 0 ${BRAND.black},
                3px 3px 0 ${BRAND.black}
              `,
              letterSpacing: 2,
              textTransform: "uppercase",
              textAlign: "left",
            }}
          >
            DID YOU KNOW?
          </div>
          
          {/* SAĞ: Yeşil pill - cevap */}
          <div
            style={{
              transform: `translateX(${pillX}px)`,
              opacity: pillOpacity,
              backgroundColor: "#E8F5E8",
              padding: isVertical ? "14px 32px" : "18px 44px",
              borderRadius: 50,
              border: `5px solid ${BRAND.black}`,
              boxShadow: "0 6px 14px rgba(0,0,0,0.4)",
              maxWidth: "45%",
              flexShrink: 1,
            }}
          >
            <div
              style={{
                fontSize: pillFontSize,
                fontFamily: FONTS.display,
                fontWeight: 900,
                color: BRAND.correctGreen,
                letterSpacing: 1,
                textTransform: "uppercase",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                lineHeight: 1.1,
              }}
            >
              {(correctAnswerText || "").toUpperCase()}
            </div>
          </div>
        </div>
      </TopBar>
      </div>
    );
  }

  // ═══ NORMAL MOD: BurstBadge + soru cümlesi ═══
  const questionUpper = questionText.replace(/\*\*/g, "").toUpperCase();
  
  // DİNAMİK FONT: 3 satıra sığması için font küçültme
  // Tahmini: shorts'ta soru alanı genişliği ~ 1080 - 2*padding - badge - gap - badgePadRight ≈ 700px
  // Lilita One uppercase ortalama karakter genişliği = 0.55 * fontSize
  // 3 satır = 3 * fontSize * 1.1 (lineHeight)
  // Bar yüksekliği (padding hariç) = barHeight - ~40px padding
  
  // Mevcut font - shorts 78, long 90
  // Eğer metin uzunsa: küçült
  const innerBarHeight = barHeight - 40;
  const titleAreaWidth = isVertical ? 760 : 1100;
  const charWidthRatio = 0.55;
  const lineHeight = 1.1;
  
  // 3 satıra sığan en büyük font'u binary search ile bul
  const calcFitFont = (maxFont: number, minFont: number = 36): number => {
    const words = questionUpper.split(/\s+/).filter(Boolean);
    if (words.length === 0) return maxFont;
    
    const fits = (fs: number): boolean => {
      const maxCharsPerLine = Math.floor(titleAreaWidth / (fs * charWidthRatio));
      if (maxCharsPerLine < 3) return false;
      let lines = 1, lineLen = 0;
      for (const w of words) {
        if (w.length > maxCharsPerLine) return false;
        const need = lineLen === 0 ? w.length : lineLen + 1 + w.length;
        if (need <= maxCharsPerLine) lineLen = need;
        else { lines++; lineLen = w.length; }
      }
      // 3 satıra sığsın ve toplam yükseklik bar inner height'ı aşmasın
      if (lines > 3) return false;
      return lines * fs * lineHeight <= innerBarHeight;
    };
    
    let lo = minFont, hi = maxFont, best = minFont;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (fits(mid)) { best = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return best;
  };
  
  const dynFontSize = calcFitFont(fontSize);
  
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: barHeight, transform: `translateY(${idleBounce}px)` }}>
    <TopBar theme={theme} height={barHeight}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          width: "100%",
          paddingLeft: padding,
          paddingRight: padding,
          gap: 20,
        }}
      >
        <div
          style={{
            transform: `translateX(${badgeX}px)`,
            opacity: badgeOpacity,
            flexShrink: 0,
          }}
        >
          <BurstBadge number={questionNumber} size={badgeSize} theme={theme} />
        </div>
        
        <div
          style={{
            flex: 1,
            textAlign: "center",
            opacity: textOpacity,
            transform: `translateY(${textY}px)`,
            paddingRight: badgeSize + 8,
          }}
        >
          <div
            style={{
              fontSize: dynFontSize,
              fontFamily: FONTS.display,
              fontWeight: 900,
              textShadow: `
                -3px -3px 0 ${BRAND.black},
                3px -3px 0 ${BRAND.black},
                -3px 3px 0 ${BRAND.black},
                3px 3px 0 ${BRAND.black},
                0 6px 12px rgba(0,0,0,0.5)
              `,
              lineHeight: lineHeight,
              letterSpacing: 1,
              textTransform: "uppercase",
            }}
          >
            <HighlightedText text={questionText} baseColor={BRAND.white} />
          </div>
        </div>
      </div>
    </TopBar>
    </div>
  );
};

export { BurstBadge as StarBadge } from "./BurstBadge";

// ═══ LONG SORU EKRANI ════════════════════════════════════════════════════
// Yukaridaki QuizHeader shorts ve Would You Rather tarafindan kullaniliyor, degismedi.

const CHAR_W = 0.64; // Fredoka 700 buyuk harf yaklasik genislik orani

const strokeText = (stroke: number): React.CSSProperties => ({
  fontFamily: FONTS.soru,
  fontWeight: 700,
  textTransform: "uppercase",
  WebkitTextStroke: `${stroke}px ${SORU_EKRANI.lacivert}`,
  paintOrder: "stroke fill",
  filter: "drop-shadow(0 14px 0 rgba(27,17,71,.6))",
});

/** Sahne 1: soru metni. 3 satira sigmayan uzun sorularda font kuculur. */
export const QuestionTitle: React.FC<{ text: string; opacity: number; scale: number }> = ({ text, opacity, scale }) => {
  const boxWidth = 1140; // solda yildiz, sagda marka rozeti icin pay
  const words = text.replace(/\*\*/g, "").split(/\s+/).filter(Boolean);
  const lineCount = (fs: number) => {
    const max = boxWidth / (fs * CHAR_W);
    let lines = 1, len = 0;
    for (const w of words) {
      if (len > 0 && len + 1 + w.length > max) { lines++; len = w.length; }
      else len += (len > 0 ? 1 : 0) + w.length;
    }
    return lines;
  };
  let fontSize = 124;
  while (fontSize > 60 && lineCount(fontSize) > 3) fontSize -= 4;
  return (
    <div
      style={{
        position: "absolute", top: 44, left: "50%", width: boxWidth, zIndex: 20,
        transform: `translateX(-50%) scale(${scale})`, transformOrigin: "50% 30%", opacity,
        textAlign: "center", fontSize, lineHeight: 0.95,
        ...strokeText(Math.round((18 * fontSize) / 124)),
      }}
    >
      <HighlightedText text={text} baseColor="#FFFFFF" palette={SORU_EKRANI.vurgu} />
    </div>
  );
};

/** Sorunun anahtar kelimesi: once **isaretli** kelime, yoksa en uzun anlamli kelime. */
export function questionKeyword(text: string): string {
  const clean = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const pick = (s: string) => {
    const words = s.replace(/\*\*/g, "").split(/\s+/).map(clean).filter(Boolean);
    const [i] = selectColoredIndices(words, 1);
    return words[i ?? words.length - 1] ?? "";
  };
  const marked = text.match(/\*\*(.+?)\*\*/);
  return (marked && pick(marked[1])) || pick(text);
}

/** Ekrandaki anahtar kelime: 01'in urettigi `anahtar` alani; bossa sorudan turetilir. "?" KeywordTitle'da eklenir. */
export function keywordFor(anahtar: unknown, questionText: string): string {
  const text = String(anahtar ?? "").replace(/[*?!.]/g, "").replace(/\s+/g, " ").trim();
  return text || questionKeyword(questionText);
}

// Fredoka 700 buyuk harf genislikleri (em) - fontun kendisinden olculdu
const FREDOKA_W: Record<string, number> = {
  A: 0.71, B: 0.61, C: 0.63, D: 0.66, E: 0.6, F: 0.61, G: 0.72, H: 0.65, I: 0.24, J: 0.53, K: 0.6, L: 0.57, M: 0.81,
  N: 0.67, O: 0.72, P: 0.59, Q: 0.78, R: 0.6, S: 0.54, T: 0.64, U: 0.68, V: 0.73, W: 0.95, X: 0.69, Y: 0.64, Z: 0.6, "?": 0.48, " ": 0.25,
};
const KEYWORD_PEAK = 1.04; // giris animasyonunun en buyuk oldugu an
// Yazi ortali (960), marka rozeti ~1545'te basliyor: en buyuk anda bile 8px bosluk kalsin
const KEYWORD_SAFE = 2 * (1545 - 960 - 8);

/** Sahne 2-4a: "BABY DUCK?" - birinci kelime sari, ikinci kelime ve soru isareti mavi. */
export const KeywordTitle: React.FC<{ text: string; opacity: number; scale: number }> = ({ text, opacity, scale }) => {
  if (!text) return null;
  const [first, ...rest] = text.split(" ");
  const em = [...`${text}?`.toUpperCase()].reduce((s, c) => s + (FREDOKA_W[c] ?? 0.7), 0);
  // 22/188: kontur kalinliginin fonta orani
  const widthAt = (fs: number) => (em + 22 / 188) * fs * KEYWORD_PEAK;
  let fontSize = 188;
  while (fontSize > 48 && widthAt(fontSize) > KEYWORD_SAFE) fontSize -= 2;
  return (
    <div
      style={{
        position: "absolute", top: 36, left: 0, right: 0, margin: "0 auto", maxWidth: 1360, zIndex: 20, opacity,
        transform: `scale(${scale})`, textAlign: "center", fontSize, lineHeight: 1,
        color: SORU_EKRANI.mavi, whiteSpace: "nowrap",
        ...strokeText(Math.round((22 * fontSize) / 188)),
      }}
    >
      <span style={{ color: SORU_EKRANI.sari }}>{first}</span>
      {rest.length > 0 && ` ${rest.join(" ")}`}?
    </div>
  );
};

/** Sol ustte sari yildiz soru numarasi (her sahnede). */
export const NumberStar: React.FC<{ number: number; scale: number }> = ({ number, scale }) => {
  const frame = useCurrentFrame();
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = ((i * 36 - 90) * Math.PI) / 180;
    const r = i % 2 === 0 ? 45 : 29;
    return `${(50 + r * Math.cos(a)).toFixed(1)},${(52 + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
  return (
    <div
      style={{
        position: "absolute", top: 26, left: 36, width: 210, height: 210, zIndex: 20,
        transform: `scale(${scale}) rotate(${Math.sin(frame * 0.07) * 4}deg)`,
        filter: "drop-shadow(0 10px 0 rgba(27,17,71,.6))",
      }}
    >
      <svg width={210} height={210} viewBox="0 0 100 100" style={{ position: "absolute", inset: 0 }}>
        <polygon points={points} fill={SORU_EKRANI.sari} stroke={SORU_EKRANI.lacivert} strokeWidth={5} strokeLinejoin="round" />
      </svg>
      <div
        style={{
          position: "absolute", inset: 0, top: 6, display: "flex", alignItems: "center", justifyContent: "center",
          fontFamily: FONTS.soru, fontWeight: 700, fontSize: number > 9 ? 72 : 86, lineHeight: 1, color: SORU_EKRANI.lacivert,
        }}
      >
        {number}
      </div>
    </div>
  );
};

/** Sahne 3: yildizin etrafinda bosalan geri sayim halkasi. */
export const CountdownRing: React.FC<{ startFrame: number; durationFrames: number; opacity: number }> = ({
  startFrame, durationFrames, opacity,
}) => {
  const frame = useCurrentFrame();
  const left = Math.max(0, Math.min(1, 1 - (frame - startFrame) / durationFrames));
  // Yildiz merkezi (141, 135), kontur dahil dis yaricapi 100px; halka 12px disindan, 10px kalin
  const r = 100 + 12 + 5, size = 256, c = size / 2, circ = 2 * Math.PI * r;
  return (
    <svg
      width={size} height={size}
      style={{ position: "absolute", left: 141 - c, top: 135 - c, zIndex: 19, opacity, transform: "rotate(-90deg)" }}
    >
      {/* Acik renk fotografta sari halka secilsin diye ince lacivert zemin */}
      <circle cx={c} cy={c} r={r} fill="none" stroke={SORU_EKRANI.lacivert} strokeOpacity={0.75} strokeWidth={18} />
      <circle
        cx={c} cy={c} r={r} fill="none" stroke={SORU_EKRANI.sari} strokeWidth={10}
        strokeDasharray={circ} strokeDashoffset={circ * (1 - left)}
      />
    </svg>
  );
};
