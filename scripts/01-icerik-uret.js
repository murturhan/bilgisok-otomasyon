// REV 040/26ARA26 - Shorts: yeni alan cevap_kisa (en fazla 4 kelime), cevap sesi fun fact yerine bunu okur; long aynen
// REV 039/25ARA26 - Shorts engeli kaldirildi
// REV 038/25DEC26 - yeni alan: anahtar (ekrandaki en fazla iki kelimelik soru ozeti, ? isaretini Remotion ekler)
// REV 037/25DEC26 - fun_fact cevabi tekrar etmez; yarim cumle kesmesi kalkti (sigan tam cumle yoksa UZUN BIRAKILDI); Venus ornegi duzeltildi
// REV 036/25DEC26 - fun_fact siniri 95 -> 60 (tek satir 44px); ornekler konu disi 3 cumle, kopyalama yasak
// REV 035/25DEC26 - fun_fact tek cumle max 95 karakter (asarsa 1 kez kisalttirilir, sonra kesilir); fun fact gorseli ayni konu + genis plan
// REV 034/27EKI26 - icerik dogrulama gecisi (lib/icerik-dogrula.js): questions[].dogrulama + Telegram ozet satiri. Duzeltme YOK
// REV 033/19SEP26 - ekran_basligi/intro_title/konu_duyuru_audio_text/outro_audio_text questions.json a YAZILIYOR (uretiliyordu ama dusuruluyordu)
/**
 * 01 - İçerik Üretimi v14 (GeniMini Tests Kids Quiz)
 * v13'ten farkı:
 * - Her soru için AYRI question_audio_text ve answer_audio_text üretir
 * - questions.json'da bu yapı: { questions: [{..., question_audio_text, answer_audio_text}] }
 *   (intro/outro greeting metinleri kaldırıldı - Jess video kendi sesini taşıyor)
 * - Bu sayede 03-seslendirme her parçayı ayrı MP3 yapacak
 * - Video tam ses süresine göre senkron olacak
 */

import fs from "fs";
import path from "path";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { kisaCevap } from "./lib/kisa-cevap.js";
import {
  konuHavuzundanAl,
  jobOlustur,
  driveKlasorAc,
  driveDosyaYukle,
} from "./lib/google.js";
import { telegram } from "./lib/telegram.js";
import { GORSEL_STILLERI, DEFAULT_STIL } from "./lib/gorsel-stilleri.js";
import { BAYRAKLAR } from "./lib/bayraklar.js";
import { icerikDogrula, dogrulamaUygula, dogrulamaOzetSatiri } from "./lib/icerik-dogrula.js";

const {
  GEMINI_API_KEY,
  GEMINI_API_KEY_2,
  TARIH,
  INDEX,
  CHAT_ID,
  JOB_ID,
  VIDEO_FORMAT,
} = process.env;

const FORMAT = VIDEO_FORMAT || "long";
const IS_TEST_MODE = process.env.TEST_MODE === "true" || process.env.TEST_MODE === "1";
const QUESTION_COUNT = IS_TEST_MODE ? 1 : (FORMAT === "shorts" ? 5 : 25);
const QUESTION_TYPE = process.env.QUESTION_TYPE || "multiple_choice";
const IS_WYR = QUESTION_TYPE === "would_you_rather";

// /uret form override parametreleri
const KONU_OVERRIDE = process.env.KONU_OVERRIDE || null;
const N_SORU_OVERRIDE = process.env.N_SORU ? parseInt(process.env.N_SORU) : null;
const DIL = process.env.DIL || "English";
const SORU_TIPI_JSON_STR = process.env.SORU_TIPI_JSON || null;
const INCLUDE_INTRO = process.env.INCLUDE_INTRO !== "false";
const INCLUDE_OUTRO = process.env.INCLUDE_OUTRO !== "false";
const GORSEL_STILI_ENV = process.env.GORSEL_STILI || DEFAULT_STIL;

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function cleanPrompt(p) {
  if (!p) return "";
  // Remove Jess/fox character references first (before style cleanup)
  p = p.replace(/jess\s*(the\s*)?fox|jess\s*karakteri?|fox\s*character|fox\s*mascot|the\s*fox\s*mascot|cartoon\s+fox|a\s+fox\s+wearing|a\s+fox\s+holding|a\s+fox\s+presenting|fox\s+holding|fox\s+presenting/gi, "");
  // Remove empty parentheses left after character removal
  p = p.replace(/\(\s*\)/g, "");
  // Remove style keywords — style is appended separately via gorsel-stilleri.js
  p = p.replace(/watercolor\s+painting(?:\s+style)?|pencil\s+sketch(?:\s+style)?|(?:pixar|cartoon|anime|watercolor|pencil\s*sketch|realistic)[\s-]*(?:3d\s+)?(?:animation\s+)?style|pixar\s*3d|photorealistic|3d\s+animation|stylized|\bcartoon\b|\bfriendly\b|\bcute\b|\badorable\b|\billustration\b|\brendered\b|\billustrated\b|\banimated\b|\bwhimsical\b|\bcharming\b|\bdelightful\b/gi, "");
  return p.replace(/,\s*,+/g, ",").replace(/^\s*,\s*/, "").replace(/\s*,\s*$/, "").replace(/\s{2,}/g, " ").trim();
}

function wyrGeminiPrompt(konu, QUESTION_COUNT, FORMAT) {
  return `You are creating "Would You Rather?" questions for a kids YouTube quiz channel (ages 4-12).
Host: Jess the Fox (cute friendly fox)

TASK: Generate ${QUESTION_COUNT} "Would You Rather?" questions.

Each question: one option is VISIBLE (kids know what they're picking), one is a SURPRISE BOX (contents revealed after timer).

Mix surprise_is_good: roughly half good, half bad. Keep it funny and kid-appropriate.

VISIBLE options examples: "100,000 TL", "A Puppy", "Infinite Pizza", "A Unicorn", "A Week Vacation"
GOOD surprise outcomes: "A Million TL!", "A Real Dragon!", "Magic Powers!", "Your Own Island!"
BAD surprise outcomes: "Empty Box 😅", "Homework for a Month!", "No Internet for a Week!", "A Spider Collection"

OUTPUT (valid JSON, no markdown):
{
  "konu": "${konu}",
  "format": "${FORMAT}",
  "intro_title": "**Would** You Rather?",
  "ekran_basligi": "Would You Rather",
  "konu_duyuru_audio_text": "Today we are playing Would You Rather! I will show you two choices, and you pick the one you like more. There are no wrong answers, so have fun!",
  "outro_audio_text": "That was so much fun! Subscribe and hit the bell so you never miss a quiz. See you next time, friends!",
  "topic_emojis": ["🤔","🎁","✨","🎯","🎉"],
  "baslik": "Would You Rather? Kids Edition with Jess the Fox! 🤔",
  "thumbnail_title": "Would You Rather?",
  "thumbnail_question": "Would you rather choose this OR the mystery box?",
  "thumbnail_optionlar": ["Gift Box", "Mystery Box"],
  "thumbnail_options_visual": [
    {"label": "Gift Box", "type": "flux", "prompt": "colorful gift box with ribbons and bow, isolated on plain white background"},
    {"label": "Mystery Box", "type": "flux", "prompt": "closed mystery box with question mark symbol, isolated on plain white background"}
  ],
  "thumbnail_prompt": "Colorful abstract background with question marks and ribbons, vibrant colors, no characters",
  "background_prompt": "Colorful background with floating question marks and ribbons, soft blur, center empty, vibrant colors",
  "aciklama": "Play Would You Rather with Jess the Fox! ${QUESTION_COUNT} fun questions for kids. #WouldYouRather #KidsQuiz #JessTheFox #GeniMiniTests",
  "questions": [
    {
      "question_type": "would_you_rather",
      "question_text": "Pick One!",
      "visible_option": {
        "label": "Short label (1-5 words)",
        "image_prompt": "Image showing the visible option item clearly (describe subject/scene, NO style words)"
      },
      "surprise_option": {
        "label": "Sürpriz Kutu",
        "surprise_outcome": "Short reveal label (1-6 words)",
        "surprise_image_prompt": "Image showing the surprise outcome (describe what is revealed, NO style words)",
        "surprise_is_good": true
      },
      "jess_reaction": "What Jess says when revealing (excited for good, funny for bad)",
      "question_audio_text": "Question 1. Would you rather have [visible option], or open this mystery surprise box? You have 10 seconds to decide!",
      "reveal_audio_text": "What Jess says when opening the box (= jess_reaction, natural speech)"
    }
  ]
}

CRITICAL:
- EXACTLY ${QUESTION_COUNT} questions
- question_type MUST be "would_you_rather" for all
- Mix surprise_is_good: roughly half true, half false
- All content kid-safe (ages 4-12)
- question_text MUST be exactly "Pick One!" — do not change it
- reveal_audio_text = jess_reaction as natural speech
- image_prompt and surprise_image_prompt MUST describe ONLY the option/outcome subject. CRITICAL: NEVER use style keywords. Forbidden words: cartoon, Pixar, 3D, animation, anime, watercolor, sketch, photorealistic, realistic, stylized. Style is applied at render time. NO character/fox/Jess references.
- IMPORTANT: Image prompts should describe ONLY the scene content (subjects, objects, action, environment, colors). DO NOT include any style keywords like "Pixar 3D", "cartoon style", "photorealistic", "anime style", "watercolor", "pencil sketch". Style will be applied separately at render time.
- IMPORTANT — Image prompt rules: DO NOT include any characters, mascots, foxes, or animals UNLESS the question is specifically about that animal. DO NOT mention "Jess", "Jess the Fox", "fox character", "mascot", "cartoon character", or any character presenting/holding/showing things. Image should be the subject alone. BAD: "a fox presenting a gift box". GOOD: "a colorful gift box with ribbons, sparkles around it". The mascot will be added separately during rendering.
- IMPORTANT: For the country formerly known as "Turkey", always use "Turkiye" (the official international name as of 2022, without umlaut). Never use "Turkey" in English question text, options, or any output.
`;
}

// ─── FUN FACT UZUNLUĞU ───────────────────────────────────────────────────
// Cevap ekranında tek satır şerit: en fazla 60 karakter (** işaretleri sayılmaz, ekranda görünmez).
const FUN_FACT_MAX = 60;
const funFactUzunluk = (t) => String(t || "").replace(/\*\*/g, "").trim().length;

// Şeride sığmayan ünlem/emoji temizliği
function funFactTemizle(t) {
  return String(t || "")
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\u200d\ufe0f]/gu, "")
    .replace(/!+/g, ".")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,?])/g, "$1")
    .trim();
}

