// REV 004/26ARA26 - shorts sahne 4 sureleri (shortsReveal, shortsAnswerMin)
// REV 003/25DEC26 - sahne 1 perdesi acildi (fotograf gorunsun)
// REV 002/25DEC26 - dort sahneli soru ekrani: renkler, Fredoka 700, faz sureleri (4s dusunme blogu, 0.8s reveal)
// REV 001/19SEP26 - ses seviyeleri shared/ses-seviyeleri.js ten re-export
/**
 * GeniMini Tests - Theme System (Quiz Blitz tarzı)
 * 
 * Önemli değişiklikler:
 * - Her soruda farklı tema rengi (10 renk rotasyonu)
 * - Quiz Blitz tarzı vurgulu renkler
 * - Brand mor (#5B2C8C) header ve "GENIMINI TESTS" için sabit
 */

// REV 001/26MAY26 - highlightPalette eklendi (renkli kelime vurgusu)

// ─── SABITLER ─────────────────────────────────────────
export const FPS = 30;

export const highlightPalette = ["#FFE600", "#FF5BA7", "#5BE0FF", "#7FFF7F", "#FFB347"];

// Yumuşak music ducking için frame sayısı
export const MUSIC_DUCK_FRAMES = 15;

// ─── SES SEVİYELERİ ───────────────────────────────────────────────────────
// TEK KAYNAK: shared/ses-seviyeleri.js. Ayar için SADECE o dosyayı düzenle.
// Aynı dosyayı scripts/07-video-montaj.js de okuyor (loudnorm hedefleri).
// @ts-ignore - shared/ düz ESM JS; tsconfig include'u dışında ama bundler çözer.
export { SES } from "../../../shared/ses-seviyeleri.js";

// ─── FONT ─────────────────────────────────────────────
// Quiz Blitz'in font ailesi: kalın, yuvarlak, çocuksu, sans-serif
// Lilita One = ana display (kalın yuvarlak)
// Fredoka = body (okunabilir yuvarlak)
export const FONTS = {
  display: '"Lilita One", "Fredoka", "Luckiest Guy", Arial Black, sans-serif',
  body: '"Fredoka", "Nunito", Arial, sans-serif',
  // Long soru ekrani - her zaman fontWeight 700 ile (Fredoka'nin en kalini)
  soru: '"Fredoka", "Nunito", Arial, sans-serif',
};

// ─── LONG SORU EKRANI RENKLERİ ───────────────────────
export const SORU_EKRANI = {
  lacivert: "#1b1147",
  sari: "#FFD21E",
  mavi: "#5BE9FF",
  vurgu: ["#FFD21E", "#FF5CA8", "#5BE9FF"],
  harf: { A: "#FF4D6D", B: "#3D7BFF", C: "#28C76F" },
  dogruZemin: "#5CF08A",
  dogruKontur: "#10381f",
  dogruHarf: "#19A357",
  dogruMetin: "#0d3b22",
  perdeSoru: "linear-gradient(180deg, rgba(28,16,80,.62), rgba(28,16,80,.26) 40%, rgba(10,70,110,.34))",
};

// ─── BRAND ───────────────────────────────────────────
export const BRAND = {
  // Sabit marka rengi - header, "GENIMINI TESTS" dikey yazı, logo
  primary: "#5B2C8C",      // Brand mor
  primaryDark: "#3B1C5C",  // Daha koyu mor
  white: "#FFFFFF",
  black: "#0A0A0A",
  yellow: "#FFD700",       // Quiz Blitz şimşek sarısı
  yellowDark: "#FFA500",   // Şimşek gradient için
  
  // Doğru/yanlış cevap (sabit, her temada aynı)
  correctGreen: "#22C55E",
  correctGreenDark: "#16A34A",
  wrongRed: "#EF4444",
};

// ─── TEMA RENKLERİ (PER-QUESTION ROTATION) ───────────
// Quiz Blitz tarzı 10 farklı tema rengi
// Her soru bu paletten birini kullanır (index = questionIndex % 10)
export interface ThemeColor {
  name: string;
  bgPrimary: string;       // Ana background rengi
  bgSecondary: string;     // Gradient ikinci durak
  bgPattern: string;       // Pattern overlay rengi (rgba)
  accent: string;          // Vurgu rengi (bayrak/şık rozet için)
  textOnBg: string;        // Bg üzerinde okunabilir metin
}

