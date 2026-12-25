// REV 036/25ARA26 - shorts: ilk soru giris gecisi yok (siyah kare), fun fact emojisi metnin altinda, beyaz kutu ekran icinde
// REV 035/25DEC26 - long: sahne 4'te Jess dogru sikkin bos yuvasina girer, Correct balonu kalkti; anahtar kelime question.anahtar'dan
// REV 034/25DEC26 - long: sahne 4'te Jess sagdan girer, fun fact seridi sola alindi; anahtar kelime buyume payi 1.04
// REV 033/25DEC26 - long: Jess sahne 1'de sol kenarda, okunan sik vurgulanir, soru numarasi hep ekranda
// REV 032/25DEC26 - long: siklar sahne 1'de okunmaya basladiklari anda girer, sahne 1 aydinlatildi
// REV 031/25DEC26 - long soru ekrani dort sahneli tam ekran duzene gecti (LongStage), shorts aynen
// REV 030/25EKI26 - fact videosu fact bolumu acilinca 0'dan baslar (ImageCard videoFrom); devam eden soru videosu sifirlanmaz
// REV 029/25EKI26 - fact bolumu: fact videosu > soru videosu (kaldigi yerden surer) > fact gorseli
// REV 028/19EKI26 - video sabit 5s yerine kendi suresi kadar oynar (Loop + video_durations)
// REV 026/19SEP26 - ses seviyeleri SES.* sabitlerinden
import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
  Audio,
  staticFile,
  Sequence,
  Img,
  OffthreadVideo,
  Loop,
  getInputProps,
} from "remotion";
import { BRAND, FONTS, FIXED_FRAMES, FPS, ThemeColor, highlightPalette, SES, SORU_EKRANI } from "../styles/theme";
import { Question, JessPoses } from "../types/schemas";
import { JessCharacter, JessStage, SpeechBubble } from "../components/JessCharacter";
import { QuizHeader, QuestionTitle, KeywordTitle, NumberStar, CountdownRing, keywordFor } from "../components/QuizHeader";
import { MediaLayer, QuestionScrim, EdgeScrim, BottomStripe } from "../components/BackgroundLayer";
import { AnswerCard, AnswerState, AnswerPill, CorrectCard, PILL_HEIGHT, PILL_LIFTS } from "../components/AnswerCard";
import { LiquidProgressBar } from "../components/LiquidProgressBar";
import { VerticalBrandTag, BrandPill } from "../components/VerticalBrandTag";
import { AnimatedBackground, getPatternForQuestion } from "../components/AnimatedBackground";
import { GlassesIcon } from "../components/BrandAssets";
import { HighlightedText } from "../components/HighlightedText";
import { TwemojiText } from "../components/TwemojiText";
import { computeQuestionPhases } from "../utils/timing";

interface QuestionSceneProps {
  question: Question;
  imageSrc: string;
  revealImageSrc?: string;
  funFactImageSrc?: string;
  videoSrc?: string;
  funFactVideoSrc?: string;
  questionNumber: number;
  totalQuestions: number;
  theme: ThemeColor;
  jessPoses: JessPoses;
  channelName: string;
  sfx_tick?: string;
  sfx_drum?: string;
  sfx_correct?: string;
  sfx_whoosh?: string;
  sfx_pop_single?: string;
  sfx_pop_double?: string;
  sfx_progress?: string;
}