// Metindeki sınıra sığan TAM cümleyi döner, yoksa "". ASLA cümle ortasından kesmez (Jess bu metni okuyor).
function funFactSiganCumle(t) {
  const x = String(t || "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const KISALTMA = /(?:^|\s)(?:St|Mt|Dr|Mr|Mrs|Ms|Jr|Sr|vs|etc|approx|No|[A-Za-z]|(?:[A-Za-z]\.)+[A-Za-z])\.$/i; // "Mt. Everest", "U.S. zoos"
  const cumleler = [];
  let tampon = "";
  for (const parca of x.split(/(?<=[.?])\s+/)) {
    tampon = tampon ? `${tampon} ${parca}` : parca;
    if (KISALTMA.test(tampon)) continue;
    cumleler.push(tampon);
    tampon = "";
  }
  return cumleler.find((c, i) =>
    /[.?]$/.test(c) && c.length >= 20 && c.length <= FUN_FACT_MAX &&
    // Sonraki cümle zamirle başlıyorsa tek başına anlamsız kalır
    (i === 0 || !/^(they|it|its|their|this|that|these|those|he|she|his|her|but|and|so|then)\b/i.test(c))
  ) || "";
}

// Sınırı aşan fun fact'leri TEK Gemini çağrısıyla kısalttırır. Hâlâ uzunsa sığan tam cümleyi
// alır, o da yoksa metni UZUN BIRAKIR (şerit iki satıra geçer).
// answer_audio_text fun_fact'ten kurulduğu için ondan ÖNCE çağrılmalı. Çağrı patlarsa üretim durmaz.
async function funFactleriKisalt(questions, model) {
  for (const q of questions) if (q.fun_fact) q.fun_fact = funFactTemizle(q.fun_fact);
  const uzunlar = questions
    .map((q, index) => ({ index, fun_fact: q.fun_fact }))
    .filter(x => funFactUzunluk(x.fun_fact) > FUN_FACT_MAX);
  if (!uzunlar.length) return;

  console.log(`✂ ${uzunlar.length} fun fact ${FUN_FACT_MAX} karakteri aşıyor, Gemini'ye kısalttırılıyor...`);
  try {
    const result = await model.generateContent(
`Shorten each fun_fact for a kids quiz (ages 4-12).
Rules:
- EXACTLY ONE sentence, MAX ${FUN_FACT_MAX} characters including spaces. Aim for 35-55.
- Keep the single most interesting TRUE fact and drop the rest. Do NOT add new information.
- Do NOT reduce it to just a name ('A baby X is called Y' is forbidden).
- Same language as the input. No exclamation marks, no emoji, end with a period.
- You may keep **bold** markers on 1-2 key words.
Return JSON only: {"results":[{"index":0,"fun_fact":"..."}]}

INPUT:
${JSON.stringify(uzunlar)}`);
    const json = JSON.parse(result.response.text().trim());
    for (const x of json.results || []) {
      const yeni = funFactTemizle(x.fun_fact);
      if (/[.?]$/.test(yeni) && uzunlar.some(u => u.index === x.index)) questions[x.index].fun_fact = yeni;
    }
  } catch (e) {
    console.warn(`⚠ Fun fact kısaltma çağrısı başarısız: ${e.message.substring(0, 200)}`);
  }

  for (const { index, fun_fact: eski } of uzunlar) {
    const q = questions[index];
    const uzunluk = funFactUzunluk(q.fun_fact);
    if (uzunluk > FUN_FACT_MAX) {
      const tam = funFactSiganCumle(q.fun_fact) || funFactSiganCumle(eski);
      if (tam) {
        console.warn(`⚠ Soru ${index + 1}: fun fact hâlâ ${uzunluk} karakter, sığan tam cümle kullanıldı: "${tam}"`);
        q.fun_fact = tam;
      } else {
        if (funFactUzunluk(eski) < uzunluk) q.fun_fact = eski;
        console.warn(`⚠ Soru ${index + 1}: fun fact UZUN BIRAKILDI (${funFactUzunluk(q.fun_fact)} karakter): "${q.fun_fact}"`);
      }
    } else {
      console.log(`   Soru ${index + 1}: ${funFactUzunluk(eski)} → ${uzunluk} karakter`);
    }
  }
}

// ─── ANAHTAR KELİME ──────────────────────────────────────────────────────
// Düşünme sahnesindeki büyük başlık ("BABY DUCK"). Kurala uymayan değer BOŞ bırakılır:
// Remotion o zaman kelimeyi sorudan kendisi türetir. Kelime atarak kısaltılmaz, anlamı bozulur.
function anahtarTemizle(q, dil) {
  const sade = (t) => String(t || "")
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const temiz = dil === "Turkish" ? sade(q.anahtar).toLocaleUpperCase("tr") : sade(q.anahtar).toUpperCase();
  if (!temiz) return { anahtar: "", sebep: "boş geldi" };
  const kelimeler = temiz.toLowerCase().split(" ");
  if (kelimeler.length > 2) return { anahtar: "", sebep: `2 kelimeden uzun: "${temiz}"` };
  // Bu başlık cevaptan ÖNCE ekranda: soruda geçmeyen bir cevap kelimesi varsa cevabı ele verir
  const soru = sade(q.question_text).toLowerCase().split(" ");
  const cevap = sade(q.options?.[q.correct_answer]).toLowerCase().split(" ");
  if (kelimeler.some(k => k.length > 2 && cevap.includes(k) && !soru.includes(k))) {
    return { anahtar: "", sebep: `cevabı ele veriyor: "${temiz}"` };
  }
  return { anahtar: temiz };
}

async function icerikUret(konu, nSoruArg = null, isWyrArg = null) {
  const effectiveCount = nSoruArg !== null ? nSoruArg : QUESTION_COUNT;
  const effectiveIsWyr = isWyrArg !== null ? isWyrArg : IS_WYR;
  const effectiveDil = DIL || "English";
  console.log(`Gemini quiz üretiyor: "${konu}", format: ${FORMAT}, ${effectiveCount} soru, isWyr: ${effectiveIsWyr}, dil: ${effectiveDil}`);

  const geminiKeys = [GEMINI_API_KEY];
  if (GEMINI_API_KEY_2) geminiKeys.push(GEMINI_API_KEY_2);

  const dilNote = effectiveDil !== "English" ? `\n- Language: Write ALL content in ${effectiveDil} (question_text, options, fun_fact, audio texts, baslik, aciklama). Keep field names in English.` : "";
  const prompt = effectiveIsWyr ? wyrGeminiPrompt(konu, effectiveCount, FORMAT) : `You are an expert content creator for "GeniMini Tests" - educational quiz YouTube channel for kids ages 4-12.

Channel mascot: **Jess the Fox** - cute, friendly fox who hosts the quiz.

TOPIC: "${konu}"
FORMAT: ${FORMAT === "shorts" ? "YouTube Shorts (60-90 seconds, 5 quick questions)" : `Long video (10-12 minutes, ${effectiveCount} questions with mixed difficulty)`}

═══════════════════════════════════════════════════
QUIZ STRUCTURE
═══════════════════════════════════════════════════

You will create:
1. **Intro audio** (Jess greets viewers, 2-3 sentences)
2. **${effectiveCount} questions** with 3 multiple choice answers each
3. **Outro audio** (Jess says goodbye, 2-3 sentences)

For EACH question, you must create:
- The question itself + 3 options
- **question_audio_text**: What Jess SAYS when introducing the question (reads question + 3 options out loud)
- **answer_audio_text**: What Jess SAYS when revealing the answer (confirms correct answer + fun fact)
- image_prompt for the question visual

DIFFICULTY DISTRIBUTION (for ${effectiveCount} questions):
${FORMAT === "shorts" ? `- Easy: 3 questions (ages 4-7)
- Medium: 2 questions (ages 7-12)` : `- Easy: 8 questions (ages 4-7, basic recognition)
- Medium: 12 questions (ages 7-10, knowledge)
- Hard: 5 questions (ages 10-12, challenging)

QUESTIONS MUST PROGRESS from easy → medium → hard.`}

═══════════════════════════════════════════════════
QUESTION QUALITY RULES (CRITICAL!)
═══════════════════════════════════════════════════

**AVOID TRIVIAL "WHAT IS THIS?" QUESTIONS.**
BAD: "What is this?" with an apple image. (Too obvious — kids over age 3 know what an apple is.)
BAD: "Guess this object" with a toothbrush image. (Insulting to anyone over age 4.)

**INSTEAD, ASK QUESTIONS THAT REQUIRE KNOWLEDGE OR CURIOSITY:**

Easy (ages 4-7): Still recognition but with a TWIST.
GOOD: "Which fruit grows on the tallest trees?" (with image showing options visually)
GOOD: "Which animal is the fastest runner on land?" (with cheetah/horse/elephant visual)
GOOD: "Which planet is closest to the Sun?" (with solar system visual)

Medium (ages 7-10): Require knowledge.
GOOD: "Which country invented pizza?"
GOOD: "Which vitamin do oranges contain the most of?"
GOOD: "How many continents are there in the world?"

Hard (ages 10-12): Challenging facts.
GOOD: "What was the first man-made object to orbit Earth?" (Sputnik)
GOOD: "Which Greek mathematician is known for his theorem about right triangles?" (Pythagoras)

**For "What's Inside?" or "Cross-section" topics specifically:**
BAD: Apple cross-section → "What is this?" (everyone knows it's an apple)
GOOD: Apple cross-section → "Which part of the apple do you NOT eat?" (Core/seeds)
GOOD: Apple cross-section → "Apple seeds contain a small amount of which substance?" (Cyanide-related, age-appropriate phrasing)

**Topic-specific guidance:** When the topic is given (e.g., "everyday objects"), ASK QUESTIONS ABOUT THE OBJECTS' HISTORY, INVENTION, FUNCTION, OR INTERESTING FACTS — not just identification.

═══════════════════════════════════════════════════
AUDIO TEXT FORMAT (CRITICAL!)
═══════════════════════════════════════════════════

**question_audio_text** template (what Jess says when showing the question):
"Question [N]. [Question text]. Is it A: [option1], B: [option2], C: [option3], or D: [option4]?"

Example:
"Question 1. Which animal is the king of the jungle? Is it A: Tiger, B: Lion, C: Cheetah, or D: Leopard?"

**answer_audio_text** template (what Jess says revealing answer):
"The correct answer is [Letter]: [Correct option]! [Fun fact sentence]."

Example:
"The correct answer is B: Lion! Did you know? Lions are the only cats that live in groups called prides!"

═══════════════════════════════════════════════════
QUESTION OBJECT FORMAT
═══════════════════════════════════════════════════

Each question object MUST have ALL these fields:
- **question_text**: Short text shown on screen — MAX 6 WORDS (e.g., "Which animal is this?")
- **anahtar**: On-screen keyword shown big while the viewer thinks. AT MOST TWO WORDS, UPPERCASE, letters and digits only
  * Sums up WHAT THE QUESTION ASKS, not only its topic. Use words from the question itself, never a synonym
  * NO question mark (it is added on screen), NO other punctuation, NO emoji, NO ** markers
  * It is visible BEFORE the answer: never include the correct answer
  * One word is fine when it is enough, do not force a second word
  * Examples:
    "What is a baby duck called?" -> BABY DUCK
    "What is a baby kangaroo called?" -> BABY KANGAROO
    "Which country is famous for pizza?" -> PIZZA COUNTRY
    "Which country is famous for biltong?" -> BILTONG COUNTRY
    "Which dinosaur had three horns?" -> THREE HORNS
- **image_prompt**: FLUX prompt for question's image — describe scene content ONLY (NO style words: cartoon, Pixar, 3D, anime, watercolor, realistic)
- CRITICAL: image_prompt and fun_fact_image_prompt MUST NEVER contain ANY style adjectives. Forbidden words: cartoon, Pixar, 3D, animation, anime, watercolor, sketch, photorealistic, realistic, stylized. Just describe what the image shows (subject, action, environment, mood).
- **options**: Array of 3 short answers (1-3 words each)
- **correct_answer**: Index 0, 1, 2, or 3
- **difficulty**: "easy", "medium", or "hard"
- **fun_fact**: EXACTLY ONE sentence, MAX ${FUN_FACT_MAX} CHARACTERS including spaces (used in answer_audio_text and shown as a one-line strip on screen)
  * Must teach a REAL, true fact. For animal topics: how the baby grows, how its family cares for it, or how it differs from the adult. For other topics: an equally concrete fact about the same subject.
  * The fun fact must NOT restate the answer or repeat the baby animal's name as its only content. The viewer already knows the answer at this point. Teach something NEW about the subject: how it grows, how its parents care for it, how it differs from the adult, where it lives, what it eats. A sentence of the form 'A baby X is called Y' is forbidden.
  * NO exclamation marks, NO emoji. End with a period.
  * Examples of the right length and tone:
    "Acorns need two years to grow on some oak trees."
    "A violin has four strings and about seventy parts."
    "Venus spins the opposite way to Earth."
  * Do not reuse the example sentences. They show length and tone only.
- **question_audio_text**: Full sentence Jess SPEAKS when posing the question (includes all 3 options)
- **answer_audio_text**: Full sentence Jess SPEAKS when revealing the answer (includes fun fact)${FORMAT === "shorts" ? `
- **cevap_kisa**: The short sentence Jess SPEAKS at the reveal. AT MOST 4 WORDS, a natural sentence that contains the correct option exactly as written in options (letter case may change)
  * Use the right article or none. No letter (A/B/C), no fun fact, no emoji. End with an exclamation mark
  * If the option is too long for 4 words, write only the option
  * Examples: "It's a joey!", "It's Italy!", "They're triceratops!", "Giant Pacific Octopus!"` : ""}

═══════════════════════════════════════════════════
TITLE & METADATA
═══════════════════════════════════════════════════

**baslik** (YouTube title): Click-worthy with emoji
Example: "🦁 Can YOU Guess All 25 Animals? Kids Quiz with Jess the Fox!"

**video_baslik** (SEO-friendly suggested video title — THIS becomes the final video title):
Generate a SEO-friendly, click-worthy YouTube video title for the topic.
Rules:
- 50-70 characters max
- Question format works well (e.g. 'Can You Guess...?', 'Which...?', 'How Well Do You Know...?')
- Include the main topic noun
- Kid-friendly tone
- May include 1-2 emoji at the end (optional)
- NEVER use clickbait words like 'SHOCKING', 'INSANE', 'YOU WON'T BELIEVE'
- Examples:
  * Topic: 'Turkiye's cities' → 'Can You Guess Turkiye's Famous Cities? Fun Geography Quiz! 🇹🇷'
  * Topic: 'Ocean animals' → 'How Well Do You Know Ocean Animals? Quiz for Kids!'
  * Topic: 'Planets' → 'Which Planet Is It? Space Quiz for Curious Minds! 🪐'
Return field: video_baslik (string, the suggested title)
Also include: konu_kisa (the original topic, for internal use)

**aciklama** (description): 150-250 words with hashtags
Include: #KidsQuiz #LearnForKids #EducationalGames #JessTheFox #GeniMiniTests

**thumbnail_title**: QUESTION format — short, punchy, curiosity-gap. Examples: "Whose Bite Is Strongest?", "Which Is Faster?", "The Most Dangerous?" Maximum 5 words. Must end with ? or !

**thumbnail_question**: Use the FIRST question's text EXACTLY as-is. DO NOT replace specific names with generic words. DO NOT genericize.
- "Where did pizza first come from?" → thumbnail_question = "Where did pizza first come from?"
- "Where did Los Angeles name come from?" → thumbnail_question = "Where did Los Angeles name come from?"
- "What animal has 8 arms?" → thumbnail_question = "What animal has 8 arms?"
- Keep the question unchanged. NEVER include markdown **, just plain text.

**thumbnail_optionlar**: Array of 2 OR 3 iconic objects for the thumbnail (e.g. ["Shark", "Alligator"]).

**thumbnail_highlights**: Array of 1-3 words from thumbnail_question to highlight in neon color. Priority: pick the SPECIFIC SUBJECT (city name, food name, animal name, planet name, brand name) when present. If no specific name, pick the most descriptive content noun/adjective. NEVER replace specific names with generic words.
- "Where did pizza first come from?" → ["PIZZA"]
- "Where did Los Angeles name come from?" → ["LOS", "ANGELES"] (multi-word: list each word separately)
- "Which animal has the longest neck?" → ["LONGEST", "NECK"]
- NOT articles/prepositions: the, a, did, this, from, to, which, what, who, where, when, how

**thumbnail_options_visual**: Array matching the FIRST QUESTION'S OPTIONS (2-3 items). For each option:
- If option is a COUNTRY NAME → use type "flag" with ISO 3166-1 alpha-2 code. Example: {"label": "Italy", "type": "flag", "code": "IT"}
- Otherwise → use type "flux" with a plain white background prompt. Example: {"label": "Octopus", "type": "flux", "prompt": "octopus isolated on plain white background, vivid colors, no text"}
- ALWAYS 2 or 3 items matching the first question's options array

**thumbnail_prompt**: FLUX prompt for thumbnail background (NO CHARACTERS, just theme scenery)
- Vibrant theme scenery only
- NO ANIMALS, NO CHARACTERS, NO PEOPLE in the image
- Right third should be empty for text overlay
- 16:9, NO TEXT, vibrant colors

**background_prompt**: FLUX prompt for VIDEO BACKGROUND (will be used behind all UI in the video)
- Empty scenic environment related to the topic
- HEAVY blur / soft focus / depth of field (it's a BACKGROUND, must not distract)
- Vibrant colors, kid-friendly atmosphere
- NO characters, NO animals, NO people, NO faces
- NO text, NO logos
- Center area MUST be soft/empty (UI elements go there)
- Edges can have subtle thematic decorative elements (e.g. for food: blurred utensils on edges; for space: distant stars)
- Kid-friendly atmosphere
- Examples:
  * Food topic: "Cozy blurred kitchen interior, warm orange lighting, decorative pans on edges, center empty, NO food"
  * Ocean topic: "Underwater scene with blurred coral on edges, deep teal-blue gradient, light rays from above, center open water, NO sea creatures"
  * Space topic: "Cosmic galaxy with swirling purple nebula at edges, golden stars scattered, deep dark center, NO planets in center"
  * Animals topic: "Savanna at sunset with blurred acacia trees on edges, warm orange-purple sky, center open grassland, NO animals"

═══════════════════════════════════════════════════
SAFETY (Made for Kids)
═══════════════════════════════════════════════════

- NO scary content, violence, weapons
- All visuals vibrant, colorful, kid-friendly atmosphere
- All content appropriate for ages 4-12

═══════════════════════════════════════════════════
TOPIC: ${konu}
QUESTION COUNT: ${effectiveCount}
═══════════════════════════════════════════════════

JSON OUTPUT (must be valid JSON, no markdown):

{
  "konu": "${konu}",
  "intro_title": "Topic as intro big title — wrap the most important 1-2 words with **double stars** (e.g. '**Wild** Animals' or 'Amazing **Oceans**')",
  "format": "${FORMAT}",
  "ekran_basligi": "WORLD FAMOUS FOODS",
  "konu_duyuru_audio_text": "Today we are travelling around the world to discover famous dishes! I will show you a dish, and you guess which country it comes from. Let us see how many you get right!",
  "outro_audio_text": "That was so much fun! Subscribe and hit the bell so you never miss a quiz. See you next time, friends!",
  "topic_emojis": ["🎯", "📚", "💡", "🔍", "🌟"],
  "video_baslik": "SEO-friendly suggested video title (50-70 chars, question format, kid-friendly)",
  "konu_kisa": "${konu}",
  "baslik": "Long YouTube title with emoji",
  "thumbnail_title": "Which Ocean Animal?",
  "thumbnail_question": "Which animal lives in the ocean?",
  "thumbnail_optionlar": ["Octopus", "Starfish"],
  "thumbnail_options_visual": [
    {"label": "Octopus", "type": "flux", "prompt": "octopus isolated on plain white background, vivid colors"},
    {"label": "Starfish", "type": "flux", "prompt": "starfish isolated on plain white background, vivid colors"},
    {"label": "Jellyfish", "type": "flux", "prompt": "jellyfish isolated on plain white background, vivid colors"}
  ],
  "thumbnail_prompt": "Underwater scenery, vibrant ocean background, NO animals, NO characters",
  "background_prompt": "FLUX prompt - blurred topic-themed background, depth of field, center empty for UI",
  "aciklama": "200 word description with hashtags",
  "questions": [
    {
      "question_text": "Short on-screen text",
      "anahtar": "MAX TWO WORDS",
      "show_image": true,
      "image_prompt": "image showing the question subject — describe what you see, NO style words",
      "fun_fact_image_prompt": "SAME subject as image_prompt, but a WIDE shot showing its surroundings, family or home — describe what you see, NO style words",
      "options": ["A_short", "B_short", "C_short"],
      "option_flags": ["🇮🇹", "🇹🇷", "🇫🇷", "🇪🇸"],
      "option_emojis": ["🍕", "🌮", "🍜"],
      "correct_answer": 0,
      "difficulty": "easy",
      "fun_fact": "One sentence, max ${FUN_FACT_MAX} characters, no exclamation mark.",
      "question_audio_text": "Question N. [question_text] Is it A: [opt1], B: [opt2], C: [opt3], or D: [opt4]?",
      "answer_audio_text": "The correct answer is [Letter]: [correct option]! [fun_fact]"${FORMAT === "shorts" ? `,
      "cevap_kisa": "It's a [correct option]!"` : ""}
    }
  ]
}

CRITICAL:
- EXACTLY ${effectiveCount} question${effectiveCount === 1 ? "" : "s"}
- All in English${dilNote}
- ⚠️ CRITICAL RULE — IMAGE PROMPTS: image_prompt AND fun_fact_image_prompt fields MUST NEVER contain ANY style words. FORBIDDEN words: "cartoon", "animated", "Pixar", "3D", "realistic", "anime", "watercolor", "sketch", "illustration", "rendered", "stylized", "friendly", "cute", "adorable", "illustrated", "whimsical", "charming", "delightful". Image prompts describe ONLY the scene CONTENT (subject + action + environment). Style adjectives are STRICTLY FORBIDDEN. If you include any forbidden word, the entire prompt will be rejected.
- BAD image prompt examples (DO NOT generate):
  * "A friendly cartoon camel standing near a pyramid" (contains "cartoon", "friendly")
  * "Pixar 3D style desert with camels" (contains "Pixar", "3D")
  * "Cute illustrated lion in a savanna" (contains "cute", "illustrated")
- GOOD image prompt examples:
  * "A camel standing near a large pyramid in a sunny desert, warm golden light"
  * "A lion resting in a savanna at sunset, tall dry grass, orange sky"
  * "Pizza being taken out of a wood-fired oven in a rustic kitchen"
- All child-safe
- Answers SHORT (1-3 words)
- question_audio_text MUST include all 3 options spoken out loud
- answer_audio_text MUST include fun_fact at the end
- **fun_fact_image_prompt MUST show the SAME SUBJECT as image_prompt**, never a different subject. The answer screen fades from the question image to this one, so the link must be obvious.
  * The difference is the ANGLE and FRAMING: use a WIDER shot, show the place, and show an animal with its family or in its habitat. For objects, food or places: the same thing in its wider setting.
  * If image_prompt is a close-up, fun_fact_image_prompt MUST be a wide shot. Never repeat the same framing.
  * Fit the fun_fact when possible, but the same subject always comes first.
  * Example: image_prompt "Close-up of a duckling on a pond" -> fun_fact_image_prompt "Wide shot of a mother duck and her ducklings swimming together, pond and reeds around them"
- fun_fact_image_prompt: describe scene content ONLY, NO TEXT, NO style words (same rule as image_prompt)
- **option_flags**: ALWAYS include flag emojis array (4 items). Logic:
  * If options are COUNTRIES (e.g. "Italy", "France", "Japan", "Brazil"): use country flag emojis ["🇮🇹","🇫🇷","🇯🇵"]
  * If options relate to COUNTRY-ORIGIN (e.g. "Pizza" → Italy, "Sushi" → Japan, "Croissant" → France): use the related country flag
  * If options are NEUTRAL (no country relation, e.g. animals, colors, numbers): use ["","",""] (empty strings)
  * NEVER skip this field - if uncertain, use empty strings
- **option_emojis**: Array of exactly 3 emoji strings visually matching options[0], options[1], options[2].
  * Examples: 'Pizza'→🍕, 'Italy'→🇮🇹, 'Octopus'→🐙, 'Eiffel Tower'→🗼, 'Sun'→☀️, 'Football'→⚽
  * Use country flag emojis for country/nationality options (same as option_flags)
  * NEVER use ❓ — always pick something relevant, even a broad category emoji is fine
  * Always return exactly 3 emoji strings
- **background_prompt MUST**:
  * Match the topic theme but be GENERIC (no specific objects in center)
  * Have HEAVY BLUR / depth of field (it's a background, not foreground)
  * Have empty soft center for UI overlay
  * NO characters, NO animals, NO text
  * NO style keywords — just describe the environment (style applied at render time)
- **thumbnail_title MUST be QUESTION FORMAT**: "Whose Bite Is Strongest?", "Which Is Faster?", "The Most Dangerous?" — max 5 words, ends with ? or !, NOT a generic label like "FOOD QUIZ"
- thumbnail_title is for the thumbnail top band (LARGE TEXT), NOT for YouTube title
- **thumbnail_optionlar MUST be 2 or 3 items**: iconic, visually recognizable objects that make great side-by-side comparison images
- baslik is the LONG YouTube title (10-15 words with emoji), separate from thumbnail_title
- **video_baslik — FIRST PRIORITY, MUST be provided**: a concise SEO YouTube video title (50-70 chars, question format, kid-friendly, optional 1-2 emoji). This is the FINAL video title.
  * CRITICAL: NEVER copy the topic input "${konu}" verbatim as the title. The topic is a seed; transform it into a click-worthy question-format title.
  * BAD (topic copied as-is): topic "pizza origins" → video_baslik "pizza origins". FORBIDDEN.
  * GOOD: topic "pizza origins" → "Where Did Pizza REALLY Come From? Fun Food Quiz! 🍕"
  * GOOD: topic "planets" → "Can You Name These Planets? Space Quiz for Kids! 🪐"
  * NEVER use clickbait words (SHOCKING/INSANE/YOU WON'T BELIEVE).
- **question_text MUST be MAX 6 WORDS** — short and impactful, never exceed 6 words. Wrong: "What is the name of the largest ocean on Earth?". Right: "Which is Earth's largest ocean?"
- **intro_title CRITICAL — MANDATORY STARS**: Short topic title for the video intro screen (MAX 4 WORDS). You MUST wrap the 1-2 most important words with **double stars**. Examples: "**Wild** Animals", "Amazing **Oceans**", "**Rocket** Science", "**Dino** World". NEVER output intro_title without ** markers — it MUST contain ** or the UI breaks. Wrong: "Animal Adaptations". Right: "**Animal** Adaptations".
- **ekran_basligi — HIGHEST PRIORITY FIELD. NEVER leave it empty.**
  This is the BIG TITLE painted on the video screen. It is NOT the YouTube title.
  HARD RULES:
  * MAX 4 WORDS. Never more.
  * MAX 25 CHARACTERS total (including spaces).
  * NO emoji. NO ** stars. NO punctuation at all — no ? no ! no . no ,
  * NEVER copy the topic paragraph "${konu}". Read it, then write its ESSENCE in 2-4 words.
  * NEVER reuse baslik / video_baslik (those are long YouTube titles with punctuation).
  * If you cannot decide, use the 2-3 most important NOUNS from the topic.
  EXAMPLES:
  * topic "World famous foods and which country they come from. Each question shows a famous dish and asks which country it originated from"
      -> ekran_basligi: "WORLD FAMOUS FOODS"   (3 words, 18 chars)
  * topic "planets of the solar system for kids"  -> ekran_basligi: "PLANETS"
  * topic "wild animals of africa"                -> ekran_basligi: "WILD ANIMALS"
  * topic "ocean creatures deep sea quiz"         -> ekran_basligi: "DEEP SEA ANIMALS"
  * DERIVE IT FROM THE TOPIC ONLY. Do NOT look at the questions.
  * NEVER name a specific thing that appears in a question (no "Pizza", "Lion", "Mars", "Eiffel Tower").
    The title describes the WHOLE quiz, not one question.
  * NEVER write a QUESTION. No "?" ever. NEVER start with which/where/what/how/why.
  * It will NOT be cropped. If it breaks a rule the system THROWS IT AWAY and writes
    its own title from the topic. A half sentence like "WHICH COUNTRY INVENTED" must never appear.
  * NEVER copy the first sentence of baslik / video_baslik.
  * Write ONLY the 2-3 word ESSENCE, like a poster headline:
      "FAMOUS WORLD FOODS", "WILD ANIMALS", "SPACE FACTS", "DEEP SEA ANIMALS"
  FORBIDDEN OUTPUT (these are the exact mistakes to avoid):
  * "World famous foods and which country they come from. Each question..."  (topic paragraph copied)
  * "Where Do Famous Foods Come From? Fun World Food Quiz!"                  (that is the YouTube title)
  * "Where Did Famous Foods Originate?"                                      (question sentence — write "FAMOUS WORLD FOODS" instead)
  * "Which Country Invented Pizza?"                                          (one question only + specific name — write "FAMOUS WORLD FOODS")
  * "Fun Food Quiz for Kids"                                                 (filler words, no subject)
  * "WORLD FAMOUS FOODS!"                                                    (punctuation not allowed)
### SPOKEN SEGMENTS
The intro greeting is FIXED by the system — you do NOT write it and it is NOT part of this JSON.
Your job is only the SUBJECT ANNOUNCEMENT (segment 2) and the CLOSING (segment 3).
The viewer is ALREADY greeted before segment 2 plays, so segment 2 must NOT greet again.

- **konu_duyuru_audio_text — SEGMENT 2: THE SUBJECT ANNOUNCEMENT.** Plays on the TITLE SCREEN.
  * It is MORE DETAILED than ekran_basligi. Do NOT just repeat the title —
    OPEN IT UP and explain what we are going to do.
  * But stay GENERAL: never drop down to a single question, never name a specific thing.
  * 25-35 WORDS. Below 20 words means you only repeated the title — that is REJECTED.
  * DERIVE IT FROM THE TOPIC ONLY. Do NOT look at the questions.
  * ekran_basligi and konu_duyuru_audio_text MUST describe THE SAME subject.
    If one says "famous foods", the other CANNOT say "pizza".
  RIGHT: "Today we are travelling around the world to discover famous dishes! I will show you a dish,
          and you guess which country it comes from. Let us see how many you get right!"
  WRONG (too short, just the title again): "Today we are exploring famous foods!"
  WRONG (locked to one question): "Today we are learning about pizza!"
  * ABSOLUTELY FORBIDDEN WORDS/PHRASES — the viewer was already greeted in segment 1:
      "hi", "hello", "hey", "welcome", "ready", "I am Jess", "I'm Jess", "Jess the Fox", "Jess here"
    Do NOT greet. Do NOT say your name. Start straight with the subject.
  * NEVER repeat, quote or paraphrase the topic instruction "${konu}".
  * NEVER list the examples mentioned in the topic (no "pizza, sushi, tacos, ...").
  RIGHT: "In this video we are tasting famous foods from around the world! Can you guess where each one comes from? This is going to be so much fun!"
  WRONG: "Hi friends! I am Jess the Fox! Today we are tasting foods..." (greets again — FORBIDDEN)
  WRONG: "Welcome back! Today we look at pizza, sushi, tacos, croissants..." (greets + lists examples)

- **outro_audio_text — Jess speaks this at the END of the video.**
  * MAX 30 WORDS, 2-3 short sentences.
  * Structure ONLY: short congratulation + subscribe call + goodbye.
  * NEVER repeat the topic instruction, NEVER list examples.
  RIGHT: "That was so much fun! Subscribe and hit the bell so you never miss a quiz. See you next time, friends!"
- **show_image** (boolean, per question): Decide if showing the image during question helps or spoils.
  * TRUE — image is a visual *clue* (blurred during guess, revealed with confetti). Examples: cross-sections, silhouettes, partial views, mood scenes.
  * FALSE — image would obviously reveal the answer ("What is this?" with clear apple photo → false). Shows fancy "?" placeholder instead.
  * Default to FALSE when uncertain. Better hidden than spoiled.
- IMPORTANT: Image prompts should describe ONLY the scene content (subjects, objects, action, environment, colors). DO NOT include any style keywords like "Pixar 3D", "cartoon style", "photorealistic", "anime style", "watercolor", "pencil sketch". Style will be applied separately at render time.
- IMPORTANT — Image prompt rules: DO NOT include any characters, mascots, foxes, or animals UNLESS the question is specifically about that animal. DO NOT mention "Jess", "Jess the Fox", "fox character", "mascot", "cartoon character", or any character presenting/holding/showing things. Image should be the subject of the question alone, in its natural environment. BAD: "a fox wearing a chef hat holding a pizza". GOOD: "a delicious pepperoni pizza on a wooden peel, vibrant colors, kitchen background". BAD: "Jess the Fox standing next to a planet". GOOD: "planet Saturn with its rings, cosmic background". The mascot will be added separately during rendering. Image prompts must NEVER contain characters unless the question is specifically about an animal species.
- IMPORTANT: For the country formerly known as "Turkey", always use "Turkiye" (the official international name as of 2022, without umlaut). Never use "Turkey" in English question text, options, or any output.

═══════════════════════════════════════════════════
HIGHLIGHTED WORDS (for animated text on screen)
═══════════════════════════════════════════════════

In **question_text** and **fun_fact**, mark 1-3 key words with **bold** markers using \`**word**\` syntax:
- Highlight the most important or interesting concept words
- Example fun_fact (format only, do not reuse): "A **violin** has four strings and about **seventy** parts."
- Example question_text: "Which animal can hold its breath for **22 minutes**?"
- Keep it natural — only highlight words that deserve emphasis
- DO NOT highlight more than 3 words per sentence
- Plain text without markers is fine if nothing stands out

═══════════════════════════════════════════════════
TOPIC EMOJIS (for intro screen emoji band)
═══════════════════════════════════════════════════

**topic_emojis**: 5 emojis representing the TOPIC CONCEPT/OBJECTS — NOT the answer choices.
- These appear as a decorative emoji band in the intro screen
- They should represent WHAT THE TOPIC IS ABOUT, not what the answer options are
- GOOD: "Animal Footprints" → 🐾👣🦶🐾👣 (tracks and paws — the topic itself)
- BAD: "Animal Footprints" → 🐱🦊🐻🐺🦌 (these are answer choices — spoils the quiz!)
- GOOD: "Ocean Animals" → 🌊🐚🐠🌊💧 (ocean elements)
- GOOD: "Fruits" → 🍎🍓🍋🍇🍊 (actual fruits — the topic)
- Use thematic/atmospheric emojis that evoke the topic without revealing answers`;

  const maxRetries = 5;
  // Sadece güçlü model kullan - flash-lite bozuk JSON üretiyor
  const modeller = ["gemini-2.5-flash", "gemini-2.5-flash", "gemini-2.5-flash", "gemini-2.5-flash", "gemini-2.5-flash"];
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const modelAdi = modeller[Math.min(attempt - 1, modeller.length - 1)];
    const aktifKey = geminiKeys[(attempt - 1) % geminiKeys.length];
    
    try {
      console.log(`Gemini denemesi ${attempt}/${maxRetries} - ${modelAdi}`);
      
      const genAI = new GoogleGenerativeAI(aktifKey);
      const model = genAI.getGenerativeModel({
        model: modelAdi,
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.85,
          maxOutputTokens: 32768,
        },
      });
      
      const result = await model.generateContent(prompt);
      const text = result.response.text().trim();
      const fixTurkiye = (obj) => {
        if (typeof obj === "string") return obj.replace(/\bTurkey\b/g, "Turkiye");
        if (Array.isArray(obj)) return obj.map(fixTurkiye);
        if (typeof obj === "object" && obj !== null) {
          const out = {};
          for (const k in obj) out[k] = fixTurkiye(obj[k]);
          return out;
        }
        return obj;
      };
      const json = fixTurkiye(JSON.parse(text));

      // ÖNCE BOZUK SORULARI FİLTRELE - eksik options veya correct_answer olanları at
      if (json.questions && Array.isArray(json.questions)) {
        const oncekiSayi = json.questions.length;
        json.questions = json.questions.filter((q) => {
          if (!q.question_text) return false;
          if (effectiveIsWyr) return true; // WYR sorularında options kontrolü yok
          if (!q.options || !Array.isArray(q.options) || q.options.length !== 3) return false;
          if (q.correct_answer === undefined || q.correct_answer < 0 || q.correct_answer > 2) return false;
          return true;
        });
        const sonrakiSayi = json.questions.length;
        if (sonrakiSayi < oncekiSayi) {
          console.log(`⚠ ${oncekiSayi - sonrakiSayi} bozuk soru filtrelendi, ${sonrakiSayi} geçerli`);
        }
      }
      
      // Minimum gereken soru sayısı (tam sayı şart değil - %80 yeter)
      const minQuestions = Math.floor(effectiveCount * 0.8);
      if (!json.questions || json.questions.length < minQuestions) {
        throw new Error(`Gemini ${json.questions?.length || 0} sağlam soru verdi, ${minQuestions} (min) gerekli.`);
      }

      if (json.questions.length > effectiveCount) {
        json.questions = json.questions.slice(0, effectiveCount);
      }
      
      // Fun fact şeride sığsın (answer_audio_text aşağıda fun_fact'ten kurulur, önce kısalt)
      if (!effectiveIsWyr) await funFactleriKisalt(json.questions, model);

      // Validation
      for (let i = 0; i < json.questions.length; i++) {
        const q = json.questions[i];
        if (!q.question_text) throw new Error(`Soru ${i+1}: question_text yok`);
        if (effectiveIsWyr) {
          // WYR soruları için hafif validasyon
          q.question_type = "would_you_rather"; // Gemini bazen unutuyor, garantile
          if (!q.visible_option) q.visible_option = { label: "Option A" };
          if (!q.surprise_option) q.surprise_option = { label: "Sürpriz Kutu", surprise_outcome: "Surprise!", surprise_is_good: true };
          // SON WYR JESS SUSMASIN: reveal_audio_text boşsa (Gemini son soruda atlıyor) surprise'tan üret
          if (!q.reveal_audio_text || !String(q.reveal_audio_text).trim()) {
            const outcome = q.surprise_option?.surprise_outcome || "a surprise";
            q.reveal_audio_text = q.jess_reaction || (q.surprise_option?.surprise_is_good
              ? `And the mystery box reveals... ${outcome}! What a lucky pick!`
              : `Oh no! The mystery box was... ${outcome}! Better luck next time!`);
          }
          // WYR: stil per-slot kaydet
          q.visible_option.image_stili = GORSEL_STILI_ENV;
          q.surprise_option.surprise_image_stili = GORSEL_STILI_ENV;
          // WYR için ai_gorsel_prompts prompt'larını yükle (stil suffix ile)
          const stilSuffix = GORSEL_STILLERI[GORSEL_STILI_ENV]?.promptAppend || "";
          const vp = cleanPrompt(q.visible_option.image_prompt || `image of ${q.visible_option.label}, kid-friendly, vibrant colors`) + stilSuffix;
          const sp = cleanPrompt(q.surprise_option.surprise_image_prompt || `image of ${q.surprise_option.surprise_outcome}, kid-friendly, vibrant colors`) + stilSuffix;
          json.ai_gorsel_prompts = json.ai_gorsel_prompts || [];
          json.ai_gorsel_prompts.push(vp);
          json.ai_gorsel_prompts.push(sp);
          continue;
        }
        if (!q.image_prompt) throw new Error(`Soru ${i+1}: image_prompt yok`);
        if (!q.options || q.options.length !== 3) throw new Error(`Soru ${i+1}: 3 option olmalı (var: ${q.options?.length})`);
        if (q.correct_answer === undefined || q.correct_answer < 0 || q.correct_answer > 2) {
          throw new Error(`Soru ${i+1}: correct_answer 0-2 arası olmalı`);
        }
        if (!q.difficulty) q.difficulty = "medium";
        if (!q.fun_fact) q.fun_fact = "";
        const { anahtar, sebep } = anahtarTemizle(q, effectiveDil);
        q.anahtar = anahtar;
        if (sebep) console.warn(`⚠ Soru ${i + 1}: anahtar kullanılmadı (${sebep}), Remotion sorudan türetecek`);
        
        // MC: stil per-slot kaydet
        q.question_image_stili = GORSEL_STILI_ENV;
        q.fact_image_stili = GORSEL_STILI_ENV;

        // fun_fact_image_prompt fallback - Gemini vermediyse, question image prompt + fun fact birleştir
        if (!q.fun_fact_image_prompt) {
          if (q.fun_fact) {
            q.fun_fact_image_prompt = `${q.fun_fact} — illustrated scene, vibrant colors, NO TEXT`;
          } else {
            // Soru görselini reuse
            q.fun_fact_image_prompt = q.image_prompt;
          }
        }
        
        // option_flags validation - 4 string array, yoksa boş
        if (!q.option_flags || !Array.isArray(q.option_flags) || q.option_flags.length !== 3) {
          q.option_flags = ["", "", ""];
        }
        q.option_flags = q.option_flags.map(f => String(f || ""));

        // option_emojis validation
        if (!q.option_emojis || !Array.isArray(q.option_emojis) || q.option_emojis.length !== 3) {
          q.option_emojis = ["", "", ""];
        }
        q.option_emojis = q.option_emojis.map(e => String(e || ""));
        
        // ŞIK KARIŞTIRMA (kullanıcı talebi: Gemini hep correct_answer=0 veriyordu)
        // options + option_flags'i rastgele permute et, correct_answer index'i ona göre güncelle
        {
          const correctOpt = q.options[q.correct_answer];
          const correctFlag = q.option_flags[q.correct_answer];
          // 3 elemanlı [option, flag, emoji, wasCorrect] dizisi yap
          const pairs = q.options.map((opt, idx) => ({
            option: opt,
            flag: q.option_flags[idx] || "",
            emoji: q.option_emojis?.[idx] || "",
            wasCorrect: idx === q.correct_answer,
          }));
          // Fisher-Yates shuffle
          for (let k = pairs.length - 1; k > 0; k--) {
            const r = Math.floor(Math.random() * (k + 1));
            [pairs[k], pairs[r]] = [pairs[r], pairs[k]];
          }
          q.options = pairs.map(p => p.option);
          q.option_flags = pairs.map(p => p.flag);
          q.option_emojis = pairs.map(p => p.emoji);
          q.correct_answer = pairs.findIndex(p => p.wasCorrect);
          // Sanity check
          if (q.options[q.correct_answer] !== correctOpt) {
            throw new Error(`Soru ${i+1}: shuffle bozuldu`);
          }
        }
        
        // Audio text alanları SHUFFLE SONRASI yeniden inşa et
        // (Gemini'nin verdiği metinler eski sıraya göreydi, geçersiz artık)
        {
          const letters = ["A", "B", "C"];
          q.question_audio_text = `Question ${i+1}. ${q.question_text} Is it ` +
            q.options.map((opt, j) => `${letters[j]}: ${opt}`).join(", ") + "?";
          const letter = letters[q.correct_answer];
          q.answer_audio_text = FORMAT === "shorts"
            ? kisaCevap(q)
            : `The correct answer is ${letter}: ${q.options[q.correct_answer]}! ${q.fun_fact}`;
        }
      }
      
      // ─── EKRAN BAŞLIĞI ────────────────────────────────────────────────────
      // Videoda görünen KISA başlık (07 → inputProps.topic).
      // KURAL: max 4 kelime / 25 karakter, noktalama yok. ASLA karakter ortasından
      // kesme — hep KELİME SINIRINDA kısalt ("FUN WOR" gibi yarım kelime çıkmasın).
      {
        const EKRAN_BASLIGI_MAX = 25;
        const EKRAN_BASLIGI_MAX_KELIME = 4;
        // Kelime sınırında kısalt: kelimeleri sırayla ekler, limiti aşacaksa durur.
        const kelimeSinirindaKisalt = (t, maxKarakter, maxKelime) => {
          let x = String(t || "")
            .replace(/[*]{2}/g, "")
            .replace(/[?!.,;:]+/g, " ")   // noktalama yasak
            .replace(/\s+/g, " ")
            .trim();
          if (!x) return "";
          const kelimeler = x.split(" ").filter(Boolean).slice(0, maxKelime);
          const secilen = [];
          for (const k of kelimeler) {
            const aday = secilen.length === 0 ? k : `${secilen.join(" ")} ${k}`;
            if (aday.length > maxKarakter) break;
            secilen.push(k);
          }
          // Tek kelime bile limiti aşıyorsa o kelimeyi olduğu gibi bırak (yarım kelime yapma)
          if (secilen.length === 0 && kelimeler.length > 0) return kelimeler[0];
          return secilen.join(" ");
        };

        // Gemini soru cümlesi / YouTube başlığı kopyalıyor. Kelimeyi anlamlı hale
        // getirmek için önce baştaki soru+bağlaç kelimeleri, sonra sondaki dolgu
        // fiil/kelimeler atılır:
        //   "Where Did Famous Foods Originate?" → "FAMOUS FOODS"
        const BAS_DOLGU = new Set([
          "where","what","which","who","whom","whose","when","why","how",
          "did","do","does","is","are","was","were","can","could","will","would",
          "the","a","an","of","in","on","at","for","from","to","and","or","your","our","my",
          "this","that","these","those","it","its","lets","let",
        ]);
        const SON_DOLGU = new Set([
          // fiil / dolgu
          "originate","originated","originates","invented","invent","invents","come","comes","came",
          "quiz","quizzes","test","tests","facts","fact","kids","kid","fun","video","videos",
          "guess","know","name","names","edition","challenge","game","games","trivia","shows","asks",
          // bağlaç / edat — sonda kalırsa cümle YARIM görünür ("WORLD FAMOUS FOODS AND")
          "and","or","with","but","from","for","of","in","on","at","to","by","about",
          "which","that","they","their","them","each","its","the","a","an",
        ]);
        const anlamliKisalt = (t) => {
          // 1) SADECE İLK CÜMLE (YouTube başlıkları "Soru? Fun Quiz for Kids!" şeklinde)
          const ilkCumle = String(t || "")
            .replace(/[*]{2}/g, "")
            .replace(/\s+/g, " ")
            .trim()
            .split(/[?!.]/)[0] || "";
          let kelimeler = ilkCumle.replace(/[,;:]+/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
          // 2) Baştaki soru/bağlaç kelimelerini at
          while (kelimeler.length > 1 && BAS_DOLGU.has(kelimeler[0].toLowerCase())) kelimeler.shift();
          // 3) Sondaki dolgu fiil/kelimeleri at
          while (kelimeler.length > 1 && SON_DOLGU.has(kelimeler[kelimeler.length - 1].toLowerCase())) kelimeler.pop();
          return kelimeSinirindaKisalt(kelimeler.join(" "), EKRAN_BASLIGI_MAX, EKRAN_BASLIGI_MAX_KELIME);
        };

        // Başlık TEK SORUYA kilitlenmiş mi? Sorularda geçen özel isimleri topla.
        // "Which Country Invented Pizza?" → "pizza" soruların şıkkı → başlık testin
        // GENELİNİ anlatmıyor demektir, KONUDAN yeniden türetilir.
        const soruKelimeleri = new Set();
        for (const q of (json.questions || [])) {
          const parcalar = [
            ...(q.options || []),
            q.correct_answer !== undefined ? (q.options || [])[q.correct_answer] : null,
            q.visible_option?.label,
            q.surprise_option?.surprise_outcome,
          ];
          for (const parca of parcalar) {
            for (const k of String(parca || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/)) {
              if (k.length >= 4) soruKelimeleri.add(k);
            }
          }
        }
        const soruyaKilitliMi = (t) =>
          String(t || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/)
            .some(k => k.length >= 4 && soruKelimeleri.has(k));

        const SORU_KELIMELERI = /^(which|where|what|how|why|who|whom|whose|when|do|does|did|is|are|can|could)\b/i;

        const ham = String(json.ekran_basligi || "").trim();
        const hamKelime = ham ? ham.split(/\s+/).filter(Boolean).length : 0;

        // KIRPMA YASAK. Kural dışıysa başlığı KESMİYORUZ — KONUDAN yeni ve kısa
        // bir başlık TÜRETİYORUZ. "WHICH COUNTRY INVENTED" gibi yarım cümle
        // ASLA ekrana çıkmaz.
        const redSebepleri = [];
        if (!ham) redSebepleri.push("BOŞ geldi");
        if (ham && ham.length > EKRAN_BASLIGI_MAX) redSebepleri.push(`${ham.length} karakter > ${EKRAN_BASLIGI_MAX}`);
        if (ham && hamKelime > EKRAN_BASLIGI_MAX_KELIME) redSebepleri.push(`${hamKelime} kelime > ${EKRAN_BASLIGI_MAX_KELIME}`);
        if (ham && SORU_KELIMELERI.test(ham)) redSebepleri.push("soru kelimesiyle başlıyor");
        if (ham && /\?/.test(ham)) redSebepleri.push("soru işareti içeriyor");
        if (ham && soruyaKilitliMi(ham)) redSebepleri.push("sorularda geçen spesifik bir terim içeriyor");

        let eb;
        if (redSebepleri.length === 0) {
          eb = ham;
        } else {
          // KONUDAN türet (baslik/video_baslik'tan DEĞİL — onlar da soruya kilitli olabilir)
          eb = anlamliKisalt(konu);
          if (!eb || soruyaKilitliMi(eb)) {
            // Konu da yetmediyse: konudaki soru-dışı en anlamlı kelimeleri al
            const adaylar = [json.intro_title, json.baslik, json.video_baslik].filter(Boolean);
            for (const aday of adaylar) {
              const k = anlamliKisalt(aday);
              if (k && !soruyaKilitliMi(k) && !SORU_KELIMELERI.test(k)) { eb = k; break; }
            }
          }
          console.warn(
            `⚠ ekran_basligi REDDEDİLDİ (${redSebepleri.join(", ")}): "${ham || "(boş)"}" → ` +
            `KIRPILMADI, KONUDAN yeniden türetildi: "${eb}"`
          );
        }

        // Emniyet: yarım cümle kalmasın (sondaki bağlaç/dolgu at)
        if (eb) eb = anlamliKisalt(eb) || eb;
        if (!eb) eb = anlamliKisalt(konu);
        if (!eb) eb = kelimeSinirindaKisalt(konu, EKRAN_BASLIGI_MAX, 3);

        json.ekran_basligi = eb;
        console.log(`🏷 Ekran başlığı (videoda görünecek): "${json.ekran_basligi}" (${json.ekran_basligi.length} karakter)`);

      // ─── JESS KONU DUYURUSU / KAPANIŞ METİNLERİ ───────────────────────────
      // NOT: Bu blok yukarıdaki ekran-başlığı bloğuyla AYNI kapsamda tutuluyor —
      // soruyaKilitliMi / BAS_DOLGU / SON_DOLGU / anlamliKisalt burada da kullanılıyor.
      // Ayrı bloğa alınırsa ReferenceError olur.
        const MAX_KELIME_DUYURU = 40;     // kapanış için üst sınır
        const kelimeSay = (t) => String(t || "").trim().split(/\s+/).filter(Boolean).length;

        // Konu metninden 10+ kelimelik bir bloğu birebir içeriyor mu?
        const konuKopyasiMi = (metin) => {
          const norm = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
          const mNorm = norm(metin);
          const kKelime = norm(konu).split(" ").filter(Boolean);
          if (!mNorm || kKelime.length < 10) return false;
          for (let i = 0; i + 10 <= kKelime.length; i++) {
            if (mNorm.includes(kKelime.slice(i, i + 10).join(" "))) return true;
          }
          return false;
        };

        // SEGMENT 2'de yasak: selamlama kalıpları ve Jess'in kendini tanıtması.
        // (Jess intro'da zaten selamlıyor — ikinci kez selamlamak çift bilgi demek.)
        const SELAMLAMA_KALIPLARI = [
          /\bhi\b/i, /\bhello\b/i, /\bhey\b/i, /\bwelcome\b/i, /\bready\b/i,
          /\bhiya\b/i, /\bgreetings\b/i, /\bwelcome back\b/i,
          /\bjess\b/i, /\bi['’]?m jess\b/i, /\bi am jess\b/i, /\bjess the fox\b/i, /\bjess here\b/i,
        ];
        const selamlamaVarMi = (t) => SELAMLAMA_KALIPLARI.some(re => re.test(String(t || "")));

        /**
         * SEGMENT 1 filtresi: Jess kendini SADECE BİR KEZ tanıtsın.
         * "Jess" ikinci kez geçen cümleleri atar (cümle bazında, kelime kırpmadan).
         */
        const ikinciJessiAt = (t) => {
          const metin = String(t || "").replace(/\s+/g, " ").trim();
          if (!metin) return "";
          const cumleler = metin.match(/[^.!?]+[.!?]*/g) || [metin];
          let jessGorüldü = false;
          const kalan = [];
          for (const c of cumleler) {
            const cum = c.trim();
            if (!cum) continue;
            if (/\bjess\b/i.test(cum)) {
              if (jessGorüldü) continue; // ikinci ve sonraki tanıtımlar ATILIR
              jessGorüldü = true;
            }
            kalan.push(cum);
          }
          return kalan.join(" ").replace(/\s+/g, " ").trim();
        };

        /**
         * Selamlama içeren cümleleri metinden ATAR (cümle bazında, kelime kırpmadan).
         * "Hi friends! I am Jess the Fox! In this video we taste foods!" → "In this video we taste foods!"
         */
        const selamlamaTemizle = (t) => {
          const metin = String(t || "").replace(/\s+/g, " ").trim();
          if (!metin) return "";
          // Cümlelere böl (noktalama korunur)
          const cumleler = metin.match(/[^.!?]+[.!?]*/g) || [metin];
          const kalan = cumleler
            .map(c => c.trim())
            .filter(c => c && !selamlamaVarMi(c));
          return kalan.join(" ").replace(/\s+/g, " ").trim();
        };

        // YEDEK METİNLER — hiçbir alan BOŞ kalmaz. Konu ÖZETİ kullanılır,
        // ham konu paragrafı ASLA kullanılmaz.
        const konuOzeti = String(json.ekran_basligi || "").trim().toLowerCase() || "this quiz";
        const GUVENLI_INTRO = "Hi friends! I am Jess the Fox! Are you ready to play?";
        // 25-35 kelime: başlığı TEKRAR ETMEZ, açar ve ne yapacağımızı anlatır
        const GUVENLI_DUYURU = `Today we are exploring ${konuOzeti}! I will show you something, and you try to guess the answer before the timer runs out. Let us see how many you get right!`;
        const GUVENLI_OUTRO = "That was so much fun! Do not forget to subscribe and join me for more quizzes! See you next time!";

        const dogrula = (alan, guvenli, maxKelime) => {
          const metin = String(json[alan] || "").replace(/\s+/g, " ").trim();
          if (!metin) {
            console.warn(`⚠ ${alan} boş geldi → güvenli varsayılan metne düşüldü.`);
            return guvenli;
          }
          const kelime = kelimeSay(metin);
          if (kelime > maxKelime) {
            console.warn(`⚠ ${alan} ÇOK UZUN (${kelime} kelime > ${maxKelime}) → güvenli varsayılan metne düşüldü. Reddedilen: "${metin.substring(0, 120)}..."`);
            return guvenli;
          }
          if (konuKopyasiMi(metin)) {
            console.warn(`⚠ ${alan} konu metninden 10+ kelimelik bir bölümü BİREBİR içeriyor (Jess talimatı geri okuyor) → güvenli varsayılan metne düşüldü. Reddedilen: "${metin.substring(0, 120)}..."`);
            return guvenli;
          }
          return metin;
        };

        // SEGMENT 1 (Jess selamlaması) ARTIK GEMINI'DEN GELMİYOR.
        // Sabit metin shared/jess-intro.js'te; Remotion ekran yazısı ve 03-seslendirme
        // oradan okur. Gemini yanlışlıkla üretirse SİLİNİR ki questions.json'a sızmasın.
        if (json.intro_audio_text !== undefined) {
          console.log("ℹ intro_audio_text Gemini'den geldi ama SABİT alan → yok sayıldı/silindi (kaynak: shared/jess-intro.js)");
          delete json.intro_audio_text;
        }

        // SEGMENT 2: konu duyurusu — BAŞLIKTAN DAHA DETAYLI, 20-40 kelime,
        // SELAMLAMA YASAK, spesifik soru terimi YASAK, başlıkla TUTARLI olmalı.
        {
          const DUYURU_MIN = 20;   // altı = başlık tekrarı
          const DUYURU_MAX = 40;   // üstü = çok uzun (hedef 25-35)
          const ham = String(json.konu_duyuru_audio_text || "").replace(/\s+/g, " ").trim();
          let duyuru = ham;
          const redler = [];

          if (!duyuru) {
            redler.push("BOŞ geldi");
          } else {
            // 1) Selamlama → önce cümle bazında temizle
            if (selamlamaVarMi(duyuru)) {
              const temiz = selamlamaTemizle(duyuru);
              if (temiz && !selamlamaVarMi(temiz) && kelimeSay(temiz) >= DUYURU_MIN) {
                console.warn(`⚠ konu_duyuru_audio_text SELAMLAMA içeriyordu → temizlendi.\n   Önce: "${duyuru}"\n   Sonra: "${temiz}"`);
                duyuru = temiz;
              } else {
                redler.push("selamlama içeriyor, temizlenince çok kısa kaldı");
              }
            }
            // 2) Konu talimatını geri okuyor mu
            if (konuKopyasiMi(duyuru)) redler.push("konu metnini birebir geri okuyor");
            // 3) Uzunluk
            const kd = kelimeSay(duyuru);
            if (kd < DUYURU_MIN) redler.push(`${kd} kelime < ${DUYURU_MIN} (başlık tekrarı)`);
            if (kd > DUYURU_MAX) redler.push(`${kd} kelime > ${DUYURU_MAX}`);
            // 4) Spesifik soru terimi
            if (soruyaKilitliMi(duyuru)) redler.push("sorularda geçen spesifik bir terim içeriyor");
          }

          if (redler.length) {
            console.warn(`⚠ konu_duyuru_audio_text REDDEDİLDİ (${redler.join(", ")}) → güvenli varsayılana düşüldü.` +
              (ham ? `\n   Reddedilen: "${ham}"` : ""));
            duyuru = GUVENLI_DUYURU;
          }

          // 5) TUTARLILIK: başlığın ana kelimesi duyuruda geçmeli
          {
            const basAna = String(json.ekran_basligi || "")
              .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/)
              .filter(k => k.length >= 4 && !BAS_DOLGU.has(k) && !SON_DOLGU.has(k));
            const duyuruNorm = duyuru.toLowerCase();
            if (basAna.length && !basAna.some(k => duyuruNorm.includes(k))) {
              console.warn(
                `⚠ TUTARSIZLIK: ekran_basligi "${json.ekran_basligi}" ana kelimeleri (${basAna.join(", ")}) ` +
                `konu duyurusunda GEÇMİYOR → ikisi farklı konuyu anlatıyor olabilir.\n   Duyuru: "${duyuru}"`
              );
            }
          }

          json.konu_duyuru_audio_text = duyuru;
        }

        // SEGMENT 3: kapanış
        json.outro_audio_text = dogrula("outro_audio_text", GUVENLI_OUTRO, MAX_KELIME_DUYURU);

        console.log(`🦊 SEGMENT 1 — Jess selamlama: SABİT (shared/jess-intro.js). Gemini üretmez, questions.json'a yazılmaz.`);
        console.log(`🎬 SEGMENT 2 — Konu duyurusu (${kelimeSay(json.konu_duyuru_audio_text)}/${MAX_KELIME_DUYURU} kelime): "${json.konu_duyuru_audio_text}"`);
        console.log(`🦊 SEGMENT 3 — Jess kapanış (${kelimeSay(json.outro_audio_text)}/${MAX_KELIME_DUYURU} kelime): "${json.outro_audio_text}"`);
      }

      // SEO başlık önerisi: Gemini video_baslik verdiyse THE final başlık o olur.
      // Yoksa eski baslik alanı, o da yoksa fallback: original konu metni (eski davranış).
      if (json.video_baslik && String(json.video_baslik).trim()) {
        json.baslik = String(json.video_baslik).trim();
        console.log(`SEO video_baslik önerildi: "${json.baslik}"`);
      } else if (!json.baslik) {
        json.baslik = konu;
        console.log(`video_baslik yok, fallback konu metni başlık oldu: "${json.baslik}"`);
      }

      // DEFENSE IN DEPTH: Gemini SEO talimatını yoksayıp konu metnini aynen başlık yaptıysa düzelt
      const baslikNorm = String(json.baslik || "").trim().toLowerCase().replace(/[\s_]+/g, " ");
      const konuNorm = String(konu || "").trim().toLowerCase().replace(/[\s_]+/g, " ");
      if (baslikNorm && konuNorm && baslikNorm === konuNorm) {
        json.baslik = `${String(konu).trim()} — Fun Quiz for Kids! 🎯`;
        json.video_baslik = json.baslik;
        console.log(`⚠ video_baslik konu metniyle aynıydı (SEO yok sayılmış), fallback uygulandı: "${json.baslik}"`);
      }
      
      // thumbnail_title validate - soru formatı, max 5 kelime
      if (!json.thumbnail_title) {
        const konuTemiz = konu.replace(/[:!?].*$/g, "").trim();
        const kelimeler = konuTemiz.split(/\s+/).slice(0, 2);
        json.thumbnail_title = `Which ${kelimeler.join(" ")}?`;
      } else {
        json.thumbnail_title = String(json.thumbnail_title).trim();
        const kelimeler = json.thumbnail_title.split(/\s+/);
        if (kelimeler.length > 5) {
          json.thumbnail_title = kelimeler.slice(0, 5).join(" ");
          if (!/[?!]$/.test(json.thumbnail_title)) json.thumbnail_title += "?";
        }
      }
      console.log(`Thumbnail title: "${json.thumbnail_title}"`);

      // thumbnail_question: spesifik soru metni — jenerik DEĞİL, question_text ile aynı olmalı
      const firstMC = json.questions?.find(q => !q.question_type || q.question_type === "multiple_choice");
      if (!json.thumbnail_question || json.thumbnail_question.includes("this food") || json.thumbnail_question.includes("this fruit") || json.thumbnail_question.includes("this artwork")) {
        // Gemini hâlâ jenerikleştirdiyse question_text ile override et
        json.thumbnail_question = firstMC?.question_text || json.thumbnail_title || json.thumbnail_question || "";
      }
      json.thumbnail_question = String(json.thumbnail_question)
        .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1")
        .replace(/__([^_]+)__/g, "$1").trim();

      // thumbnail_highlights validate/fallback
      const HIGHLIGHT_STOPWORDS = new Set(["the","a","an","is","are","was","were","did","do","does","this","that","these","those","in","on","at","of","to","from","by","with","and","or","but","has","have","had","its","it","not","no","came","come","which","what","who","where","when","how","why","did","its"]);
      if (!Array.isArray(json.thumbnail_highlights) || json.thumbnail_highlights.length < 1) {
        const qWords = json.thumbnail_question.toUpperCase().split(/\s+/).map(w => w.replace(/[^A-Z]/g, ""));
        const candidates = qWords.filter(w => w.length >= 4 && !HIGHLIGHT_STOPWORDS.has(w.toLowerCase()));
        json.thumbnail_highlights = candidates.sort((a, b) => b.length - a.length).slice(0, 2);
      }
      json.thumbnail_highlights = json.thumbnail_highlights
        .map(w => String(w).toUpperCase().replace(/[^A-Z]/g, "")).filter(Boolean).slice(0, 3);
      console.log(`Thumbnail highlights: ${JSON.stringify(json.thumbnail_highlights)}`);

      // thumbnail_options_visual validate/fallback
      if (!Array.isArray(json.thumbnail_options_visual) || json.thumbnail_options_visual.length < 2) {
        const firstMC = json.questions?.find(q => !q.question_type || q.question_type === "multiple_choice");
        const opts = (firstMC?.options || []).slice(0, 3);
        json.thumbnail_options_visual = opts.map((opt) => {
          const bayrak = BAYRAKLAR.find(
            b => b.name_en.toLowerCase() === opt.toLowerCase() || b.name.toLowerCase() === opt.toLowerCase()
          );
          if (bayrak) return { label: opt, type: "flag", code: bayrak.code };
          return { label: opt, type: "flux", prompt: `${opt} isolated on plain white background, vivid colors, no text` };
        });
      }
      console.log(`Thumbnail question: "${json.thumbnail_question}"`);
      console.log(`Thumbnail options visual: ${JSON.stringify(json.thumbnail_options_visual)}`);

      // thumbnail_optionlar validate
      if (!Array.isArray(json.thumbnail_optionlar) || json.thumbnail_optionlar.length < 2) {
        // Fallback: obje_1/obje_2 veya konu'dan üret
        if (json.thumbnail_obje_1 && json.thumbnail_obje_2) {
          json.thumbnail_optionlar = [json.thumbnail_obje_1, json.thumbnail_obje_2];
        } else {
          const konuKelimeler = konu.split(/\s+/);
          json.thumbnail_optionlar = konuKelimeler.length >= 2
            ? [konuKelimeler[0], konuKelimeler[1]]
            : [konu, "Mystery"];
        }
      }
      json.thumbnail_optionlar = json.thumbnail_optionlar.slice(0, 3).map(o => String(o).trim());
      console.log(`Thumbnail optionlar: ${JSON.stringify(json.thumbnail_optionlar)}`);

      if (!json.thumbnail_prompt) {
        json.thumbnail_prompt = `Vibrant ${konu} themed background scenery, NO CHARACTERS, NO ANIMALS, NO PEOPLE, bright colors, NO TEXT`;
      }
      
      // background_prompt validation - yoksa konu'dan üret
      if (!json.background_prompt) {
        json.background_prompt = `Blurred ${konu} themed empty environment, heavy depth of field, soft empty center for UI overlay, decorative thematic elements on edges only, NO characters, NO animals, NO text, bright vibrant atmosphere`;
      }
      console.log(`Background prompt: "${json.background_prompt.substring(0, 80)}..."`);

      // ai_gorsel_prompts: her soru için 2 prompt + 1 background (en sonda)
      // MC: q1_question, q1_funfact, ..., background
      // WYR: q1_visible, q1_surprise, ..., background
      if (!effectiveIsWyr) {
        json.ai_gorsel_prompts = [];
        const stilSuffix = GORSEL_STILLERI[GORSEL_STILI_ENV]?.promptAppend || "";
        for (const q of json.questions) {
          json.ai_gorsel_prompts.push(cleanPrompt(q.image_prompt || "") + stilSuffix);
          json.ai_gorsel_prompts.push(cleanPrompt(q.fun_fact_image_prompt || "") + stilSuffix);
        }
      } else {
        // WYR: ai_gorsel_prompts already built in validation loop above
        if (!json.ai_gorsel_prompts) json.ai_gorsel_prompts = [];
      }
      // Background prompt - EN SON
      json.ai_gorsel_prompts.push(json.background_prompt);
      
      json.ai_klip_prompts = [];
      json.pexels_anahtar_kelimeler = [];
      
      // Senaryo: Tüm ses parçalarının birleşimi (backward compat için)
      // Not: intro/outro Jess video kendi sesini taşıdığı için burada yok
      json.senaryo = json.questions
        .map(q => effectiveIsWyr
          ? `${q.question_audio_text || ""} ${q.reveal_audio_text || q.jess_reaction || ""}`
          : `${q.question_audio_text} ${q.answer_audio_text}`)
        .join("\n\n");

      json.tts_telaffuz = json.senaryo;
      json.muzik_mood = "kids";

      console.log(`İçerik üretildi: ${json.baslik}`);
      console.log(`${json.questions.length} soru, format: ${FORMAT}, isWyr: ${effectiveIsWyr}, dil: ${effectiveDil}`);
      if (!effectiveIsWyr) {
        console.log(`Zorluk: ${
          ["easy", "medium", "hard"].map(d =>
            `${d}=${json.questions.filter(q => q.difficulty === d).length}`
          ).join(", ")
        }`);
      }
      
      return json;
      
    } catch (error) {
      const msg = error.message || "";
      if (attempt === maxRetries) throw error;
      
      const is503 = msg.includes("503") || msg.includes("overloaded");
      const is429 = msg.includes("429") || msg.includes("quota");
      
      if (is503 || is429) {
        await delay(attempt * 30000);
      } else {
        await delay(10000);
      }
    }
  }
}