export const THEME_COLORS: ThemeColor[] = [
  {
    name: "pink",
    bgPrimary: "#FF1493",
    bgSecondary: "#C71585",
    bgPattern: "rgba(255, 255, 255, 0.08)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
  {
    name: "purple",
    bgPrimary: "#7B2CBF",
    bgSecondary: "#5A189A",
    bgPattern: "rgba(255, 255, 255, 0.08)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
  {
    name: "teal",
    bgPrimary: "#06B6D4",
    bgSecondary: "#0891B2",
    bgPattern: "rgba(255, 255, 255, 0.10)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
  {
    name: "blue",
    bgPrimary: "#2563EB",
    bgSecondary: "#1E40AF",
    bgPattern: "rgba(255, 255, 255, 0.10)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
  {
    name: "green",
    bgPrimary: "#16A34A",
    bgSecondary: "#15803D",
    bgPattern: "rgba(255, 255, 255, 0.10)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
  {
    name: "orange",
    bgPrimary: "#EA580C",
    bgSecondary: "#C2410C",
    bgPattern: "rgba(255, 255, 255, 0.10)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
  {
    name: "red",
    bgPrimary: "#DC2626",
    bgSecondary: "#B91C1C",
    bgPattern: "rgba(255, 255, 255, 0.10)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
  {
    name: "yellow",
    bgPrimary: "#EAB308",
    bgSecondary: "#CA8A04",
    bgPattern: "rgba(255, 255, 255, 0.12)",
    accent: "#7B2CBF",
    textOnBg: "#FFFFFF",
  },
  {
    name: "indigo",
    bgPrimary: "#4F46E5",
    bgSecondary: "#3730A3",
    bgPattern: "rgba(255, 255, 255, 0.10)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
  {
    name: "rose",
    bgPrimary: "#E11D48",
    bgSecondary: "#BE123C",
    bgPattern: "rgba(255, 255, 255, 0.10)",
    accent: "#FFD700",
    textOnBg: "#FFFFFF",
  },
];

/**
 * Soru indeksinden tema rengini al (rotasyon)
 */
export function getThemeForQuestion(questionIndex: number): ThemeColor {
  return THEME_COLORS[questionIndex % THEME_COLORS.length];
}

// ─── ANSWER CARD (A/B/C şık rozetleri için renkler) ──
// Şıkların yuvarlak rozeti her zaman sabit renklerde - akıl hızlı bağlayabilsin
export const ANSWER_BADGE_COLORS = {
  A: "#EF4444",   // Kırmızı
  B: "#3B82F6",   // Mavi
  C: "#22C55E",   // Yeşil
} as const;

// ─── FAZ FRAME SÜRELERİ (sabit) ──────────────────────
// Quiz Blitz tempo - çocuklar için biraz daha yavaş
export const FIXED_FRAMES = {
  // Soru gösteriliyor - "Sol görsel + sağ şıklar" stagger ile beliriyor
  // question_audio_duration'a dinamik bağlı, en az bu kadar
  showMin: FPS * 1,        // 1s minimum show fazı
  
  // Soru sesi bitince: 1s şıklar girer (sahne 2) + düşünmenin ilk 2s'i (sahne 3)
  countdown: FPS * 3,
  // Sahne 2 uzunluğu (countdown'un içinde)
  optionsIn: FPS * 1,
  
  // Drum roll - düşünmenin son 1s'i (sahne 3 toplam 3s)
  drumRoll: FPS * 1,
  
  // Drum sonrası sessiz bekleme - 25DEC26'da kaldırıldı (düşünme tam 3s)
  silentPause: 0,
  
  // Sahne 4a: doğru cevap ortaya uçar
  revealCorrect: Math.round(FPS * 0.8),  // 0.8s
  
  // Fun fact ekranı
  funFact: FPS * 5,        // 5s (çocuk okuma hızı için)
  
  // SHORTS sahne 4: fun fact metni yok. Cevap ucar, 0.5s sonra fact gorseline gecilir, toplam en az 2s
  shortsReveal: Math.round(FPS * 0.5),
  shortsAnswerMin: FPS * 2,

  // Sonraki soruya geçiş - daha hissedilir flash + slide efekti (0.5s)
  transition: Math.floor(FPS * 0.5),     // 0.5s = 15 frame, beyaz flash + büyük scale + slide
};

// ─── ESKİ COLORS NESNESI (BACKWARD COMPAT) ───────────
// Mevcut kod bunu kullanıyorsa - tek tema fallback
export const COLORS = {
  primary: BRAND.primary,
  primaryDark: BRAND.primaryDark,
  secondary: "#FF1493",
  accent: BRAND.yellow,
  textWhite: BRAND.white,
  textBlack: BRAND.black,
  correctGreen: BRAND.correctGreen,
  wrongRed: BRAND.wrongRed,
  headerBg: BRAND.primary,
  timerFillStart: BRAND.correctGreen,
  timerFillDanger: BRAND.wrongRed,
  bgGradientStart: "#5A189A",
  bgGradientEnd: "#FF1493",
};