export const QuestionScene: React.FC<QuestionSceneProps> = ({
  question,
  imageSrc,
  revealImageSrc,
  funFactImageSrc,
  videoSrc,
  funFactVideoSrc,
  questionNumber,
  totalQuestions,
  theme,
  jessPoses,
  channelName,
  sfx_tick,
  sfx_drum,
  sfx_correct,
  sfx_whoosh,
  sfx_pop_single,
  sfx_pop_double,
  sfx_progress,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  
  const phases = computeQuestionPhases(question);
  // Geri sayim sesleri: long'da siklar yerlestikten sonra (sahne 3) baslar
  const thinkFrom = phases.countdown + (isVertical ? 0 : FIXED_FRAMES.optionsIn);
  
  const inShow = frame < phases.countdown;
  const inCountdown = frame >= phases.countdown && frame < phases.drumRoll;
  const inDrumRoll = frame >= phases.drumRoll && frame < phases.silentPause;  // sadece drum çalıyor
  const inSilentPause = frame >= phases.silentPause && frame < phases.reveal; // sessiz gerilim
  const inRevealCorrect = frame >= phases.reveal && frame < phases.funFact;
  const inFunFact = frame >= phases.funFact && frame < phases.end;
  const inTransition = frame >= phases.transition && frame < phases.end;
  
  const isRevealed = frame >= phases.reveal;
  
  let currentJessPose: keyof JessPoses = "question";
  if (inCountdown || inDrumRoll || inSilentPause) currentJessPose = "thinking";
  else if (inRevealCorrect) currentJessPose = "correct";
  
  // GÜÇLENDİRİLMİŞ TRANSITION (0.5s = 15 frame)
  // - Frame 0-5: flash 0→0.95 (güçlü parlama)
  // - Frame 5-15: flash 0.95→0
  // - SAHNE SOLA KAYAR (slide-out): translateX 0 → -width
  // - Blur 0→8 (hareket bulanıklığı)
  // - Hafif scale küçülmesi (uzaklaşıyor hissi)
  // Yeni sahne otomatik sağdan slide-in eder (her sahnenin başında enter spring zaten var)
  const transitionLocalFrame = frame - phases.transition;
  const TR_LEN = FIXED_FRAMES.transition;
  
  const flashOpacity = inTransition
    ? interpolate(
        transitionLocalFrame,
        [0, 5, TR_LEN],
        [0, 0.95, 0],
        { extrapolateRight: "clamp", extrapolateLeft: "clamp" }
      )
    : 0;
  
  // SLIDE-OUT: sahne sola kayar (sağdan yeni sahne gelir)
  const slideOutX = inTransition
    ? interpolate(
        transitionLocalFrame,
        [0, TR_LEN],
        [0, -120],   // %120 sola (tamamen ekrandan çıkar)
        { extrapolateRight: "clamp", extrapolateLeft: "clamp" }
      )
    : 0;
  
  const sceneScale = inTransition
    ? interpolate(
        transitionLocalFrame,
        [0, TR_LEN],
        [1, 0.92],   // uzaklaşma hissi
        { extrapolateRight: "clamp", extrapolateLeft: "clamp" }
      )
    : 1;
  
  const sceneBlur = inTransition
    ? interpolate(
        transitionLocalFrame,
        [0, TR_LEN],
        [0, 10],
        { extrapolateRight: "clamp", extrapolateLeft: "clamp" }
      )
    : 0;
  
  const fadeOut = inTransition
    ? interpolate(
        frame - phases.transition,
        [0, TR_LEN * 0.5, TR_LEN],
        [1, 0.7, 0],
        { extrapolateRight: "clamp" }
      )
    : 1;
  
  // YENİ SAHNE ENTER (her soru sahnesinin başında sağdan gelir)
  // Sahne phase 0'da başlar, ilk 8 frame sağdan slide-in eder
  const ENTER_LEN = 8;
  // SHORTS: ilk soru giris gecisi olmadan acilir (video siyah kareyle baslamasin)
  const skipEnter = isVertical && questionNumber === 1;
  const isEntering = !skipEnter && frame < ENTER_LEN;
  const enterSlideX = isEntering
    ? interpolate(frame, [0, ENTER_LEN], [120, 0], {
        extrapolateRight: "clamp",
        extrapolateLeft: "clamp",
      })
    : 0;
  const enterOpacity = isEntering
    ? interpolate(frame, [0, ENTER_LEN], [0, 1], { extrapolateRight: "clamp" })
    : 1;
  
  const hasRevealImage = !!revealImageSrc && revealImageSrc !== imageSrc;
  const currentImageSrc = (isRevealed && !inFunFact && hasRevealImage)
    ? revealImageSrc
    : imageSrc;
  
  const revealImageTransition = isRevealed
    ? interpolate(frame - phases.reveal, [0, 8], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;
  
  const pattern = getPatternForQuestion(questionNumber - 1);
  const frameBorderColor = highlightPalette[(questionNumber - 1) % highlightPalette.length];

  const scene = (
    <AbsoluteFill style={{
      opacity: fadeOut * enterOpacity,
      transform: `translateX(${(slideOutX + enterSlideX)}%) scale(${sceneScale})`,
      filter: sceneBlur > 0 ? `blur(${sceneBlur}px)` : undefined,
    }}>
      <AnimatedBackground theme={theme} pattern={pattern} motionSpeed={1} />
      
      {/* AUDIO */}
      {question.question_audio_path && (
        <Sequence from={phases.show} durationInFrames={phases.countdown - phases.show}>
          <Audio src={staticFile(question.question_audio_path)} volume={SES.KONUSMA_SORU} />
        </Sequence>
      )}
      {question.answer_audio_path && (
        <Sequence from={phases.reveal} durationInFrames={phases.transition - phases.reveal}>
          <Audio src={staticFile(question.answer_audio_path)} volume={SES.KONUSMA_SORU} />
        </Sequence>
      )}
      
      {/* SFX */}
      {sfx_progress && (
        <Sequence from={thinkFrom} durationInFrames={phases.drumRoll - thinkFrom}>
          <Audio src={staticFile(sfx_progress)} volume={SES.SFX_PROGRESS} />
        </Sequence>
      )}
      {sfx_tick && (
        <Sequence from={thinkFrom} durationInFrames={phases.drumRoll - thinkFrom}>
          <Audio src={staticFile(sfx_tick)} volume={SES.SFX_TICK} loop />
        </Sequence>
      )}
      {/* DRUM - countdown bitince DRUMROLL fazında çalar (1s), sonra SESSIZ silentPause 1s */}
      {sfx_drum && (
        <Sequence from={phases.drumRoll} durationInFrames={FIXED_FRAMES.drumRoll}>
          <Audio src={staticFile(sfx_drum)} volume={SES.SFX_DRUM} />
        </Sequence>
      )}
      {/* CORRECT - reveal anında çalar (silentPause bittikten sonra) */}
      {sfx_correct && (
        <Sequence from={phases.reveal} durationInFrames={Math.floor(FPS * 1.5)}>
          <Audio src={staticFile(sfx_correct)} volume={SES.SFX_CORRECT} />
        </Sequence>
      )}
      {/* WHOOSH - 5 frame erken, +10 frame uzun, volume 1.0 */}
      {sfx_whoosh && (
        <Sequence
          from={Math.max(0, phases.transition - 5)}
          durationInFrames={FIXED_FRAMES.transition + 10}
        >
          <Audio src={staticFile(sfx_whoosh)} volume={SES.SFX_WHOOSH} />
        </Sequence>
      )}
      {/* POP - şıklar çıkarken: card[0]=show+8, card[1]=show+26, card[2]=show+44 (ENTRY_OFFSET=8, STAGGER=18) */}
      {/* LONG: siklar seste okunmaya basladiklari anda girer */}
      {[0, 1, 2].map((i) => {
        const src = i === 2 ? sfx_pop_double : sfx_pop_single;
        const from = isVertical ? phases.show + 8 + i * 18 : optionsReadFrame(question, phases.countdown) + OPTION_ENTER + i * OPTION_STAGGER;
        return src ? (
          <Sequence key={i} from={from} durationInFrames={30}>
            <Audio src={staticFile(src)} volume={SES.SFX_POP} />
          </Sequence>
        ) : null;
      })}
      {/* POP - fun fact ekranı açılınca */}
      {sfx_pop_single && (
        <Sequence from={phases.funFact} durationInFrames={30}>
          <Audio src={staticFile(sfx_pop_single)} volume={SES.SFX_POP} />
        </Sequence>
      )}
      
      {!isVertical && (
        <LongStage
          question={question}
          imageSrc={imageSrc}
          funFactImageSrc={funFactImageSrc}
          videoSrc={videoSrc}
          funFactVideoSrc={funFactVideoSrc}
          questionNumber={questionNumber}
          jessPoses={jessPoses}
          phases={phases}
        />
      )}
      
      {isVertical && (<>
      {/* HEADER - soru fazında BurstBadge, fact fazında DID YOU KNOW + yeşil pill */}
      <QuizHeader
        questionNumber={questionNumber}
        questionText={question.question_text}
        showFrame={skipEnter ? -60 : phases.show}
        isVertical={isVertical}
        theme={theme}
        isFactMode={inFunFact}
        correctAnswerText={question.options[question.correct_answer]}
        factShowFrame={phases.funFact}
      />
      
      {/* VERTICAL BRAND */}
      <VerticalBrandTag
        side="right"
        topOffset={isVertical ? 170 : 200}
        bottomOffset={isVertical ? 250 : 200}
        fontSize={isVertical ? 28 : 32}
      />
      
      {/* ANA İÇERİK */}
      {(
        <ShortsLayout
          question={question}
          imageSrc={currentImageSrc}
          funFactImageSrc={funFactImageSrc}
          videoSrc={videoSrc}
          funFactVideoSrc={funFactVideoSrc}
          theme={theme}
          phases={phases}
          inFunFact={inFunFact}
          isRevealed={isRevealed}
          revealImageTransition={revealImageTransition}
          width={width}
          height={height}
          inCountdown={inCountdown}
          inDrumRoll={inDrumRoll}
          inSilentPause={inSilentPause}
          localFrame={frame}
          borderColor={frameBorderColor}
        />
      )}
      
      {/* JESS - soru fazlarında, fun fact'te YOK */}
      {!inFunFact && (
        <JessCharacter
          pose={currentJessPose}
          poses={jessPoses}
          position="bottom-center"
          size={isVertical ? 230 : 280}
          animate
        />
      )}
      
      </>)}
      
      {/* TRANSITION FLASH - kısa beyaz parlama efekti, geçişler için */}
      {inTransition && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: BRAND.white,
            opacity: flashOpacity,
            zIndex: 99,
            pointerEvents: "none",
          }}
        />
      )}
    </AbsoluteFill>
  );

  if (isVertical) return scene;
  // Marka rozeti ve sari serit sahne kaymasinin disinda: sorular arasinda sabit kalir
  return (
    <AbsoluteFill>
      {scene}
      <BrandPill />
      <BottomStripe />
    </AbsoluteFill>
  );
};