async function main() {
  try {
    console.log(`Job: ${JOB_ID}, Format: ${FORMAT}`);

    const konu = KONU_OVERRIDE || await konuHavuzundanAl(TARIH, INDEX);
    console.log(`Konu: ${konu}${KONU_OVERRIDE ? " (override)" : ""}`);
    
    await telegram(
      CHAT_ID,
      `🦊 *GeniMini Tests new quiz!*\n\n` +
      `📚 Topic: ${konu}\n` +
      `📺 Format: ${FORMAT === "shorts" ? "Shorts (60-90s)" : "Long (10-12 min)"}\n` +
      `🆔 \`${JOB_ID}\`\n\n` +
      `⏳ Generating quiz with Jess...`
    );
    
    // Karma tip destegi: SORU_TIPI_JSON varsa MC + WYR ayri uret, birlestir
    let icerik;
    if (SORU_TIPI_JSON_STR) {
      let tipiDagilimi;
      try { tipiDagilimi = JSON.parse(SORU_TIPI_JSON_STR); } catch { tipiDagilimi = {}; }
      const mcN = parseInt(tipiDagilimi.multiple_choice) || 0;
      const wyrN = parseInt(tipiDagilimi.would_you_rather) || 0;
      if (mcN > 0 && wyrN > 0) {
        console.log(`Karma tip: ${mcN} MC + ${wyrN} WYR ayri üretiliyor...`);
        const mcIcerik = await icerikUret(konu, mcN, false);
        const wyrIcerik = await icerikUret(konu, wyrN, true);
        icerik = mcIcerik;
        icerik.questions = [...mcIcerik.questions, ...wyrIcerik.questions];
        // Karistir
        for (let k = icerik.questions.length - 1; k > 0; k--) {
          const r = Math.floor(Math.random() * (k + 1));
          [icerik.questions[k], icerik.questions[r]] = [icerik.questions[r], icerik.questions[k]];
        }
        icerik.ai_gorsel_prompts = [
          ...mcIcerik.ai_gorsel_prompts.slice(0, -1),
          ...wyrIcerik.ai_gorsel_prompts.slice(0, -1),
          icerik.background_prompt,
        ];
        console.log(`Karma üretim tamam: ${icerik.questions.length} soru (${mcN} MC + ${wyrN} WYR)`);
      } else if (wyrN > 0) {
        icerik = await icerikUret(konu, wyrN, true);
      } else {
        icerik = await icerikUret(konu, mcN || N_SORU_OVERRIDE, false);
      }
    } else {
      icerik = await icerikUret(konu, N_SORU_OVERRIDE, null);
    }

    // DOGRULAMA: tek Gemini cagrisi, Drive/job islemleriyle PARALEL baslar (uretimi yavaslatmaz).
    // Sadece isaretler; hata olursa uretim devam eder.
    console.log(`🔎 Icerik dogrulama basladi (${icerik.questions.length} soru)...`);
    const dogrulamaSoz = icerikDogrula(konu, icerik.questions, [GEMINI_API_KEY, GEMINI_API_KEY_2])
      .catch(e => ({ kayitlar: icerik.questions.map(() => null), hata: e.message }));

    const safeTitle = konu.substring(0, 50).replace(/[^a-zA-Z0-9 ]/g, "");
    const tarihForFolder = TARIH || new Date().toISOString().split("T")[0].replace(/-/g, "");
    const klasorAdi = `${tarihForFolder}-${FORMAT}-${safeTitle}`;
    
    console.log(`Drive klasörü açılıyor: ${klasorAdi}`);
    const anaKlasor = await driveKlasorAc(klasorAdi);
    await driveKlasorAc("01-gorseller", anaKlasor.id);
    await driveKlasorAc("02-ses", anaKlasor.id);
    await driveKlasorAc("05-thumbnail", anaKlasor.id);
    
    await jobOlustur({
      job_id: JOB_ID,
      tarih: TARIH,
      index: INDEX,
      chat_id: CHAT_ID,
      konu: konu,
      is_test_mode: IS_TEST_MODE,
      baslik: icerik.baslik,
      thumbnail_baslik: icerik.thumbnail_title || "",
      thumbnail_question: icerik.thumbnail_question || "",
      thumbnail_options_visual: JSON.stringify(icerik.thumbnail_options_visual || []),
      thumbnail_optionlar: JSON.stringify(icerik.thumbnail_optionlar || []),
      thumbnail_obje_1: (icerik.thumbnail_optionlar || [])[0] || icerik.thumbnail_obje_1 || "",
      thumbnail_obje_2: (icerik.thumbnail_optionlar || [])[1] || icerik.thumbnail_obje_2 || "",
      thumbnail_prompt: icerik.thumbnail_prompt,
      senaryo: icerik.senaryo,
      tts_telaffuz: icerik.tts_telaffuz,
      aciklama: icerik.aciklama,
      ai_gorsel_prompts: icerik.ai_gorsel_prompts,
      ai_klip_prompts: [],
      pexels_anahtar_kelimeler: [],
      drive_folder_id: anaKlasor.id,
      klip_klasor_id: "",
      muzik_mood: icerik.muzik_mood,
    });
    
    const dogrulama = await dogrulamaSoz;
    dogrulamaUygula(icerik.questions, dogrulama.kayitlar);
    const dogrulamaSatiri = dogrulamaOzetSatiri(icerik.questions, dogrulama.hata);
    console.log(`🔎 ${dogrulamaSatiri}`);
    icerik.questions.forEach((q, i) => {
      if (q.dogrulama?.durum === "supheli") console.log(`   ⚠ Soru ${i + 1} [${q.dogrulama.kontroller.join(",")}]: ${q.dogrulama.gerekce}`);
    });

    // questions.json'a da ekle (07-video-montaj da görsel için kullanır)
    const tmpDir = "/tmp/quiz-data";
    fs.mkdirSync(tmpDir, { recursive: true });
    const questionsPath = path.join(tmpDir, "questions.json");
    fs.writeFileSync(questionsPath, JSON.stringify({
      format: FORMAT,
      konu: konu,
      baslik: icerik.baslik,
      video_baslik: icerik.video_baslik || icerik.baslik || "",
      thumbnail_title: icerik.thumbnail_title || "",
      thumbnail_question: icerik.thumbnail_question || "",
      thumbnail_highlights: icerik.thumbnail_highlights || [],
      thumbnail_options_visual: icerik.thumbnail_options_visual || [],
      thumbnail_optionlar: icerik.thumbnail_optionlar || [],
      // Bu 4 alan Gemini tarafindan uretilip yukarida DOGRULANIYOR ama questions.json'a
      // yazilmiyordu -> 02.5 payload'i bos kaliyor, onay formlari bos gorunuyor ve
      // SEGMENT 2 (konu duyurusu) + kapanis duyurusu metinsiz kaldigi icin
      // 03-seslendirme o segmentleri hic uretmiyordu.
      ekran_basligi: icerik.ekran_basligi || "",
      intro_title: icerik.intro_title || "",
      konu_duyuru_audio_text: icerik.konu_duyuru_audio_text || "",
      outro_audio_text: icerik.outro_audio_text || "",
      background_prompt: icerik.background_prompt || "",
      topic_emojis: icerik.topic_emojis || [],
      is_test_mode: IS_TEST_MODE,
      skip_intro: !INCLUDE_INTRO,
      skip_outro: !INCLUDE_OUTRO,
      questions: icerik.questions,
    }, null, 2));
    
    console.log(`questions.json yazıldı: ${questionsPath}`);
    
    // 02-ses alt klasörünü bul ve oraya yükle
    const { driveAltKlasorBul } = await import("./lib/google.js");
    const sesKlasor = await driveAltKlasorBul("02-ses", anaKlasor.id);
    if (sesKlasor.length === 0) {
      throw new Error("02-ses klasörü oluşturulamadı");
    }
    
    await driveDosyaYukle(
      { filename: "questions.json", filepath: questionsPath },
      sesKlasor[0].id,
      "application/json"
    );
    
    console.log(`✓ questions.json '02-ses' klasörüne yüklendi`);
    
    fs.rmSync(tmpDir, { recursive: true, force: true });
    
    await telegram(
      CHAT_ID,
      `📝 *Quiz ready!*\n\n` +
      `📌 ${icerik.baslik}\n` +
      `📺 ${FORMAT}\n` +
      `❓ ${icerik.questions.length} questions (2 audio per question)\n` +
      `🔎 ${dogrulamaSatiri}\n` +
      `🦊 Mascot: Jess the Fox\n\n` +
      `📂 [Drive folder](${anaKlasor.link})\n\n` +
      `⏳ İçerik onay aşamasına geçiliyor...`
    );

    // 01.5-icerik-onay workflow'u YAML step'i tarafından tetiklenecek (bu scriptten değil)
    console.log("✅ İçerik üretimi tamam. 01.5-icerik-onay workflow YAML'dan tetiklenecek.");
    process.exit(0);
    
  } catch (error) {
    console.error("HATA:", error.message);
    console.error(error.stack);
    await telegram(CHAT_ID, `❌ *01-İçerik error:* ${error.message.substring(0, 500)}`);
    process.exit(1);
  }
}

main();
