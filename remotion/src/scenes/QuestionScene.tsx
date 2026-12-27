// REV 042/28ARA26 - shorts: arka plan videosunda blur kaldirildi, parlaklik acildi, sahne 1 perdesi hafifletildi
// REV 041/26ARA26 - shorts: soru ve anahtar kelime top 150 (ilk satir yildizin yanindan gecer), "Let me think!" balonu kalkti
// REV 040/26ARA26 - shorts: balon Jess'in ustunde, sahne 4'te fun fact seridi yok (gorsel gecisi duruyor), sure kisaldi
// REV 039/26ARA26 - shorts: Jess sahne 1'de 1150px ve sese gore hareketli/agizli, sahne 3 boyunca ekranda, balon yaninda
// REV 038/26ARA26 - shorts: siklar okunurken girer, pop/tik sesleri goruntuyle ayni karede, sorular arasi dogrudan kesme, video slotunda zoom yok
// REV 037/26ARA26 - shorts: tam ekran dort sahneli dikey duzen (ShortsLayout yenilendi), long aynen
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
  interpolateColors,
  spring,
  Audio,
  staticFile,
  Sequence,
  Img,
  OffthreadVideo,
  Loop,
  getInputProps,
} from "remotion";
import { BRAND, FONTS, FIXED_FRAMES, FPS, ThemeColor, SES, SORU_EKRANI } from "../styles/theme";
import { Question, JessPoses } from "../types/schemas";
import { JessStage, SpeechBubble } from "../components/JessCharacter";
import { JessTalking } from "../components/JessTalking";
import { QuestionTitle, KeywordTitle, NumberStar, CountdownRing, keywordFor } from "../components/QuizHeader";
import { MediaLayer, QuestionScrim, EdgeScrim, BottomStripe } from "../components/BackgroundLayer";
import { AnswerPill, CorrectCard, PILL_HEIGHT, PILL_LIFTS } from "../components/AnswerCard";
import { BrandPill } from "../components/VerticalBrandTag";
import { AnimatedBackground, getPatternForQuestion } from "../components/AnimatedBackground";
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
  
  const phases = computeQuestionPhases(question, isVertical);
  // Geri sayim sesleri sahne 3'te, halka bosalmaya baslayinca baslar
  const thinkFrom = phases.countdown + FIXED_FRAMES.optionsIn;
  // SHORTS: tik dosyasinin basindaki sessizlik + kodlama gecikmesi 6 kare; ilk tik halkayla ayni karede duyulsun
  const tickFrom = thinkFrom - (isVertical ? 6 : 0);
  
  // SHORTS: sorular arasi dogrudan kesme (kayma/karartma/flash yok), son kare tam gorunur
  const inTransition = !isVertical && frame >= phases.transition && frame < phases.end;
  
  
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
  // SHORTS: fotograf ilk kareden tam ekran; ilk soruda yazi ve Jess de yerinde (kapak karesi)
  const skipEnter = isVertical && questionNumber === 1;
  const isEntering = !isVertical && frame < ENTER_LEN;
  const enterSlideX = isEntering
    ? interpolate(frame, [0, ENTER_LEN], [120, 0], {
        extrapolateRight: "clamp",
        extrapolateLeft: "clamp",
      })
    : 0;
  const enterOpacity = isEntering
    ? interpolate(frame, [0, ENTER_LEN], [0, 1], { extrapolateRight: "clamp" })
    : 1;
  
  const pattern = getPatternForQuestion(questionNumber - 1);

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
        <Sequence from={tickFrom} durationInFrames={phases.drumRoll - tickFrom}>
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
      {/* SHORTS: her pop kendi sikkinin oturdugu karede duyulur */}
      {/* LONG: siklar seste okunmaya basladiklari anda girer */}
      {[0, 1, 2].map((i) => {
        const src = i === 2 ? sfx_pop_double : sfx_pop_single;
        const from = isVertical ? shortsLandFrames(question, phases.countdown)[i] - S_POP_LEAD[i] : optionsReadFrame(question, phases.countdown) + OPTION_ENTER + i * OPTION_STAGGER;
        return src ? (
          <Sequence key={i} from={from} durationInFrames={30}>
            <Audio src={staticFile(src)} volume={SES.SFX_POP} />
          </Sequence>
        ) : null;
      })}
      {/* POP - fun fact ekranı açılınca (shorts'ta serit yok, pop da yok) */}
      {!isVertical && sfx_pop_single && (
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
      
      {isVertical && (
        <ShortsLayout
          question={question}
          imageSrc={imageSrc}
          funFactImageSrc={funFactImageSrc}
          videoSrc={videoSrc}
          funFactVideoSrc={funFactVideoSrc}
          questionNumber={questionNumber}
          jessPoses={jessPoses}
          phases={phases}
          skipEnter={skipEnter}
        />
      )}
      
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

  // Marka rozeti ve sari serit sahne kaymasinin disinda: sorular arasinda sabit kalir
  return (
    <AbsoluteFill>
      {scene}
      {isVertical ? <ShortsFrame /> : <><BrandPill /><BottomStripe /></>}
    </AbsoluteFill>
  );
};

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

// ═══ SHORTS SORU EKRANI — LongStage'in dikey karsiligi (1080x1920) ═══════
//   1) show       : flu fotograf, buyuk Jess sagda soruyu okur; her sik kendi harfi okunurken alttan girer, Jess kuculur
//   2) countdown  : fotograf netlesir, anahtar kelime gelir, Jess en ustteki sikkin ustune cikar (1s)
//   3) +1s        : dusunme, yildizin etrafinda geri sayim halkasi (3s); Jess kalir
//   4a) reveal    : dogru sik satirindan ust kisma ucar, Jess bosalan satira girer (0.8s)
//   4b) funFact   : fun fact gorseline gecis, serit
const S_ROW_HEIGHT = 158;
const S_ROW_GAP = 26;
const S_ROW_BOTTOM = 120;
const S_ROW_SIDE = 54;
const S_TILTS = [-1.1, 0.8, -0.7];
const S_ZOOM = 0.08; // her sahnede 1.00 -> 1.08
const S_STAR = { x: 120, y: 127 }; // yildizin (ve halkanin) merkezi

const S_TITLE_TOP = 150; // soru ve anahtar kelime ayni yukseklikte baslar
const S_STAR_BOTTOM = 216; // yildizin/halkanin alt siniri: buraya kadar olan satirlar iki yandan daralir
const S_QUESTION_GAP = 200; // sahne 1: yildiz (sag ucu ~195)
const S_KEYWORD_GAP = 230; // sahne 2-3: halka (sag ucu 209) + yazi konturu

const S_ENTER = 12; // sikkin giris suresi
const S_POP_LEAD = [5, 5, 4]; // pop dosyasinin basindaki sessizlik + ses kodlama gecikmesi (kare, render'dan olculdu)

/**
 * Her sikkin yerine OTURDUGU kare. A, long ile ayni hesapla (optionsReadFrame) girmeye baslar;
 * B ve C, ses metnindeki "B:" / "C:" konumunun sese oranlandigi karede oturur.
 */
function shortsLandFrames(question: Question, audioFrames: number): number[] {
  const full = String((question as any).question_audio_text || "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const readAt = optionsReadFrame(question, audioFrames);
  const after = Math.floor((readAt / audioFrames) * full.length);
  const last = audioFrames - 2; // C de sahne 1 bitmeden otursun
  const land = [Math.min(readAt + S_ENTER, last - 12)];
  ["B", "C"].forEach((letter, k) => {
    const at = full.slice(after).search(new RegExp(`\\b${letter}\\s*[:)]`));
    // Harf metinde yoksa kalan sure esit bolunur
    const est = at >= 0
      ? Math.round((audioFrames * (after + at)) / full.length)
      : Math.round(readAt + S_ENTER + ((k + 1) * (audioFrames - readAt - S_ENTER)) / 3);
    land.push(Math.min(Math.max(est, land[k] + 6), last - 6 * (1 - k)));
  });
  return land;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Fredoka 700 yaklasik karakter genisligiyle tek satira sigan font */
const fitLine = (text: string, avail: number, max: number, min: number) =>
  Math.max(min, Math.min(max, Math.floor(avail / (Math.max(1, text.length) * 0.58))));

const shortsStroke = (stroke: number): React.CSSProperties => ({
  fontFamily: FONTS.soru,
  fontWeight: 700,
  textTransform: "uppercase",
  textAlign: "center",
  WebkitTextStroke: `${stroke}px ${SORU_EKRANI.lacivert}`,
  paintOrder: "stroke fill",
  filter: "drop-shadow(0 12px 0 rgba(27,17,71,.6))",
});

/** Ilk satir yildiza degmesin diye iki yanda bos yer; simetrik, yazi ortada kalir. */
const ShortsStarGap: React.FC<{ width: number }> = ({ width }) => (
  <>
    {(["left", "right"] as const).map((side) => (
      <div key={side} style={{ float: side, width, height: S_STAR_BOTTOM - S_TITLE_TOP }} />
    ))}
  </>
);

/** Sahne 1 sorusu: 106px; 5 satira ya da en uzun kelime satira sigmazsa kuculur. */
function shortsQuestionFont(text: string, boxWidth: number): number {
  const words = text.replace(/\*\*/g, "").split(/\s+/).filter(Boolean);
  const fits = (fs: number) => {
    // Yildizin hizasindaki satirlar daha dar (ShortsStarGap)
    const max = (line: number) =>
      ((line - 1) * fs * 0.98 < S_STAR_BOTTOM - S_TITLE_TOP ? boxWidth - 2 * (S_QUESTION_GAP - 46) : boxWidth) / (fs * 0.64);
    let lines = 1, len = 0;
    for (const w of words) {
      if (len > 0 && len + 1 + w.length > max(lines)) { lines++; len = w.length; }
      else len += (len > 0 ? 1 : 0) + w.length;
      if (len > max(lines)) return false;
    }
    return lines <= 5;
  };
  let fs = 106;
  while (fs > 52 && !fits(fs)) fs -= 2;
  return fs;
}

/** Tam ekran gorsel/video: ikisi de cover, center 42%. Yavas zoom sadece fotografta (cagiran verir). */
const ShortsMedia: React.FC<{
  src?: string; videoSrc?: string; videoFrom?: number; zoom: number; filter: string; opacity?: number;
}> = ({ src, videoSrc, videoFrom, zoom, filter, opacity = 1 }) => {
  if (!src && !videoSrc) return null;
  const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 42%" };
  return (
    <AbsoluteFill style={{ opacity, filter, transform: `scale(${zoom})` }}>
      {videoSrc ? (
        videoFrom !== undefined
          ? <Sequence from={videoFrom} layout="none"><LoopedVideo src={videoSrc} style={style} /></Sequence>
          : <LoopedVideo src={videoSrc} style={style} />
      ) : (
        <Img src={src as string} style={style} />
      )}
    </AbsoluteFill>
  );
};

const ShortsLetter: React.FC<{ letter: string; size: number; border: number; color: string; borderColor: string }> = ({
  letter, size, border, color, borderColor,
}) => (
  <div
    style={{
      width: size, height: size, flexShrink: 0, boxSizing: "border-box", borderRadius: "50%",
      background: color, border: `${border}px solid ${borderColor}`, color: BRAND.white,
      display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.56, lineHeight: 1,
    }}
  >
    {letter}
  </div>
);

/** Sol ustte yildiz + soru numarasi; `left` verilirse etrafinda bosalan geri sayim halkasi. */
const ShortsStar: React.FC<{ number: number; scale: number; left: number; ringOpacity: number }> = ({
  number, scale, left, ringOpacity,
}) => {
  const frame = useCurrentFrame();
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = ((i * 36 - 90) * Math.PI) / 180;
    const r = i % 2 === 0 ? 42 : 27; // uclar halkanin (ic yaricap 75px) icinde kalir
    return `${(50 + r * Math.cos(a)).toFixed(1)},${(52 + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
  const c = 100, r = 80, circ = 2 * Math.PI * r;
  return (
    <>
      {ringOpacity > 0 && (
        <svg
          width={2 * c} height={2 * c}
          style={{ position: "absolute", left: S_STAR.x - c, top: S_STAR.y - c, zIndex: 19, opacity: ringOpacity, transform: "rotate(-90deg)" }}
        >
          <circle cx={c} cy={c} r={r} fill="none" stroke={SORU_EKRANI.lacivert} strokeWidth={18} />
          <circle
            cx={c} cy={c} r={r} fill="none" stroke={SORU_EKRANI.sari} strokeWidth={10}
            strokeDasharray={circ} strokeDashoffset={circ * (1 - left)}
          />
        </svg>
      )}
      <div
        style={{
          position: "absolute", left: 36, top: 40, width: 168, height: 168, zIndex: 20,
          transform: `scale(${scale}) rotate(${Math.sin(frame * 0.07) * 4}deg)`,
          filter: "drop-shadow(0 8px 0 rgba(27,17,71,.6))",
        }}
      >
        <svg width={168} height={168} viewBox="0 0 100 100" style={{ position: "absolute", inset: 0 }}>
          <polygon points={points} fill={SORU_EKRANI.sari} stroke={SORU_EKRANI.lacivert} strokeWidth={5} strokeLinejoin="round" />
        </svg>
        <div
          style={{
            position: "absolute", inset: 0, top: 6, display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: FONTS.soru, fontWeight: 700, fontSize: number > 9 ? 62 : 86, lineHeight: 1, color: SORU_EKRANI.lacivert,
          }}
        >
          {number}
        </div>
      </div>
    </>
  );
};

/** Marka rozeti ve alt serit: sahne gecisinin disinda, hep sabit. */
const ShortsFrame: React.FC = () => (
  <>
    <div
      style={{
        position: "absolute", top: 52, right: 30, zIndex: 60,
        display: "flex", alignItems: "center", gap: 12, padding: "10px 22px 10px 14px",
        background: "rgba(27,17,71,.86)", border: "4px solid #FFFFFF", borderRadius: 999,
        fontFamily: FONTS.soru, fontWeight: 700, fontSize: 26, lineHeight: 1, color: BRAND.white, whiteSpace: "nowrap",
      }}
    >
      <div style={{ width: 24, height: 24, borderRadius: "50%", background: SORU_EKRANI.sari }} />
      GENIMINI TESTS
    </div>
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 14, background: SORU_EKRANI.sari, zIndex: 60 }} />
  </>
);

interface ShortsLayoutProps extends LongStageProps {
  /** Ilk soru giris animasyonsuz acilir: 0. karede her sey yerinde */
  skipEnter: boolean;
}

const ShortsLayout: React.FC<ShortsLayoutProps> = ({
  question, imageSrc, funFactImageSrc, videoSrc, funFactVideoSrc, questionNumber, jessPoses, phases, skipEnter,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const optionsAt = phases.countdown;
  const thinkAt = optionsAt + FIXED_FRAMES.optionsIn;
  const revealAt = phases.reveal;
  const factAt = phases.funFact;
  const enterAt = skipEnter ? -60 : phases.show;

  const ramp = (from: number, len: number) =>
    interpolate(frame, [from, from + len], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pop = (from: number, damping = 13, stiffness = 130) =>
    spring({ frame: frame - from, fps, config: { damping, stiffness } });
  const smooth = (from: number, len: number) => {
    const t = ramp(from, len);
    return t * t * (3 - 2 * t);
  };

  // ─── Arka plan ───
  const clear = ramp(optionsAt, 12);   // sahne 1 → 2: blur kalkar
  const fact = smooth(factAt, 15);     // 4a → 4b (0.5s)
  // Cevabi ele veren gorseller (flu / surpriz) cevaba kadar gizli kalir
  const showMode: string = (question as any).image_show_mode || (question.show_image === false ? "flu" : "net");
  const hide = showMode === "net" ? 0 : 1 - ramp(revealAt, 8);
  const blur = showMode === "flu" ? 18 * hide : 0;
  const look = (t: number) => `saturate(${mix(1.25, 1.32, t)}) contrast(${mix(1.02, 1.08, t)}) brightness(${mix(1.08, 1.12, t)})`;
  // SLOT BAZLI: fact videosu > soru videosu (kaldigi yerden surer) > fact gorseli > soru gorseli
  const hasFactLayer = !!funFactVideoSrc || (!videoSrc && !!funFactImageSrc);

  // YAVAS ZOOM (sadece fotografta, video zaten hareketli): her sahnede 1.00 → 1.08. Ayni fotograf sahne degisince ziplamasin diye
  // onceki sahnenin buyumesi 12 karede geri birakilir.
  const cuts = [0, optionsAt, thinkAt, revealAt, phases.end];
  const scene = Math.max(0, cuts.slice(0, -1).filter((c) => frame >= c).length - 1);
  const zoom = 1
    + S_ZOOM * ramp(cuts[scene], cuts[scene + 1] - cuts[scene])
    + (scene > 0 ? S_ZOOM * (1 - smooth(cuts[scene], 12)) : 0);

  // ─── Siklar ───
  const landAt = shortsLandFrames(question, optionsAt);
  const letters: Array<"A" | "B" | "C"> = ["A", "B", "C"];
  const correct = question.correct_answer;
  const flags = question.option_flags;
  const hasFlag = (i: number) => !!flags?.[i]?.trim();
  const rowWidth = width - 2 * S_ROW_SIDE;
  const rowBottom = (i: number) => S_ROW_BOTTOM + (2 - i) * (S_ROW_HEIGHT + S_ROW_GAP);
  const rowFont = (i: number) => fitLine(question.options[i], rowWidth - 20 - 44 - 116 - 20 - (hasFlag(i) ? 82 : 0), 66, 30);
  const dim = ramp(revealAt, 8);

  // ─── Dogru sik ucusu ───
  const fly = pop(revealAt, 18, 130);
  const flyT = Math.min(1, Math.max(0, fly));
  const cardText = question.options[correct];
  const cardFont = fitLine(cardText, 960 - 26 - 72 - 120 - 66 - 48 - (hasFlag(correct) ? 96 : 0), 80, 30);

  // ─── Jess ───
  const exit = smooth(revealAt, 6);
  // Siklar girerken Jess kuculup A satirinin arkasina yukselir; hicbir sikki kapatmaz, kendisi de kaybolmaz
  const up = smooth(landAt[0] - S_ENTER, S_ENTER);
  // Sahne 2-3: en ustteki sikkin (ust kenari 646) ustunde: right 60, bottom 700, height 330
  const think = smooth(optionsAt, 10);
  const jessHeight = mix(mix(1150, 430, up), 330, think);
  const jessX = mix(mix(800, 850, up), 855, think);
  const jessBottom = mix(mix(-150, 500, up), 700, think); // sahne 1: ayaklar ekranin altinda kalir
  // Sahne 4: bosalan satirda (A icin bottom 470, height 330). B/C'de ustteki sikki kapatmasin diye kuculur.
  const winHeight = correct === 0 ? 330 : 208;
  const winX = width - 66 - winHeight / 2 + 460 * (1 - pop(revealAt + 2, 15, 120));

  const questionFont = shortsQuestionFont(question.question_text, width - 92);
  const swap = ramp(optionsAt, 6);
  const keyword = keywordFor((question as any).anahtar, question.question_text);
  const [keyFirst, ...keyRest] = keyword.split(" ");
  const keyLongest = Math.max(...`${keyword}?`.split(" ").map((w) => w.length));
  // Ilk kelime yildizin yanina da sigmali, yoksa asagi kayip soruyla ayni hizadan cikar
  const keyHead = keyFirst.length + (keyRest.length > 0 ? 0 : 1);
  const keyFont = Math.min(
    124,
    Math.floor((width - 80 - 18) / (keyLongest * 0.68)),
    Math.floor((width - 2 * S_KEYWORD_GAP) / (keyHead * 0.68)),
  );

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <ShortsMedia src={imageSrc} videoSrc={videoSrc} zoom={(videoSrc ? 1 : zoom) * (1 + blur * 0.004)} filter={`${blur > 0.05 ? `blur(${blur}px) ` : ""}${look(clear)}`} />
      {showMode === "surpriz" && hide > 0 && (
        <AbsoluteFill style={{ opacity: hide, background: "linear-gradient(135deg, #FFD700 0%, #FF6B9D 50%, #6B5B95 100%)" }} />
      )}
      {hasFactLayer && frame >= revealAt && (
        <ShortsMedia
          src={funFactImageSrc}
          videoSrc={funFactVideoSrc || undefined}
          videoFrom={funFactVideoSrc ? factAt : undefined}
          zoom={funFactVideoSrc ? 1 : 1 + S_ZOOM * ramp(factAt, phases.end - factAt)}
          filter={look(1)}
          opacity={fact}
        />
      )}

      {/* PERDELER */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 620, opacity: 1 - clear, background: "linear-gradient(180deg, rgba(14,8,46,.60), rgba(14,8,46,.16) 58%, transparent)" }} />
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 620, opacity: clear, background: "linear-gradient(180deg, rgba(14,8,46,.78), rgba(14,8,46,0))" }} />
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 900, opacity: clear, background: "linear-gradient(0deg, rgba(14,8,46,.88), rgba(14,8,46,0))" }} />

      {/* Emoji gorselleri CDN'den gelir; siklar acilmadan once tarayici onbellegine alinir */}
      <div style={{ position: "absolute", left: -500, top: 0, fontSize: 40, opacity: 0 }}>
        <TwemojiText text={(flags || []).join("")} />
      </div>

      <ShortsStar
        number={questionNumber}
        scale={pop(enterAt + 4, 10, 120)}
        left={1 - ramp(thinkAt, revealAt - thinkAt)}
        ringOpacity={ramp(thinkAt, 5) * (1 - ramp(revealAt, 6))}
      />

      {/* SAHNE 1 */}
      {swap < 1 && (
        <div
          style={{
            position: "absolute", left: 46, right: 46, top: S_TITLE_TOP, zIndex: 20,
            fontSize: questionFont, lineHeight: 0.98, opacity: ramp(enterAt + 4, 6) * (1 - swap),
            transform: `scale(${0.85 + 0.15 * pop(enterAt + 4)})`, transformOrigin: "50% 30%",
            ...shortsStroke(Math.round((16 * questionFont) / 106)),
          }}
        >
          <ShortsStarGap width={S_QUESTION_GAP - 46} />
          <HighlightedText text={question.question_text} baseColor={BRAND.white} palette={SORU_EKRANI.vurgu} />
        </div>
      )}
      {frame < optionsAt && (
        <JessTalking
          src={jessPoses.question} height={jessHeight} centerX={jessX} bottom={jessBottom - 1200 * (1 - pop(enterAt + 3, 14, 110))} zIndex={4}
          audioSrc={question.question_audio_path ? staticFile(question.question_audio_path) : undefined} audioFrom={phases.show} mouths
        />
      )}

      {/* SAHNE 2-3 */}
      {frame >= optionsAt && exit < 1 && (
        <JessStage src={jessPoses.thinking} height={jessHeight} centerX={jessX + 640 * exit} bottom={jessBottom} zIndex={4} />
      )}

      {/* SAHNE 2-3: anahtar kelime. 4a'da dogru sik ayni yere uctugu icin cekilir. */}
      {frame >= optionsAt && frame < revealAt + 5 && keyword && (
        <div
          style={{
            position: "absolute", left: 40, right: 40, top: S_TITLE_TOP, zIndex: 20,
            fontSize: keyFont, lineHeight: 1, color: SORU_EKRANI.mavi,
            opacity: ramp(optionsAt + 2, 5) * (1 - ramp(revealAt, 5)),
            transform: `scale(${0.6 + 0.4 * pop(optionsAt + 2, 15.4, 170)})`, transformOrigin: "50% 40%",
            ...shortsStroke(Math.round((18 * keyFont) / 124)),
          }}
        >
          <ShortsStarGap width={S_KEYWORD_GAP - 40} />
          <span style={{ color: SORU_EKRANI.sari }}>{keyFirst}</span>
          {keyRest.length > 0 && ` ${keyRest.join(" ")}`}?
        </div>
      )}

      {/* SIKLAR: alttan yukari, her biri kendi harfi okunurken */}
      {frame >= landAt[0] - S_ENTER && question.options.map((text, i) => (
        <div
          key={i}
          style={{
            position: "absolute", left: S_ROW_SIDE, right: S_ROW_SIDE, bottom: rowBottom(i), height: S_ROW_HEIGHT, zIndex: 5,
            boxSizing: "border-box", display: "flex", alignItems: "center", gap: 20, padding: "0 30px 0 14px",
            background: BRAND.white, border: `10px solid ${SORU_EKRANI.lacivert}`, borderRadius: 999,
            boxShadow: "0 15px 0 rgba(27,17,71,.6), 0 28px 44px rgba(0,0,0,.5)",
            transform: `translateY(${Math.pow(1 - ramp(landAt[i] - S_ENTER, S_ENTER), 3) * 900}px) rotate(${S_TILTS[i]}deg)`,
            opacity: i === correct ? 1 : mix(1, 0.38, dim),
            filter: i !== correct && dim > 0 ? `grayscale(${0.85 * dim})` : undefined,
            visibility: i === correct && frame >= revealAt ? "hidden" : "visible",
            fontFamily: FONTS.soru, fontWeight: 700, color: SORU_EKRANI.lacivert,
          }}
        >
          <ShortsLetter letter={letters[i]} size={116} border={8} color={SORU_EKRANI.harf[letters[i]]} borderColor={SORU_EKRANI.lacivert} />
          <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 20 }}>
            {hasFlag(i) && <TwemojiText text={flags![i]} style={{ fontSize: 62, lineHeight: 1, flexShrink: 0 }} />}
            <TwemojiText text={text} style={{ fontSize: rowFont(i), lineHeight: 1 }} />
          </div>
        </div>
      ))}

      {/* SAHNE 4 */}
      {frame >= revealAt && (
        <>
          <JessTalking
            src={jessPoses.correct} height={winHeight} centerX={winX} bottom={rowBottom(correct) - 18}
            audioSrc={question.answer_audio_path ? staticFile(question.answer_audio_path) : undefined} audioFrom={revealAt}
          />
          <div
            style={{
              position: "absolute", left: "50%", zIndex: 40,
              top: mix(height - rowBottom(correct) - S_ROW_HEIGHT, 300, fly),
              transform: `translateX(-50%) rotate(${mix(S_TILTS[correct], -1.3, fly)}deg)`,
              display: "flex", alignItems: "center", justifyContent: "center", gap: mix(20, 24, flyT),
              boxSizing: "border-box", minWidth: mix(rowWidth, 780, flyT), minHeight: mix(S_ROW_HEIGHT, 194, fly),
              padding: `0 ${mix(30, 44, flyT)}px 0 ${mix(14, 28, flyT)}px`,
              background: interpolateColors(flyT, [0, 1], [BRAND.white, SORU_EKRANI.dogruZemin]),
              border: `${mix(10, 13, flyT)}px solid ${interpolateColors(flyT, [0, 1], [SORU_EKRANI.lacivert, SORU_EKRANI.dogruKontur])}`,
              borderRadius: 999, boxShadow: "0 18px 0 rgba(10,56,28,.7), 0 34px 54px rgba(0,0,0,.55)",
              fontFamily: FONTS.soru, fontWeight: 700, whiteSpace: "nowrap", lineHeight: 1,
              color: interpolateColors(flyT, [0, 1], [SORU_EKRANI.lacivert, SORU_EKRANI.dogruMetin]),
            }}
          >
            <ShortsLetter
              letter={letters[correct]}
              size={mix(116, 120, flyT)}
              border={mix(8, 9, flyT)}
              color={interpolateColors(flyT, [0, 1], [SORU_EKRANI.harf[letters[correct]], SORU_EKRANI.dogruHarf])}
              borderColor={interpolateColors(flyT, [0, 1], [SORU_EKRANI.lacivert, SORU_EKRANI.dogruKontur])}
            />
            {hasFlag(correct) && <TwemojiText text={flags![correct]} style={{ fontSize: mix(62, 72, flyT) }} />}
            <TwemojiText text={cardText} style={{ fontSize: mix(rowFont(correct), cardFont, flyT) }} />
            <svg width={66 * flyT} height={66 * flyT} viewBox="0 0 72 72" style={{ flexShrink: 0 }}>
              <circle cx={36} cy={36} r={36} fill={SORU_EKRANI.dogruKontur} />
              <path d="M20 37.5 L31.5 49 L53 25.5" fill="none" stroke="#FFFFFF" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};