interface LayoutProps {
  question: Question;
  imageSrc: string;
  funFactImageSrc?: string;
  videoSrc?: string;
  funFactVideoSrc?: string;
  theme: ThemeColor;
  phases: ReturnType<typeof computeQuestionPhases>;
  inFunFact: boolean;
  isRevealed: boolean;
  revealImageTransition: number;
  width: number;
  height: number;
  // Yeni: progress bar kontrolü için faz bilgileri
  inCountdown?: boolean;
  inDrumRoll?: boolean;
  inSilentPause?: boolean;
  /** Local frame (soru başlangıcından itibaren) - flu/fitil/burst hesabı için */
  localFrame: number;
  /** Çerçeve rengi (highlightPalette rotasyonu) */
  borderColor?: string;
}

// ═══ LONG SORU EKRANI — dort sahne ═══════════════════════════════════════
//   1) show        : Jess solda soruyu okur; siklar okunmaya baslayinca sagdan girer, okunan sik vurgulanir
//   2) countdown   : anahtar kelime gelir, Jess cikar (1s)
//   3) +1s         : dusunme + geri sayim (3s), Jess yok
//   4a) reveal     : dogru sik ortaya ucar (0.8s)
//   4b) funFact    : fun fact gorseline gecis, serit
const OPTION_ENTER = 2;
const OPTION_STAGGER = 5;
const ROW_BOTTOM = 62;
const ROW_GAP = 26;
const ROW_RIGHT = 58;

/**
 * Siklarin seste okunmaya basladigi kare: soru cumlesinin TTS metnindeki BITIS orani x ses uzunlugu.
 * TTS metni "Question 1. <soru> Is it A: ..." seklinde; bastaki "Question 1." da sure tuttugu icin
 * sorunun uzunlugu degil, bittigi konum kullanilir.
 */
function optionsReadFrame(question: Question, audioFrames: number): number {
  const clean = (s: unknown) => String(s || "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const full = clean((question as any).question_audio_text);
  const text = clean(question.question_text);
  const at = full.toLowerCase().indexOf(text.toLowerCase());
  // Soru metni seste birebir gecmiyorsa siklarin basladigi "A:" / "A)" aranir, o da yoksa sesin yarisi
  const marker = full.search(/\bA\s*[:)]/);
  const end = text && at >= 0 ? at + text.length : marker;
  const ratio = full && end > 0 && end < full.length ? end / full.length : 0.5;
  // Son sik da soru sesi bitmeden yerine otursun
  return Math.max(0, Math.min(Math.round(audioFrames * ratio), audioFrames - 24));
}

interface LongStageProps {
  question: Question;
  imageSrc: string;
  funFactImageSrc?: string;
  videoSrc?: string;
  funFactVideoSrc?: string;
  questionNumber: number;
  jessPoses: JessPoses;
  phases: ReturnType<typeof computeQuestionPhases>;
}

const LongStage: React.FC<LongStageProps> = ({
  question, imageSrc, funFactImageSrc, videoSrc, funFactVideoSrc, questionNumber, jessPoses, phases,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const readAt = optionsReadFrame(question, phases.countdown);
  const optionsAt = phases.countdown;
  const thinkAt = optionsAt + FIXED_FRAMES.optionsIn;
  const revealAt = phases.reveal;
  const factAt = phases.funFact;

  const ramp = (from: number, len: number, a = 0, b = 1) =>
    interpolate(frame, [from, from + len], [a, b], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pop = (from: number, damping = 13, stiffness = 130) =>
    spring({ frame: frame - from, fps, config: { damping, stiffness } });
  const smooth = (from: number, len: number) => {
    const t = ramp(from, len);
    return t * t * (3 - 2 * t);
  };

  // ─── Arka plan ───
  const clear = ramp(optionsAt, 12);     // sahne 1 → 2
  const vivid = ramp(thinkAt, 10);       // sahne 2 → 3
  const fact = smooth(factAt, 15);       // 4a → 4b (0.5s)
  // Cevabi ele veren gorseller (flu / surpriz) cevaba kadar gizli kalir
  const showMode: string = (question as any).image_show_mode || (question.show_image === false ? "flu" : "net");
  const hide = showMode === "net" ? 0 : 1 - ramp(revealAt, 8);
  const placeholder = showMode === "surpriz" ? hide : 0;
  const blur = Math.max(2 * (1 - clear), showMode === "flu" ? 18 * hide : 0);
  const look = {
    brightness: 0.96 - 0.02 * clear + 0.1 * vivid,
    saturate: 1 + 0.3 * vivid,
    contrast: 1 + 0.1 * vivid,
  };
  // SLOT BAZLI: fact videosu > soru videosu (kaldigi yerden surer) > fact gorseli > soru gorseli
  const hasFactLayer = !!funFactVideoSrc || (!videoSrc && !!funFactImageSrc);

  // ─── Siklar ───
  const rowExpand = smooth(thinkAt - 8, 12);
  const rowLeft = 318 + (58 - 318) * rowExpand;
  const slotAt = (left: number) => (width - left - ROW_RIGHT - 2 * ROW_GAP) / 3;
  const letters: Array<"A" | "B" | "C"> = ["A", "B", "C"];
  const correct = question.correct_answer;
  const flags = question.option_flags;
  const finalSlot = slotAt(58);
  const dim = ramp(revealAt, 8);
  // Okunan sik: siklarin girdigi kareden sahne 1'in sonuna kalan sure uce bolunur, sirayla A, B, C
  const readSlot = (optionsAt - readAt) / 3;
  const readFade = Math.min(fps * 0.25, readSlot / 2);
  const reading = (i: number) => {
    const from = readAt + i * readSlot;
    return Math.min(ramp(from, readFade), 1 - ramp(from + readSlot - readFade, readFade));
  };

  // ─── Jess ───
  // Sahne 1'de sol kenarda (left -40, bottom -20, 620px); siklar girerken yerinde kuculur, sahne 2'de cikar
  const toLeft = smooth(readAt, 9);
  const exit = smooth(thinkAt - 8, 9);
  const jessIn = pop(revealAt, 15, 120);
  // Sahne 4: Jess, dogru sikkin alt sirada bosalttigi yuvaya girer (A soldan, B alttan, C sagdan).
  // 4b'de fun fact seridinin altina sigacak kadar kuculur.
  const winHeight = 560 - 280 * fact;
  const winSlotX = 58 + finalSlot / 2 + correct * (finalSlot + ROW_GAP);
  const winX = winSlotX - 0.078 * winHeight + (correct - 1) * 700 * (1 - jessIn); // 0.078: poz PNG'de govde merkezin saginda
  const winBottom = -20 - (correct === 1 ? 640 * Math.max(0, 1 - jessIn) : 0);
  const jessHeight = 620 - 180 * toLeft;
  const jessX = 270 - 74 * toLeft; // poz kare: 620 / 2 - 40 = 270
  const jessBottom = -20 + 25 * toLeft;

  const keyword = keywordFor((question as any).anahtar, question.question_text);
  const swap = ramp(optionsAt, 6);

  // ─── Fun fact seridi ───
  const factText = (question.fun_fact || "").replace(/\*\*/g, "").trim();
  const stripInner = width - 2 * 188 - 12 - 80;
  const charsAt = (fs: number) => Math.floor(stripInner / (fs * 0.53));
  const factFont = factText.length <= charsAt(44)
    ? 44
    : Math.max(24, Math.min(38, Math.floor((stripInner * 2 * 0.94) / (factText.length * 0.53))));

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <MediaLayer src={imageSrc} videoSrc={videoSrc} blur={blur} {...look} />
      {placeholder > 0 && (
        <AbsoluteFill style={{ opacity: placeholder, background: "linear-gradient(135deg, #FFD700 0%, #FF6B9D 50%, #6B5B95 100%)" }} />
      )}
      {hasFactLayer && frame >= revealAt && (
        <MediaLayer
          src={funFactImageSrc}
          videoSrc={funFactVideoSrc || undefined}
          videoFrom={funFactVideoSrc ? factAt : undefined}
          opacity={fact}
          {...look}
        />
      )}
      <QuestionScrim opacity={1 - clear} />
      <EdgeScrim opacity={clear} topHeight={330 - 30 * fact} />

      {/* Emoji gorselleri CDN'den gelir; kartlar acilmadan once tarayici onbellegine alinir */}
      <div style={{ position: "absolute", left: -500, top: 0, fontSize: 40, opacity: 0 }}>
        <TwemojiText text={(flags || []).join("")} />
      </div>

      {/* Soru numarasi her sahnede sabit; geri sayim halkasi etrafina cizilir */}
      <NumberStar number={questionNumber} scale={pop(phases.show + 4, 10, 120)} />

      {/* SAHNE 1 */}
      {swap < 1 && (
        <QuestionTitle text={question.question_text} opacity={ramp(phases.show + 4, 6) * (1 - swap)} scale={0.85 + 0.15 * pop(phases.show + 4)} />
      )}
      {frame < optionsAt && (
        <JessStage
          src={jessPoses.question}
          height={jessHeight}
          centerX={jessX}
          bottom={jessBottom - 760 * (1 - pop(phases.show + 3, 14, 110))}
        />
      )}

      {/* SAHNE 2 */}
      {frame >= optionsAt && frame < thinkAt + 1 && (
        <>
          <JessStage
            src={jessPoses.thinking}
            height={jessHeight}
            centerX={jessX - 520 * exit}
            bottom={jessBottom}
          />
          <SpeechBubble text="Let me think!" left={40 - 520 * exit} bottom={465} scale={pop(optionsAt, 12, 200)} />
        </>
      )}

      {/* SAHNE 2-4a: anahtar kelime, SAHNE 3: geri sayim */}
      {frame >= optionsAt && fact < 1 && (
        <KeywordTitle text={keyword} opacity={ramp(optionsAt + 2, 5) * (1 - ramp(factAt, 6))} scale={0.6 + 0.4 * pop(optionsAt + 2, 15.4, 170)} />
      )}
      {frame >= thinkAt && frame < revealAt + 6 && (
        <CountdownRing startFrame={thinkAt} durationFrames={revealAt - thinkAt} opacity={ramp(thinkAt, 5) * (1 - ramp(revealAt, 6))} />
      )}

      {/* SIKLAR */}
      {frame >= readAt && (
        <div style={{ position: "absolute", left: rowLeft, right: ROW_RIGHT, bottom: ROW_BOTTOM, display: "flex", gap: ROW_GAP, zIndex: 5 }}>
          {question.options.map((text, i) => (
            <AnswerPill
              key={i}
              index={i}
              letter={letters[i]}
              text={text}
              flag={flags?.[i]}
              slotWidth={slotAt(rowLeft)}
              // tasma yok (ease-out): kart Jess'in veya yandaki sikkin ustune binmesin
              offsetX={Math.pow(1 - ramp(readAt + OPTION_ENTER + i * OPTION_STAGGER, 11), 3) * width}
              highlight={reading(i)}
              dim={i === correct ? 0 : dim}
              hidden={i === correct && frame >= revealAt}
            />
          ))}
        </div>
      )}

      {/* SAHNE 4 */}
      {frame >= revealAt && (
        <>
          <JessStage src={jessPoses.correct} height={winHeight} centerX={winX} bottom={winBottom} />
          <CorrectCard
            index={correct}
            letter={letters[correct]}
            text={question.options[correct]}
            flag={flags?.[correct]}
            slotWidth={finalSlot}
            startX={winSlotX}
            startY={height - ROW_BOTTOM - PILL_HEIGHT / 2 + PILL_LIFTS[correct]}
            fly={pop(revealAt, 14, 140)}
            dock={fact}
          />
        </>
      )}
      {frame >= factAt && factText && (
        <div
          style={{
            position: "absolute", left: 188, right: 188, bottom: 262, zIndex: 30,
            boxSizing: "border-box", padding: "11px 40px", borderRadius: 999,
            background: "rgba(27,17,71,.92)", border: `6px solid ${SORU_EKRANI.sari}`,
            fontFamily: FONTS.soru, fontWeight: 700, fontSize: factFont, lineHeight: 1.08,
            color: BRAND.white, textAlign: "center", textWrap: "balance",
            opacity: fact, transform: `translateY(${40 * (1 - fact)}px)`,
          } as React.CSSProperties}
        >
          <TwemojiText text={factText} />
        </div>
      )}
    </AbsoluteFill>
  );
};

const ShortsLayout: React.FC<LayoutProps> = ({
  question, imageSrc, funFactImageSrc, videoSrc, funFactVideoSrc, phases, inDrumRoll, inSilentPause, inCountdown,
  inFunFact, isRevealed, revealImageTransition, width, height, localFrame, borderColor = BRAND.white,
}) => {
  const bodyTop = 320;  // shorts header 267 + 53 padding (resim biraz daha aşağı)
  const padding = 40;
  const contentWidth = width - padding * 2;
  const imageHeight = Math.floor(height * 0.34);

  // Long layout ile aynı taşma düzeltmesi: reveal büyümesi (~1.185x) için yatay pay bırak
  const ANSWER_MAX_SCALE = 1.15 * 1.03;
  const answerPadX = Math.ceil((contentWidth * (ANSWER_MAX_SCALE - 1)) / (2 * ANSWER_MAX_SCALE));

  const bodyBottom = inFunFact ? 60 : 240;  // soru fazlarında: Jess için 240
  
  // Progress bar countdown veya drumRoll/silentPause sırasında görünür
  const showProgressBar = inCountdown || inDrumRoll || inSilentPause;
  
  // ─── Görsel mod ───
  // DEFAULT net: resim hep net (blur YOK). show_image=false → flu (reveal'a kadar bulanık). surpriz: "?" placeholder (sadece image_show_mode ile)
  const showMode: string = (question as any).image_show_mode
    || (question.show_image === false ? 'flu' : 'net');
  const showImageClear = showMode !== 'surpriz';
  const afterReveal = localFrame >= phases.reveal;
  const blurAmount = showMode === 'flu' && !afterReveal ? 18 : 0;

  // fuse: surpriz + flu her iki modda yanar
  const hasFuse = !showImageClear || showMode === 'flu';
  let fusePhase = 0;
  let burstActive = false;
  let burstLocalFrame = 0;
  if (hasFuse) {
    if (localFrame >= phases.countdown && localFrame < phases.silentPause) {
      const fuseDuration = phases.silentPause - phases.countdown;
      fusePhase = Math.min(1, (localFrame - phases.countdown) / fuseDuration);
    } else if (localFrame >= phases.silentPause) {
      fusePhase = 1;
    }
    burstActive = localFrame >= phases.reveal && localFrame < phases.reveal + 35;
    burstLocalFrame = burstActive ? localFrame - phases.reveal : 0;
  }

  return (
    <div
      style={{
        position: "absolute",
        top: bodyTop,
        left: padding,
        right: padding,
        bottom: bodyBottom,
        display: "flex",
        flexDirection: "column",
        // Eşit dağıtım: resim - şıklar - progress bar
        justifyContent: "space-between",
      }}
    >
      {!inFunFact ? (
        <>
          {/* RESİM */}
          <ImageCard
            src={imageSrc}
            videoSrc={videoSrc}
            width={contentWidth}
            height={imageHeight}
            isReveal={isRevealed}
            revealTransition={revealImageTransition}
            blurAmount={blurAmount}
            fusePhase={fusePhase}
            burstActive={burstActive}
            burstLocalFrame={burstLocalFrame}
            showAsPlaceholder={showMode === 'surpriz' && !isRevealed}
            borderColor={borderColor}
          />

          {/* ŞIKLAR - 3 tane, aralarında eşit boşluk */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 22,
              // reveal büyümesi ekran dışına taşmasın
              paddingLeft: answerPadX,
              paddingRight: answerPadX,
              boxSizing: "border-box",
            }}
          >
            <AnswerStack
              options={question.options}
              flags={question.option_flags}
              correctAnswer={question.correct_answer}
              isRevealed={isRevealed}
              phases={phases}
              large
              questionAudioDuration={question.question_audio_duration}
            />
          </div>
          
          {/* PROGRESS BAR - en altta, son şıkkın altında resim-A boşluğu kadar mesafe */}
          {showProgressBar ? (
            <LiquidProgressBar
              startFrame={phases.countdown}
              durationFrames={FIXED_FRAMES.countdown}
              height={50}
            />
          ) : (
            // Progress bar görünmediği zamanlarda da yerini koru (boş div)
            <div style={{ height: 50 }} />
          )}
        </>
      ) : (
        (() => {
          // FACT MODE: Resim üstte + fact kutusu altta (resim alanıyla AYNI boyutta)
          // Kullanıcı: "alan sabit kalsın resimin buyuklugu kadar olsun"
          // Fact bölümü 1/3 büyütüldü (0.30 → 0.40) - kullanıcı talebi
          const factBoxWidth = contentWidth;
          const factBoxHeight = Math.floor(height * 0.43);
          // Beyaz kutu resmin altinda KALAN alana sigar (ekrandan tasmaz)
          const factPanelHeight = height - bodyTop - bodyBottom - factBoxHeight;
          const factImageSrc = funFactImageSrc || imageSrc;
          // SLOT BAZLI: fact videosu > soru videosu (kaldigi yerden surer) > fact gorseli
          const factVideoSrc = funFactVideoSrc || videoSrc;
          
          return (
            <>
              {/* Resim üstte */}
              <ImageCard
                src={factImageSrc}
                videoSrc={factVideoSrc}
                // Fact videosu fact bolumu acilinca 0'dan baslar; devam eden soru videosu sifirlanmaz
                videoFrom={funFactVideoSrc ? phases.funFact : undefined}
                width={factBoxWidth}
                height={factBoxHeight}
                isReveal={false}
                revealTransition={1}
                showAsPlaceholder={question.show_image === false && !funFactImageSrc && !factVideoSrc}
                borderColor={borderColor}
              />
              
              {/* Fact paneli ortada (resim ile aynı alan) - gözlük altta */}
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 24,
                }}
              >
                <FunFactPanel
                  text={question.fun_fact}
                  showFrame={phases.funFact}
                  isVertical
                  boxWidth={factBoxWidth}
                  boxHeight={factPanelHeight}
                />
              </div>
            </>
          );
        })()
      )}
    </div>
  );
};

interface AnswerStackProps {
  options: string[];
  flags?: string[];
  correctAnswer: number;
  isRevealed: boolean;
  phases: ReturnType<typeof computeQuestionPhases>;
  large?: boolean;
  /** Sorunun ses süresi (saniye). Şıkların okunma penceresini hesaplamak için. */
  questionAudioDuration?: number;
}

const AnswerStack: React.FC<AnswerStackProps> = ({
  options, flags, correctAnswer, isRevealed, phases, large, questionAudioDuration,
}) => {
  const letters: Array<"A" | "B" | "C"> = ["A", "B", "C"];
  const numOptions = options.length;
  
  // Şıkların okunma penceresi (varsayım):
  // Question audio'nun son %50'sinde şıklar okunuyor.
  // Yani: ilk yarı "Question text", ikinci yarı "A, B, C" tek tek.
  // Eğer questionAudioDuration verilmediyse default 8s alalım.
  const totalAudioFrames = Math.ceil((questionAudioDuration ?? 8) * FPS);
  const readingZoneStart = phases.show + Math.floor(totalAudioFrames * 0.45); // %45'ten başla (biraz erken)
  const readingZoneLen = phases.countdown - readingZoneStart;
  const perOptionLen = Math.max(Math.floor(readingZoneLen / numOptions), 18); // her şık için
  
  // Şıklar tek tek stagger ile gelir - 18 frame aralıkla (~0.6s)
  const STAGGER = 18;
  const ENTRY_OFFSET = 8;
  
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {options.map((text, i) => {
        const letter = letters[i];
        const isCorrect = i === correctAnswer;
        
        let state: AnswerState = "idle";
        if (isRevealed) {
          state = isCorrect ? "revealedCorrect" : "revealedDim";
        }
        
        const readingStart = readingZoneStart + i * perOptionLen;
        const readingEnd = readingStart + perOptionLen;
        
        return (
          <AnswerCard
            key={i}
            letter={letter}
            text={text}
            flag={flags?.[i]}
            state={state}
            enterFrame={phases.show + ENTRY_OFFSET + i * STAGGER}
            revealFrame={phases.reveal}
            large={large}
            readingStartFrame={readingStart}
            readingEndFrame={readingEnd}
          />
        );
      })}
    </div>
  );
};

// Video KENDI suresi kadar oynar, sonra basa doner (eskiden sabit 5s'de kesilip basa donuyordu).
// Sure 07-video-montaj'in ffprobe ile olcup inputProps.video_durations[url] (saniye) olarak verdigi deger.
// Video sahneden uzunsa ilk tur sahne bitene kadar surer, basa donmez. Sure yoksa dongu yok, tek oynatma.
const LoopedVideo: React.FC<{ src: string; style: React.CSSProperties }> = ({ src, style }) => {
  const { fps } = useVideoConfig();
  const sure = Number((getInputProps() as any)?.video_durations?.[src]) || 0;
  if (!(sure > 0)) {
    return <OffthreadVideo src={src} muted style={style} />;
  }
  const loopFrames = Math.max(1, Math.floor(sure * fps));
  return (
    <Loop durationInFrames={loopFrames}>
      <OffthreadVideo src={src} muted style={style} />
    </Loop>
  );
};

interface ImageCardProps {
  src: string;
  videoSrc?: string;
  /** Verilirse video bu sahne karesinde 0'dan baslar (fact videosu). Yoksa sahne basina gore surer. */
  videoFrom?: number;
  width: number;
  height: number;
  isReveal?: boolean;
  revealTransition?: number;
  /** Soru flu modu (cevap gelince netleşir) */
  blurAmount?: number;     // 0 = net, 30 = çok flu
  /** Fitil yanma ilerlemesi (0..1) - countdown'da artar */
  fusePhase?: number;
  /** Patlama anı (true ise konfeti burst tetiklenir) */
  burstActive?: boolean;
  /** Patlama frame offset (animasyon için, framesSinceBurst) */
  burstLocalFrame?: number;
  /** show_image false ise resim yerine süslü "?" placeholder göster */
  showAsPlaceholder?: boolean;
  /** Çerçeve rengi (highlightPalette'den) */
  borderColor?: string;
}

const ImageCard: React.FC<ImageCardProps> = ({
  src, videoSrc, videoFrom, width, height, isReveal = false, revealTransition = 0,
  blurAmount = 0, fusePhase = 0, burstActive = false, burstLocalFrame = 0,
  showAsPlaceholder = false, borderColor = BRAND.white,
}) => {
  const scale = isReveal
    ? interpolate(revealTransition, [0, 1], [0.95, 1])
    : 1;
  const opacity = isReveal
    ? interpolate(revealTransition, [0, 0.5, 1], [0.5, 0.8, 1])
    : 1;
  
  if (!src && !videoSrc && !showAsPlaceholder) return null;
  
  // Fitil: 12px çerçeve border'ının ORTA hattını takip eder (merkezden kayma fix)
  // border merkez hattı content kenarından -6px dışarda, merkez radius = 28 dış - 6 = 22
  const fuseInset = 6;                     // border kalınlığının (12px) yarısı
  const fusePad = 8;                       // stroke taşması için SVG kenar payı
  const fuseW = width + 2 * fuseInset;     // border merkez dikdörtgen genişliği
  const fuseH = height + 2 * fuseInset;
  const fuseRx = 22;                       // border merkez radius
  // fusePhase 0..1 → strokeDashoffset ile ilerle
  const perim = 2 * (fuseW + fuseH);
  const fuseDashOffset = perim * (1 - fusePhase);
  
  // Konfeti burst - 24 parça farklı yönlere
  const confettiPieces = burstActive ? Array.from({ length: 24 }, (_, i) => {
    const angle = (i / 24) * Math.PI * 2;
    const dist = 60 + Math.min(burstLocalFrame * 8, 400);
    const fade = Math.max(0, 1 - burstLocalFrame / 35);
    const rot = burstLocalFrame * 12 + i * 30;
    return {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist - burstLocalFrame * 2, // hafif yukarı
      fade,
      rot,
      emoji: ["🎊", "⭐", "✨", "💫", "🎉"][i % 5],
      size: 40 + (i % 3) * 12,
    };
  }) : [];
  
  return (
    <div
      style={{
        width,
        height,
        position: "relative",
        borderRadius: 28,
        backgroundColor: borderColor,
        border: `12px solid ${borderColor}`,
        boxShadow: "0 14px 32px rgba(0,0,0,0.45), 0 0 0 5px rgba(0,0,0,0.2)",
        transform: `scale(${scale})`,
        opacity,
      }}
    >
      {/* RESİM - flu kalmasın diye iç container içinde overflow gizle */}
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: 22,
          overflow: "hidden",
          position: "relative",
        }}
      >
        {showAsPlaceholder ? (
          // SÜSLÜ "?" PLACEHOLDER (görsel olmayan sorular için)
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "linear-gradient(135deg, #FFD700 0%, #FF6B9D 50%, #6B5B95 100%)",
              position: "relative",
            }}
          >
            {/* Arka plan dekor */}
            <div style={{
              position: "absolute", inset: 0,
              backgroundImage: "radial-gradient(circle at 20% 30%, rgba(255,255,255,0.3) 8%, transparent 9%), radial-gradient(circle at 80% 70%, rgba(255,255,255,0.3) 6%, transparent 7%), radial-gradient(circle at 50% 50%, rgba(255,255,255,0.2) 4%, transparent 5%)",
              backgroundSize: "60px 60px, 80px 80px, 40px 40px",
            }} />
            
            <div style={{
              fontSize: Math.floor(Math.min(width, height) * 0.55),
              fontFamily: FONTS.display,
              fontWeight: 900,
              color: BRAND.white,
              textShadow: `
                -6px -6px 0 ${BRAND.black},
                6px -6px 0 ${BRAND.black},
                -6px 6px 0 ${BRAND.black},
                6px 6px 0 ${BRAND.black},
                10px 10px 0 rgba(0,0,0,0.4)
              `,
              lineHeight: 1,
              zIndex: 2,
            }}>?</div>
          </div>
        ) : videoSrc ? (
          videoFrom !== undefined ? (
            <Sequence from={videoFrom} layout="none">
              <LoopedVideo src={videoSrc} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </Sequence>
          ) : (
            <LoopedVideo src={videoSrc} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          )
        ) : src ? (
          <Img
            src={src}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: blurAmount > 0 ? `blur(${blurAmount}px)` : undefined,
              transform: blurAmount > 0 ? "scale(1.1)" : undefined, // blur kenarları kapat
              transition: "filter 0.3s ease-out",
            }}
          />
        ) : null}
      </div>
      
      {/* FİTİL — çerçevenin etrafında yanan kıvılcım (sadece countdown'da) */}
      {fusePhase > 0 && fusePhase < 1 && (
        <svg
          style={{
            position: "absolute",
            top: -(fuseInset + fusePad), left: -(fuseInset + fusePad),
            width: fuseW + 2 * fusePad, height: fuseH + 2 * fusePad,
            pointerEvents: "none",
            zIndex: 3,
          }}
          width={fuseW + 2 * fusePad}
          height={fuseH + 2 * fusePad}
        >
          {/* Karbonlaşmış iz (yanan kısım) */}
          <rect
            x={fusePad} y={fusePad}
            width={fuseW}
            height={fuseH}
            rx={fuseRx}
            fill="none"
            stroke="#1a0500"
            strokeWidth={6}
            strokeDasharray={perim}
            strokeDashoffset={fuseDashOffset}
            strokeLinecap="round"
          />
          {/* Kıvılcım (parlayan baş) */}
          <rect
            x={fusePad} y={fusePad}
            width={fuseW}
            height={fuseH}
            rx={fuseRx}
            fill="none"
            stroke="#FFD700"
            strokeWidth={8}
            strokeDasharray={`12 ${perim - 12}`}
            strokeDashoffset={fuseDashOffset}
            strokeLinecap="round"
            style={{ filter: "drop-shadow(0 0 8px #FF6B00) drop-shadow(0 0 16px #FFD700)" }}
          />
        </svg>
      )}
      
      {/* KONFETI BURST — patlama anı */}
      {burstActive && (
        <div
          style={{
            position: "absolute",
            top: "50%", left: "50%",
            width: 0, height: 0,
            pointerEvents: "none",
            zIndex: 4,
          }}
        >
          {confettiPieces.map((p, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: 0, top: 0,
                fontSize: p.size,
                lineHeight: 1,
                transform: `translate(${p.x - p.size/2}px, ${p.y - p.size/2}px) rotate(${p.rot}deg)`,
                opacity: p.fade,
                filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.4))",
              }}
            >
              {p.emoji}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════
// FUN FACT PANEL — sabit kutu, içerde GERÇEK dinamik fit-to-fill font
// (DID YOU KNOW + ampul + yeşil cevap pill ARTIK üst barda, TopBar component'inde)
// Kullanıcı talebi: "alan sabit kalsın resimin buyuklugu kadar olsun, sonra bilginin
// uzunluguna gore yazı forntunu alanı tam dolsuracak sekılde ayarlayıp ortalayıp yazdırmak"
// ═══════════════════════════════════════════════════
interface FunFactPanelProps {
  text: string;
  showFrame: number;
  isVertical?: boolean;
  // Kutunun fiziksel boyutu (resimle aynı boyutta tutulur)
  boxWidth: number;
  boxHeight: number;
  /** Gözlük emoji'si gizlensin mi? (Long fact'te yan yana layout'ta dışarıda göstermek için) */
  hideGlasses?: boolean;
}

/**
 * Verilen metin için, verilen kutuya tam sığacak font size'ı hesaplar.
 * Lilita One uppercase için karakter genişliği yaklaşık 0.55 × fontSize.
 * Satır yüksekliği yaklaşık 1.15 × fontSize (lineHeight 1.15).
 * 
 * Binary search ile en büyük sığan font'u bulur.
 */
function calculateFitFont(
  text: string,
  availableWidth: number,
  availableHeight: number,
  minFont: number = 24,
  maxFont: number = 120
): number {
  const upper = text.toUpperCase();
  const words = upper.split(/\s+/).filter(Boolean);
  if (words.length === 0) return minFont;
  
  const lineHeight = 1.15;
  const charWidthRatio = 0.55; // Lilita One uppercase
  
  // Verilen fontSize için kaç satır gerekli + sığar mı?
  const fits = (fontSize: number): boolean => {
    const maxCharsPerLine = Math.floor(availableWidth / (fontSize * charWidthRatio));
    if (maxCharsPerLine < 3) return false;
    
    // Greedy line break (kelime kelime)
    let lines = 1;
    let currentLineLen = 0;
    for (const word of words) {
      // Eğer kelime tek başına bile satıra sığmıyorsa fit edemez
      if (word.length > maxCharsPerLine) return false;
      
      const needed = currentLineLen === 0 ? word.length : currentLineLen + 1 + word.length;
      if (needed <= maxCharsPerLine) {
        currentLineLen = needed;
      } else {
        lines++;
        currentLineLen = word.length;
      }
    }
    
    const totalHeight = lines * fontSize * lineHeight;
    return totalHeight <= availableHeight;
  };
  
  // Binary search
  let lo = minFont;
  let hi = maxFont;
  let best = minFont;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid)) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

const FunFactPanel: React.FC<FunFactPanelProps> = ({
  text,
  showFrame,
  isVertical,
  boxWidth,
  boxHeight,
  hideGlasses,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Kart enter animasyonu
  const cardAnim = spring({
    frame: frame - showFrame,
    fps,
    config: { damping: 13, stiffness: 100 },
  });
  const cardOpacity = interpolate(cardAnim, [0, 0.5, 1], [0, 1, 1]);
  const cardY = interpolate(cardAnim, [0, 1], [60, 0]);
  const cardScale = interpolate(cardAnim, [0, 1], [0.85, 1]);
  
  // Gözlük geç gelir - DAHA BÜYÜK (kullanıcı talebi: "gozluk daha da buyuk olmalı")
  const glassesAnim = spring({
    frame: frame - showFrame - 20,
    fps,
    config: { damping: 10, stiffness: 130 },
  });
  const glassesScale = interpolate(glassesAnim, [0, 1], [0, 1]);
  const glassesOpacity = interpolate(glassesAnim, [0, 0.5], [0, 1]);
  const glassesRotate = interpolate(glassesAnim, [0, 0.7, 1], [-180, 10, 0]);
  const glassesIdleBounce = Math.sin((frame - showFrame - 20) * 0.1) * 6;
  
  const BOUNCE_PHASE = 20;
  const cardIdleBounce = Math.sin((frame + BOUNCE_PHASE) * 0.08) * 4;

  // KUTU BOYUTU: SABİT (resim ile aynı)
  // İçerideki paddingleri hesaba katıp inner alanı bul
  const paddingX = isVertical ? 36 : 50;
  const paddingY = isVertical ? 36 : 44;
  const innerWidth = boxWidth - paddingX * 2;
  const innerHeight = boxHeight - paddingY * 2 - 16; // 16: ust+alt sari cizgi

  // GERÇEK DİNAMİK FONT (binary search ile tam doldur - **marker'ları sayma)
  const textForFit = text.replace(/\*\*/g, "");
  const fitFor = (h: number) => calculateFitFont(
    textForFit,
    innerWidth,
    h,
    isVertical ? 28 : 32,   // min
    isVertical ? 96 : 110,  // max
  );
  
  // EMOJI metnin ALTINDA, kutunun icinde. YAZI ONCELIKLI: metin uzunsa emoji kuculur, yetmezse gizlenir.
  const EMOJI_GAP = 60;       // ziplama + yaylanma payi dahil, gorunen bosluk hep 40px ustunde
  const RAHAT_FONT = 72;      // emoji yuzunden yazi bunun altina inmez
  const emojiPx = hideGlasses
    ? 0
    : [170, 110].find((px) => fitFor(innerHeight - px - EMOJI_GAP) >= RAHAT_FONT) ?? 0;
  const fittedFont = fitFor(emojiPx ? innerHeight - emojiPx - EMOJI_GAP : innerHeight);
  
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: isVertical ? 28 : 36,
        width: boxWidth,
      }}
    >
      {/* Fact kutusu - SABİT boyut, içerde font dinamik */}
      <div
        style={{
          opacity: cardOpacity,
          transform: `translateY(${cardY + cardIdleBounce}px) scale(${cardScale})`,
          backgroundColor: BRAND.white,
          borderRadius: 24,
          padding: `${paddingY}px ${paddingX}px`,
          boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
          borderTop: `8px solid ${BRAND.yellow}`,
          borderBottom: `8px solid ${BRAND.yellow}`,
          width: boxWidth,
          height: boxHeight,
          display: "flex",
          flexDirection: "column",
          gap: EMOJI_GAP,
          alignItems: "center",
          justifyContent: "center",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            flexShrink: 0,
            fontSize: fittedFont,
            fontFamily: FONTS.display,
            fontWeight: 900,
            lineHeight: 1.15,
            textAlign: "center",
            textTransform: "uppercase",
            letterSpacing: 0.5,
            width: "100%",
          }}
        >
          <HighlightedText text={text} baseColor={BRAND.black} />
        </div>
        {/* Gözlüklü emoji - metnin altında */}
        {emojiPx > 0 && (
          <div style={{ flexShrink: 0, height: emojiPx, display: "flex", alignItems: "center", justifyContent: "center", opacity: glassesOpacity }}>
            <div style={{ transform: `scale(${glassesScale}) rotate(${glassesRotate}deg) translateY(${glassesIdleBounce}px)` }}>
              <AnimatedGlasses width={emojiPx * 1.4} height={emojiPx} frame={frame} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Animasyonlu Gözlük (saydam GIF) ────────────────────────────────────
// 5 saniyelik loop GIF. Remotion'da @remotion/gif ile render edilir.
// GlassesIcon BrandAssets'te tanımlı, doğrudan onu kullanıyoruz.
const AnimatedGlasses: React.FC<{ width: number; height: number; frame: number }> = ({
  width,
}) => {
  const aspectRatio = 458 / 223;
  const gifWidth = width;
  const gifHeight = gifWidth / aspectRatio;
  return (
    <div style={{
      position: "relative",
      width: gifWidth,
      height: gifHeight,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    }}>
      <GlassesIcon size={width / 1.4} />
    </div>
  );
};
