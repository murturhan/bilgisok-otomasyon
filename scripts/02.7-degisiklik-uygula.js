// REV 028/28ARA26 - ses metni shared/ses-metni.js ortak fonksiyonundan; Kaydet ile degisen segmentler (ses_bekleyen) yeniden seslendirilir
// REV 027/27ARA26 - Drive'daki video-NN dosyasi (pc-comfy-video.js) soruya kendiliginden baglanir
// REV 026/26ARA26 - Shorts cevap sesi fun fact yerine kisa cevap (lib/kisa-cevap.js); long aynen
// REV 025/18EKI26 - video raporu: form yukleme hatalari + taninmayan video degeri + video slot sayisi Telegram mesajina
// REV 024/17EKI26 - custom_*_video artik hazir Drive URL olarak gelebiliyor (onay 2 anlik yukleme), base64 yolu korundu
// REV 023/19SEP26 - stage=3 gorsel yonetimi: secici FLUX regen (slot bazli) + ortak ses/gorsel ozeti
/**
 * 02.7-degisiklik-uygula.js
 * 
 * Onay formundan submit gelince Worker'ın tetiklediği workflow.
 * 
 * approval_level değerine göre:
 *   regen_only  → görsel/text güncellemeleri uygula, sonra TEKRAR 02.5'i tetikle (yeni onay turu)
 *   render_only → görsel/text güncellemeleri uygula, sonra 07-video-montaj'ı tetikle (TTS atla)
 *   full        → görsel/text güncellemeleri uygula, sonra 03-seslendirme'yi tetikle (sonra 07 zaten otomatik)
 */

import fs from "fs";
import { Readable } from "stream";
import { google } from "googleapis";
import {
  jobOku,
  jobGuncelle,
  driveAltKlasorBul,
  driveDosyaYukle,
  getServiceAccountAuth,
  getOAuthClient,
} from "./lib/google.js";
import { fluxRotationCagri } from "./lib/cloudflare.js";
import { telegram, telegramHata } from "./lib/telegram.js";
import { kisaCevap } from "./lib/kisa-cevap.js";
import { sesMetinleriKur } from "../shared/ses-metni.js";
import { GORSEL_STILLERI, DEFAULT_STIL } from "./lib/gorsel-stilleri.js";

function cleanGorselPrompt(p) {
  if (!p) return "";
  p = p.replace(/jess\s*(the\s*)?fox|jess\s*karakteri?|fox\s*character|fox\s*mascot|the\s*fox\s*mascot|cartoon\s+fox|a\s+fox\s+wearing|a\s+fox\s+holding|a\s+fox\s+presenting|fox\s+holding|fox\s+presenting/gi, "");
  p = p.replace(/\(\s*\)/g, "");
  p = p.replace(/watercolor\s+painting(?:\s+style)?|pencil\s+sketch(?:\s+style)?|(?:pixar|cartoon|anime|watercolor|pencil\s*sketch|realistic)[\s-]*(?:3d\s+)?(?:animation\s+)?style|pixar\s*3d|photorealistic|3d\s+animation|stylized|\bcartoon\b|\bfriendly\b|\bcute\b|\badorable\b|\billustration\b|\brendered\b|\billustrated\b|\banimated\b|\bwhimsical\b|\bcharming\b|\bdelightful\b/gi, "");
  return p.replace(/,\s*,+/g, ",").replace(/^\s*,\s*/, "").replace(/\s*,\s*$/, "").replace(/\s{2,}/g, " ").trim();
}

const {
  JOB_ID,
  APPROVAL_LEVEL,
  STAGE,
  STAGE1_ACTION,
  WORKER_URL: WORKER_URL_RAW,
  GITHUB_TOKEN,
  GITHUB_REPO_OWNER,
  GITHUB_REPO_NAME,
  GDRIVE_FOLDER_ID,
  VIDEO_BASLIK,
  EKRAN_BASLIGI,
  JESS_KONU_DUYURU,
  JESS_OUTRO,
  SON_ONAY_METINLERI,
  SES_YENIDEN_URET,
} = process.env;

const WORKER_URL = (WORKER_URL_RAW || "").replace(/\/+$/, "");
const APPROVAL = APPROVAL_LEVEL || "full"; // default (stage=2)
const IS_STAGE1 = STAGE === "1";
const IS_STAGE3 = STAGE === "3";   // SON ONAY FORMU (render sonrasi ses + gorsel yonetimi)
const GORSEL_YENIDEN_URET = process.env.GORSEL_YENIDEN_URET || "[]";  // stage=3: [{slot,soru_idx,slot_key,prompt}]
const GORSEL_YUKLENEN = process.env.GORSEL_YUKLENEN || "[]";          // stage=3: elle yuklenen slotlar (bilgi amacli)

/**
 * Drive klasöründen belirli pattern'e uyan dosyaları sil.
 * OAuth ile yapılır çünkü dosyaların sahibi OAuth kullanıcısı (driveDosyaYukle OAuth kullanır).
 */
async function driveDosyaSil(klasorId, pattern) {
  const drive = google.drive({ version: "v3", auth: getOAuthClient() });
  let pageToken = undefined;
  const silinen = [];
  do {
    const res = await drive.files.list({
      q: `'${klasorId}' in parents and trashed=false`,
      fields: "nextPageToken, files(id, name)",
      pageSize: 1000,
      pageToken,
    });
    for (const f of res.data.files || []) {
      if (pattern.test(f.name)) {
        await drive.files.delete({ fileId: f.id });
        silinen.push(f.name);
      }
    }
    pageToken = res.data.nextPageToken;
  } while (pageToken);
  return silinen;
}

/**
 * Regen edilen bir slot'u Drive'a yaz. Dosya adı deterministik: "gorsel-NN.jpg".
 * ESKİ DOSYA ANCAK YENİSİ GELDİĞİNDE SİLİNİR — FLUX başarısız olursa mevcut görsel
 * korunur (önceden önden siliniyordu ve başarısız regen slot'u boş bırakıyordu).
 * Her görsel için tek satır log basar. Drive hatasında false döner (sayaç artmaz).
 */
/**
 * Slot numarasindan questions.json'daki prompt alanini bulur.
 * Slot semasi (02-gorsel-uret ile AYNI): soru i -> 2i+1 / 2i+2, arka plan -> 2N+1.
 * Donen: { oku(), yaz(v), etiket } veya null (bilinmeyen slot).
 */
function slotPromptCoz(questionsData, slot) {
  const questions = questionsData.questions || [];
  const N = questions.length;
  if (slot === 2 * N + 1) {
    return {
      etiket: "arka plan",
      oku: () => questionsData.background_prompt || "",
      yaz: (v) => { questionsData.background_prompt = v; },
    };
  }
  const tekil = slot % 2 === 1;                     // tek slot = soru gorseli
  const qi = tekil ? (slot - 1) / 2 : slot / 2 - 1;
  const q = questions[qi];
  if (!q) return null;
  const wyr = q.question_type === "would_you_rather";
  if (tekil) {
    if (wyr) return {
      etiket: `soru ${qi + 1} gorunur secenek`,
      oku: () => q.visible_option?.image_prompt || "",
      yaz: (v) => { q.visible_option = { ...(q.visible_option || {}), image_prompt: v }; },
    };
    return {
      etiket: `soru ${qi + 1} gorseli`,
      oku: () => q.image_prompt || "",
      yaz: (v) => { q.image_prompt = v; },
    };
  }
  if (wyr) return {
    etiket: `soru ${qi + 1} surpriz`,
    oku: () => q.surprise_option?.surprise_image_prompt || "",
    yaz: (v) => { q.surprise_option = { ...(q.surprise_option || {}), surprise_image_prompt: v }; },
  };
  return {
    etiket: `soru ${qi + 1} fun fact`,
    oku: () => q.fun_fact_image_prompt || "",
    yaz: (v) => { q.fun_fact_image_prompt = v; },
  };
}

async function regenSlotYaz(gorselKlasorId, slot, buffer, sira, toplamSira, tip) {
  const slotStr = String(slot).padStart(2, "0");
  const filename = `gorsel-${slotStr}.jpg`;
  const filepath = `/tmp/${filename}`;
  const etiket = `${tip} regen ${sira}/${toplamSira} (slot ${slotStr})`;
  fs.writeFileSync(filepath, buffer);
  try {
    await driveDosyaSil(gorselKlasorId, new RegExp(`^gorsel-${slotStr}[-.]`));
    await driveDosyaYukle({ filename, filepath }, gorselKlasorId, "image/jpeg");
    console.log(`${etiket}: FLUX ok -> Drive ok -> ${filename}`);
    return true;
  } catch (e) {
    console.error(`${etiket}: FLUX ok -> Drive HATA (${e.message}) -> ${filename}`);
    return false;
  } finally {
    try { fs.unlinkSync(filepath); } catch (e) {}
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// SES SEGMENTİ YENİDEN-ÜRETİM LİSTESİ — TEK KOD YOLU
// Onay 2 (stage-2) ve Onay 3 (stage-3) AYNI fonksiyonları kullanır.
//
// 19EYL26 HATA: stage-2 listeyi SADECE Jess metinlerine bakarak kuruyordu
// (konuDuyuruDegisti || jessOutroDegisti). Soru metni değiştiğinde o segment
// listeye GİRMİYORDU; 03-seslendirme seçici modda çalışıp soru seslerini
// Drive'daki ESKİ mp3'ten alıyordu → kullanıcının düzenlemesi yok sayılıyordu.
// Onay 3 doğru çalışıyordu çünkü listeyi key bazında kuruyordu.
// ═══════════════════════════════════════════════════════════════════════════

/** Metni karşılaştırma için normalize et (boşluk farkı değişiklik sayılmasın). */
function sesMetniNormalize(t) {
  return String(t || "").replace(/\s+/g, " ").trim();
}

/**
 * questions.json'dan "segment key -> seslendirilecek metin" haritası çıkarır.
 * Segment anahtarları 03-seslendirme-uret.js ile BİREBİR aynı olmalı:
 *   topic-announce / outro-announce / qNN-question / qNN-answer / qNN-reveal
 * NOT: intro-announce SABİTTİR (shared/jess-intro.js), haritaya girmez.
 */
function sesMetinHaritasi(questionsData) {
  const harita = {};
  harita["topic-announce"] = sesMetniNormalize(questionsData.konu_duyuru_audio_text);
  harita["outro-announce"] = sesMetniNormalize(questionsData.outro_audio_text);
  (questionsData.questions || []).forEach((q, i) => {
    const idx = String(i + 1).padStart(2, "0");
    harita[`q${idx}-question`] = sesMetniNormalize(q.question_audio_text);
    if (q.question_type === "would_you_rather") {
      harita[`q${idx}-reveal`] = sesMetniNormalize(q.reveal_audio_text || q.jess_reaction);
    } else {
      harita[`q${idx}-answer`] = sesMetniNormalize(q.answer_audio_text);
    }
  });
  return harita;
}

/**
 * Eski/yeni metin haritalarını karşılaştırıp yeniden seslendirilecek
 * segment listesini döndürür.
 *
 * @param {Object} eskiHarita  değişiklik ÖNCESİ sesMetinHaritasi()
 * @param {Object} yeniHarita  değişiklik SONRASI sesMetinHaritasi()
 * @param {string[]} zorunlu   kullanıcının elle "yeniden üret" işaretlediği key'ler
 * @returns {string[]} segment key listesi (soru sırasına göre)
 */
function sesYenidenUretListesiKur(eskiHarita, yeniHarita, zorunlu = []) {
  const set = new Set();
  for (const key of Object.keys(yeniHarita)) {
    if (key === "intro-announce") continue;                 // SABİT
    if (sesMetniNormalize(eskiHarita[key]) !== sesMetniNormalize(yeniHarita[key])) set.add(key);
  }
  for (const key of zorunlu || []) {
    if (key && key !== "intro-announce") set.add(key);       // elle işaretlenen
  }
  // Okunabilir sıra: konu duyurusu → sorular → kapanış
  const sira = (k) => (k === "topic-announce" ? 0 : k === "outro-announce" ? 2 : 1);
  return [...set].sort((a, b) => sira(a) - sira(b) || a.localeCompare(b));
}

/** Segment key'i insan okunur ada çevir: "q03-answer" -> "soru 3 cevap" */
function segmentAdi(key) {
  if (key === "topic-announce") return "konu duyurusu";
  if (key === "outro-announce") return "kapanis";
  if (key === "intro-announce") return "giris";
  const m = String(key).match(/^q(\d+)-(question|answer|reveal)$/);
  if (!m) return key;
  const tip = m[2] === "question" ? "soru" : m[2] === "reveal" ? "surpriz acilis" : "cevap";
  return `soru ${parseInt(m[1], 10)} ${tip}`;
}

/**
 * Görsel 1-indexed slot (örn 1 = soru1, 2 = fact1, ...)
 */
function slotForQuestion(qIdx, type) {
  // qIdx 0-based
  // type: "question" → 2*qIdx+1, "fact" → 2*qIdx+2
  return type === "question" ? 2 * qIdx + 1 : 2 * qIdx + 2;
}

/**
 * Base64 data URL → Buffer
 */
function base64ToBuffer(dataUrl) {
  // "data:image/jpeg;base64,XXXX" formatından sadece XXXX al
  const match = String(dataUrl || "").match(/^data:image\/(\w+);base64,(.+)$/);
  if (!match) return null;
  return { ext: match[1] === "jpeg" ? "jpg" : match[1], buffer: Buffer.from(match[2], "base64") };
}

/**
 * Base64 video data URL → Buffer
 */
function base64ToVideoBuffer(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(video\/[\w+.-]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1]; // "video/mp4", "video/quicktime", "video/webm"
  let ext = mime.split("/")[1];
  if (ext === "quicktime") ext = "mov";
  return { ext, mime, buffer: Buffer.from(match[2], "base64") };
}

/**
 * Onay 2 artik videoyu /api/upload-medya ile ONCEDEN Drive'a yukluyor ve
 * edit'e sadece URL koyuyor (base64 degil). URL ise aynen kullan, degilse null.
 */
function hazirVideoUrl(v) {
  const s = String(v || "").trim();
  return /^https?:\/\//i.test(s) ? s : null;
}

/**
 * Drive'a video yükle, public yap, download URL dön
 */
async function driveVideoYukle(slot, decoded, gorselKlasorId) {
  const slotStr = String(slot).padStart(2, "0");
  const filename = `video-${slotStr}-${Date.now()}.${decoded.ext}`;
  const filepath = `/tmp/${filename}`;
  fs.writeFileSync(filepath, decoded.buffer);
  try {
    const uploaded = await driveDosyaYukle({ filename, filepath }, gorselKlasorId, decoded.mime);
    // Public yap
    const driveOAuth = google.drive({ version: "v3", auth: getOAuthClient() });
    try {
      await driveOAuth.permissions.create({
        fileId: uploaded.drive_id,
        requestBody: { role: "reader", type: "anyone" },
        fields: "id",
      });
    } catch (e) {
      if (!String(e.message || "").includes("already exists")) {
        console.warn(`Video permission hata: ${e.message}`);
      }
    }
    return `https://drive.google.com/uc?export=download&id=${uploaded.drive_id}`;
  } finally {
    try { fs.unlinkSync(filepath); } catch (e) {}
  }
}

/**
 * Drive'da duran video-NN dosyalarini sorulara bagla (pc-comfy-video.js sadece yukler, URL yazmaz).
 * Slot basina EN YENI video. Baglanmayan durumlar:
 *   - slotun gorseli videodan yeni: kullanici slotu bilerek gorsele cevirmis
 *   - bu turda o slot icin gorsel yeniden uretimi / yukleme istenmis
 * Doner: baglanan slot etiketleri.
 */
async function videolariBagla(questions, edits, gorselKlasorId) {
  const drive = google.drive({ version: "v3", auth: getOAuthClient() });
  const res = await drive.files.list({
    q: `'${gorselKlasorId}' in parents and trashed=false`,
    fields: "files(id, name, createdTime)",
    pageSize: 1000,
  });
  const enYeni = { video: {}, gorsel: {} };
  for (const f of res.data.files || []) {
    const m = String(f.name || "").match(/^(video|gorsel)-(\d+)[-.]/);
    if (!m) continue;
    const slot = parseInt(m[2], 10), zaman = Date.parse(f.createdTime) || 0;
    if (!enYeni[m[1]][slot] || zaman > enYeni[m[1]][slot].zaman) enYeni[m[1]][slot] = { id: f.id, name: f.name, zaman };
  }
  const baglanan = [];
  questions.forEach((q, i) => {
    const wyr = q.question_type === "would_you_rather";
    const e = edits[i] || {};
    for (const tip of ["question", "fact"]) {
      const slot = slotForQuestion(i, tip);
      const v = enYeni.video[slot];
      if (!v) continue;
      const gorselIstendi = tip === "question"
        ? (wyr ? e.custom_visible_image || e.regen_visible_image : e.custom_question_image || e.regen_question_image)
        : (wyr ? e.custom_surprise_image || e.regen_surprise_image : e.custom_fact_image || e.regen_fact_image);
      if (gorselIstendi || (enYeni.gorsel[slot]?.zaman || 0) > v.zaman) {
        console.log(`Video baglanmadi (slot ${slot} gorsele cevrilmis): ${v.name}`);
        continue;
      }
      const hedef = !wyr ? q : tip === "question" ? (q.visible_option ||= {}) : (q.surprise_option ||= {});
      const alan = !wyr ? (tip === "question" ? "question_video_url" : "fun_fact_video_url") : (tip === "question" ? "video_url" : "surprise_video_url");
      if (String(hedef[alan] || "").includes(v.id)) continue; // zaten bagli
      hedef[alan] = `https://drive.google.com/uc?export=download&confirm=t&id=${v.id}`;
      baglanan.push(`soru ${i + 1} ${tip === "question" ? "soru" : "fact"}`);
      console.log(`Video baglandi: ${v.name} -> soru ${i + 1} (${alan})`);
    }
  });
  return baglanan;
}

/**
 * Silinen soruların Drive görsellerini silinen-medya/<JOB_ID>/ klasörüne kopyala.
 */
async function yedekSilinenleri(silinenIndices, gorselKlasorId) {
  if (!silinenIndices?.length) return;
  if (!gorselKlasorId) { console.log("yedekSilinenleri: gorselKlasorId yok (stage=1), atlanıyor"); return; }
  if (!GDRIVE_FOLDER_ID) { console.warn("GDRIVE_FOLDER_ID yok, silinen görsel yedekleme atlandı"); return; }
  const driveOAuth = google.drive({ version: "v3", auth: getOAuthClient() });
  try {
    // silinen-medya klasörünü bul/oluştur
    let smId;
    const smRes = await driveOAuth.files.list({
      q: `'${GDRIVE_FOLDER_ID}' in parents and name='silinen-medya' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      fields: "files(id)", pageSize: 1,
    });
    if (smRes.data.files?.length) {
      smId = smRes.data.files[0].id;
    } else {
      const c = await driveOAuth.files.create({ requestBody: { name: "silinen-medya", mimeType: "application/vnd.google-apps.folder", parents: [GDRIVE_FOLDER_ID] }, fields: "id" });
      smId = c.data.id;
    }
    // <JOB_ID> alt klasörü
    let backupId;
    const jbRes = await driveOAuth.files.list({
      q: `'${smId}' in parents and name='${JOB_ID}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      fields: "files(id)", pageSize: 1,
    });
    if (jbRes.data.files?.length) {
      backupId = jbRes.data.files[0].id;
    } else {
      const c = await driveOAuth.files.create({ requestBody: { name: JOB_ID, mimeType: "application/vnd.google-apps.folder", parents: [smId] }, fields: "id" });
      backupId = c.data.id;
    }
    // Her silinen soru için gorsel-NN dosyalarını kopyala
    for (const idx of silinenIndices) {
      const slotNums = [2 * idx + 1, 2 * idx + 2];
      for (const slotNum of slotNums) {
        const slotStr = String(slotNum).padStart(2, "0");
        try {
          const filesRes = await driveOAuth.files.list({
            // 'contains' geniş tarar; hem "gorsel-NN.jpg" hem legacy "gorsel-NN-<ts>.jpg" gelsin
            q: `'${gorselKlasorId}' in parents and name contains 'gorsel-${slotStr}' and trashed=false`,
            fields: "files(id, name)", pageSize: 10,
          });
          const slotRe = new RegExp(`^gorsel-${slotStr}[-.]`);
          for (const f of (filesRes.data.files || []).filter(f => slotRe.test(String(f.name || "")))) {
            await driveOAuth.files.copy({ fileId: f.id, requestBody: { name: f.name, parents: [backupId] }, fields: "id" });
            console.log(`  Yedeklendi: ${f.name} → silinen-medya/${JOB_ID}/`);
          }
        } catch (e) {
          console.warn(`  Görsel yedeklenemedi (slot ${slotNum}): ${e.message}`);
        }
      }
    }
    console.log(`✓ Silinen ${silinenIndices.length} sorunun görselleri yedeklendi.`);
  } catch (e) {
    console.warn(`yedekSilinenleri hata (devam): ${e.message}`);
  }
}

async function main() {
  try {
    console.log(`Job: ${JOB_ID}, Approval: ${APPROVAL}, Stage: ${STAGE || "2"}`);
    
    if (!WORKER_URL) throw new Error("WORKER_URL eksik");
    if (!GITHUB_TOKEN) throw new Error("GITHUB_TOKEN eksik");
    
    // 1. Worker'dan edits çek
    console.log("Worker'dan edits cekiliyor...");
    const editsRes = await fetch(`${WORKER_URL}/api/edits/${JOB_ID}`);
    if (!editsRes.ok) throw new Error(`Edits cekme hatasi: ${editsRes.status}`);
    const edits = await editsRes.json();
    
    // 2. Sheets job
    const job = await jobOku(JOB_ID);
    await jobGuncelle(JOB_ID, { onay_status: `applying:${APPROVAL}` });
    
    if (!job.drive_folder_id) throw new Error("drive_folder_id yok");
    
    // 3. questions.json'u Drive'dan oku
    console.log("questions.json Drive'dan okunuyor...");
    const drive = google.drive({ version: "v3", auth: getServiceAccountAuth() });
    const driveWrite = google.drive({ version: "v3", auth: getOAuthClient() });
    
    let questionsData = null;
    let questionsFileId = null;
    
    // 02-ses içinde ara
    const sesRes = await drive.files.list({
      q: `'${job.drive_folder_id}' in parents and name='02-ses' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      fields: "files(id, name)",
      pageSize: 1,
    });
    if (sesRes.data.files?.length) {
      const sesId = sesRes.data.files[0].id;
      const jr = await drive.files.list({
        q: `'${sesId}' in parents and name='questions.json' and trashed=false`,
        fields: "files(id, name)",
        pageSize: 1,
      });
      if (jr.data.files?.length) {
        questionsFileId = jr.data.files[0].id;
        const r = await drive.files.get({ fileId: questionsFileId, alt: "media" }, { responseType: "text" });
        questionsData = typeof r.data === "string" ? JSON.parse(r.data) : r.data;
        console.log("questions.json 02-ses'ten okundu");
      }
    }
    
    // Ana klasörde ara
    if (!questionsData) {
      const ar = await drive.files.list({
        q: `'${job.drive_folder_id}' in parents and name='questions.json' and trashed=false`,
        fields: "files(id, name)",
        pageSize: 1,
      });
      if (ar.data.files?.length) {
        questionsFileId = ar.data.files[0].id;
        const r = await drive.files.get({ fileId: questionsFileId, alt: "media" }, { responseType: "text" });
        questionsData = typeof r.data === "string" ? JSON.parse(r.data) : r.data;
        console.log("questions.json ana klasorden okundu");
      }
    }
    
    if (!questionsData) throw new Error("questions.json bulunamadi");

    // DEĞİŞİKLİK ÖNCESİ ses metinleri — stage-2 ve stage-3 bunu referans alır.
    // Hangi segmentin yeniden seslendirileceği bununla karşılaştırılarak bulunur.
    const sesMetinleriOnce = sesMetinHaritasi(questionsData);

    // 4. 01-gorseller klasör id — stage=1'de görsel henüz yok, klasör bulunmayabilir
    let gorselKlasorId = null;
    if (!IS_STAGE1 && !IS_STAGE3) {
      const altKlasorler = await driveAltKlasorBul("01-gorseller", job.drive_folder_id);
      if (altKlasorler.length === 0) throw new Error("01-gorseller klasoru yok");
      gorselKlasorId = altKlasorler[0].id;
    }

    // ── STAGE=3 BLOCK (son onay: ses segmenti yonetimi) ─────────────────────
    // SADECE ses metinleri + hangi segmentin yeniden uretilecegi. Gorsel/soru
    // duzenleme YOK (o isler stage=1 ve stage-2 formlarinda).
    if (IS_STAGE3) {
      const metinler = (() => {
        try { return JSON.parse(SON_ONAY_METINLERI || "{}") || {}; } catch (e) { return {}; }
      })();
      // Kullanıcının formda elle "YENİDEN ÜRET" işaretlediği segmentler
      const elleIsaretli = (() => {
        try { const a = JSON.parse(SES_YENIDEN_URET || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
      })();

      console.log(`Stage=3 (son onay): ${Object.keys(metinler).length} metin, ${elleIsaretli.length} segment elle isaretlendi`);

      // Segment key -> questions.json alani
      const questions = questionsData.questions || [];
      let yazilan = 0;
      for (const [key, ham] of Object.entries(metinler)) {
        // BOS gelirse mevcut degeri KORU (guvenlik kilidi)
        const metin = String(ham || "").replace(/\s+/g, " ").trim();
        if (!metin) { console.log(`  ${key}: BOS geldi -> mevcut deger KORUNDU`); continue; }

        if (key === "topic-announce") {
          if (questionsData.konu_duyuru_audio_text !== metin) yazilan++;
          questionsData.konu_duyuru_audio_text = metin;
        } else if (key === "outro-announce") {
          if (questionsData.outro_audio_text !== metin) yazilan++;
          questionsData.outro_audio_text = metin;
        } else if (key === "intro-announce") {
          console.log("  intro-announce: SABIT segment -> yok sayildi");
        } else {
          const m = key.match(/^q(\d+)-(question|answer|reveal)$/);
          if (!m) { console.warn(`  ? Bilinmeyen segment key: ${key}`); continue; }
          const qi = parseInt(m[1], 10) - 1;
          const q = questions[qi];
          if (!q) { console.warn(`  ? Soru ${qi + 1} yok, ${key} atlandi`); continue; }
          const alan = m[2] === "question" ? "question_audio_text"
                     : m[2] === "reveal" ? "reveal_audio_text"
                     : "answer_audio_text";
          if (q[alan] !== metin) yazilan++;
          q[alan] = metin;
        }
      }
      questionsData.questions = questions;

      // ORTAK YARDIMCI: metni değişen segmentler + elle işaretlenenler
      // (stage-2 ile AYNI fonksiyon — tek kod yolu)
      const yenidenUret = sesYenidenUretListesiKur(
        sesMetinleriOnce,
        sesMetinHaritasi(questionsData),
        [...elleIsaretli, ...(questionsData.ses_bekleyen || [])]
      );
      delete questionsData.ses_bekleyen;

      // 03-seslendirme bu listeyi okuyup SADECE bunlari TTS e gonderecek
      questionsData.ses_yeniden_uret = yenidenUret;
      console.log(`questions.json guncellendi: ${yazilan} metin degisti`);
      console.log(`Ses yenilenecek (${yenidenUret.length}): ${yenidenUret.map(segmentAdi).join(", ") || "(hicbiri)"}`);

      // ── GORSEL YONETIMI (stage=3) ──────────────────────────────────────
      // Kural: SADECE formda "FLUX yeniden uret" isaretlenen slotlar uretilir.
      // Dokunulmayan slot listeye girmez -> liste bos ise 0 FLUX cagrisi.
      // "Kendim yuklerim" secilenler zaten /api/upload-medya ile Drive'a
      // yazildi; burada yapilacak is YOK, sadece raporlanir.
      const gorselIstek = (() => {
        try { const a = JSON.parse(GORSEL_YENIDEN_URET || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
      })();
      const gorselYuklenen = (() => {
        try { const a = JSON.parse(GORSEL_YUKLENEN || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
      })();

      let gorselOk = 0, gorselDriveHata = 0, gorselFluxHata = 0;
      if (gorselIstek.length === 0) {
        console.log(`Gorsel: 0 FLUX cagrisi (isaretlenen slot yok)${gorselYuklenen.length ? `, ${gorselYuklenen.length} slot elle yuklendi` : ""}`);
      } else {
        // 01-gorseller klasorunu SADECE gercekten is varsa coz
        const gKlasor = await driveAltKlasorBul("01-gorseller", job.drive_folder_id);
        if (gKlasor.length === 0) throw new Error("01-gorseller klasoru yok (stage=3 gorsel regen)");
        const gorselKlasorId3 = gKlasor[0].id;

        // Prompt bos gelirse questions.json'daki mevcut prompt kullanilir
        const hedefler = [];
        for (const g of gorselIstek) {
          const slot = parseInt(g?.slot, 10);
          if (!Number.isInteger(slot) || slot < 1) { console.warn(`  ? Gecersiz slot: ${JSON.stringify(g)}`); continue; }
          const coz = slotPromptCoz(questionsData, slot);
          if (!coz) { console.warn(`  ? Slot ${slot} questions.json'da karsiliksiz, atlandi`); continue; }
          const yeniPrompt = String(g?.prompt || "").trim();
          const prompt = yeniPrompt || String(coz.oku() || "").trim();
          if (!prompt) { console.warn(`  ? Slot ${slot} (${coz.etiket}): prompt YOK, atlandi`); continue; }
          if (yeniPrompt && yeniPrompt !== String(coz.oku() || "").trim()) coz.yaz(yeniPrompt);  // prompt kaydi guncellensin
          hedefler.push({ slot, etiket: coz.etiket, prompt: cleanGorselPrompt(prompt) });
        }

        if (hedefler.length === 0) {
          console.log("Gorsel: isaretli slot vardi ama hicbiri uretilebilir degil -> 0 FLUX cagrisi");
        } else {
          console.log(`FLUX (stage=3): ${hedefler.length} gorsel regen -> ${hedefler.map(h => `slot ${h.slot} (${h.etiket})`).join(", ")}`);
          const prompts = hedefler.map(h => h.prompt);
          // flux-1-schnell width/height KABUL ETMIYOR (resmi dokuman: prompt/steps/seed)
          const res = await fluxRotationCagri(prompts, {
            onSuccess: async (idx, buffer) => {
              const h = hedefler[idx];
              const ok = await regenSlotYaz(gorselKlasorId3, h.slot, buffer, idx + 1, prompts.length, h.etiket);
              if (ok) gorselOk++; else gorselDriveHata++;
            },
          });
          gorselFluxHata = (res.hatalar || []).length;
          for (const hata of res.hatalar || []) {
            const h = hedefler[hata.index];
            console.error(`son onay regen slot ${h?.slot} (${h?.etiket}): FLUX HATA (${String(hata.hata).substring(0, 120)}) -> eski gorsel korundu`);
          }
          console.log(`📊 Gorsel ozeti: istenen ${hedefler.length}, Drive ok ${gorselOk}, Drive hata ${gorselDriveHata}, FLUX hata ${gorselFluxHata}`);
        }
      }
      const gorselDegisti = gorselOk + gorselYuklenen.length;

      await driveWrite.files.update({
        fileId: questionsFileId,
        media: { mimeType: "application/json", body: Readable.from(JSON.stringify(questionsData, null, 2)) },
      });
      console.log("questions.json Drive'a yazildi (stage=3)");

      await jobGuncelle(JOB_ID, { onay_status: "completed:stage3" });

      // ORTAK OZET (ses + gorsel birlikte)
      const toplamSegment = questions.length * 2 + 3;
      const toplamSlot = questions.length * 2 + 1;
      const ozet = [
        `Job: ${JOB_ID}`,
        "",
        `SES: ${yenidenUret.length}/${toplamSegment} yeniden uretilecek` + (yenidenUret.length ? ` (${yenidenUret.map(segmentAdi).join(", ")})` : " - hepsi aynen kaliyor"),
        `Degisen metin: ${yazilan}`,
        `GORSEL: ${gorselOk}/${toplamSlot} FLUX ile yenilendi` + (gorselYuklenen.length ? `, ${gorselYuklenen.length} elle yuklendi` : "") + (gorselFluxHata || gorselDriveHata ? ` (HATA: FLUX ${gorselFluxHata}, Drive ${gorselDriveHata})` : ""),
      ].join("\n");

      if (yenidenUret.length === 0 && yazilan === 0 && gorselDegisti === 0) {
        // HIC DEGISIKLIK YOK -> hicbir sey calistirma, uyari ver
        await telegram(job.chat_id,
          `Son onay: HIC DEGISIKLIK YOK.\n\n${ozet}\n\nNe ses ne gorsel degisti - hicbir islem calistirilmadi.`);
        console.log("Degisiklik yok (ses + gorsel) -> workflow tetiklenmedi");
        process.exit(0);
      }

      if (yenidenUret.length === 0) {
        // Ses yenilenmiyor (gorsel degismis olabilir) -> dogrudan render
        await telegram(job.chat_id, `Son onay uygulandi\n\n${ozet}\n\nSes yenilenmiyor, video render ediliyor...`);
        await tetikle("video_montaj", { job_id: JOB_ID, chat_id: job.chat_id });
        console.log("07-video-montaj tetiklendi (ses yeniden uretilmiyor)");
        process.exit(0);
      }

      await telegram(job.chat_id, `Son onay uygulandi\n\n${ozet}\n\nSeslendirme basliyor...`);
      await tetikle("seslendirme_uret", { job_id: JOB_ID, chat_id: job.chat_id });
      console.log("03-seslendirme tetiklendi (secici uretim)");
      process.exit(0);
    }
    // ── END STAGE=3 BLOCK ───────────────────────────────────────────────────

    // ── STAGE=1 BLOCK (içerik onayı) ────────────────────────────────────────
    if (IS_STAGE1) {
      const meta = edits._stage1_meta || {};
      const sorular = edits.sorular || [];
      const silinenIndices = edits.silinen_original_indices || [];
      const videoBaslik = meta.video_baslik || "";
      // Ekran basligi: videoda gorunen KISA baslik (07 topic olarak bunu kullanir).
      // env > _stage1_meta sirasi; ** isaretleri atilir, 40 karakterle sinirlanir.
      const ekranBasligi = String(EKRAN_BASLIGI || meta.ekran_basligi || "").replace(/[*]{2}/g, "").trim().substring(0, 40);
      const action = STAGE1_ACTION || meta.action || "skip_stage2";

      console.log(`Stage=1: ${sorular.length} soru, ${silinenIndices.length} silinen, action=${action}`);

      // a) Video başlığı güncelle (questions.json + Sheet job.baslik — 08-youtube Sheet'ten okur)
      if (videoBaslik && videoBaslik.trim()) {
        questionsData.baslik = videoBaslik.trim();
        await jobGuncelle(JOB_ID, { baslik: videoBaslik.trim() });
        console.log(`Video başlığı güncellendi (stage1, questions.json + Sheet): "${videoBaslik.trim()}"`);
      }

      // a2) Ekran başlığı güncelle (videoda görünen kısa başlık — 07 inputProps.topic)
      if (ekranBasligi) {
        questionsData.ekran_basligi = ekranBasligi;
        console.log(`Ekran başlığı güncellendi (stage1): "${ekranBasligi}"`);
      }

      // b) Silinen soruların Drive görsellerini yedekle
      await yedekSilinenleri(silinenIndices, gorselKlasorId);

      // c) Questions array'i yeni sorularla değiştir (eklenmiş, silinmiş, tip değişmiş dahil)
      questionsData.questions = sorular;
      // SHORTS: onay sayfasi cevap metnini fun fact'li kuruyor, kisa cevaba cevrilir
      if (questionsData.format === "shorts") {
        for (const q of sorular) if (q.question_type !== "would_you_rather") q.answer_audio_text = kisaCevap(q);
      }
      console.log(`questions.json güncellendi: ${sorular.length} soru`);

      // d) Drive'a yaz
      await driveWrite.files.update({
        fileId: questionsFileId,
        media: { mimeType: "application/json", body: Readable.from(JSON.stringify(questionsData, null, 2)) },
      });
      console.log("questions.json Drive'a yazıldı (stage=1)");

      await jobGuncelle(JOB_ID, { onay_status: "completed:stage1" });

      await telegram(
        job.chat_id,
        `✅ *İçerik güncellendi!*\n\n📌 ${videoBaslik || questionsData.baslik}\n❓ ${sorular.length} soru\n\n⏳ ${action === "stage2_flux" ? "FLUX görsel üretimi başlatılıyor..." : "Ses üretimi başlatılıyor..."}`
      );

      // e) Sonraki adımı dispatch et
      if (action === "stage2_flux") {
        await tetikle("gorsel_uret", { job_id: JOB_ID, chat_id: job.chat_id, partial_regen: true, stage: "2" });
        console.log("✅ 02-gorsel-uret (partial_regen) dispatch edildi");
      } else {
        await jobGuncelle(JOB_ID, { gorsel_status: "completed:skipped" });
        console.log("gorsel_status: completed:skipped (stage2 atlandı, 07 kontrolü geçecek)");
        await tetikle("seslendirme_uret", { job_id: JOB_ID, chat_id: job.chat_id, stage: "skipped" });
        console.log("✅ 03-seslendirme-uret dispatch edildi (stage2 atlandı)");
      }

      process.exit(0);
    }
    // ── END STAGE=1 BLOCK ────────────────────────────────────────────────────

    // 5. Her edit için: text uygula, regen mark, custom image upload
    const regenQuestionImages = []; // FLUX ile üretilecek
    const regenFactImages = [];
    let customUploadedCount = 0;

    // VIDEO RAPORU — yukleme basarisizliklari SESSIZ KALMASIN (Telegram'a yazilir).
    // a) formun bildirdigi hatalar (edits._yukleme_hatalari: tarayicida yukleme dustu / kaldirildi)
    // b) 02.7'ye gelen ama kullanilamayan video degerleri (URL de degil, data:video base64 de degil)
    const videoSorunlari = [];
    for (const h of (Array.isArray(edits._yukleme_hatalari) ? edits._yukleme_hatalari : [])) {
      videoSorunlari.push(`soru ${h.soru} ${h.slot || ""} ${h.tip === "video" ? "video" : "gorsel"} yuklenemedi: ${h.sebep || "bilinmeyen"}`.replace(/\s+/g, " "));
    }
    const VIDEO_ALANLARI = { custom_question_video: "soru gorseli", custom_fact_video: "fact gorseli", custom_visible_video: "secenek", custom_surprise_video: "surpriz" };
    for (const [idxStr, edit] of Object.entries(edits)) {
      if (!/^\d+$/.test(idxStr) || !edit) continue;
      for (const [alan, slotAdi] of Object.entries(VIDEO_ALANLARI)) {
        const v = edit[alan];
        if (!v) continue;
        if (!hazirVideoUrl(v) && !base64ToVideoBuffer(v)) {
          videoSorunlari.push(`soru ${parseInt(idxStr) + 1} ${slotAdi} video yuklenemedi: format taninmadi (${String(v).slice(0, 30)}...)`);
        }
      }
    }
    if (videoSorunlari.length) console.warn(`⚠ Video sorunlari:\n  ${videoSorunlari.join("\n  ")}`);
    
    for (const [idxStr, edit] of Object.entries(edits)) {
      // Sadece sayisal anahtarlar soru index'idir. _stage1_meta/sorular/silinen_original_indices/
      // topic_emojis gibi stage-1 veya meta anahtarlari stage-2 soru-edit dongusunde ATLA
      // (parseInt NaN -> questions[NaN] undefined ile sessizce atlaniyordu, simdi acikca atliyoruz)
      if (!/^\d+$/.test(idxStr)) continue;
      const idx = parseInt(idxStr);
      const q = questionsData.questions[idx];
      if (!q) continue;
      
      // Text güncelle
      if (typeof edit.question_text === "string") q.question_text = edit.question_text;
      if (Array.isArray(edit.options) && edit.options.length === 3) q.options = edit.options;
      if (typeof edit.correct_answer === "number") q.correct_answer = edit.correct_answer;
      if (typeof edit.fun_fact === "string") q.fun_fact = edit.fun_fact;
      if (typeof edit.show_image === "boolean") q.show_image = edit.show_image;
      if (typeof edit.image_prompt === "string") q.image_prompt = edit.image_prompt;
      if (typeof edit.fun_fact_image_prompt === "string") q.fun_fact_image_prompt = edit.fun_fact_image_prompt;
      if (Array.isArray(edit.option_flags) && edit.option_flags.length === 3) q.option_flags = edit.option_flags;
      // MC: stili guncelle
      if (typeof edit.regen_question_stili === "string" && edit.regen_question_stili) q.question_image_stili = edit.regen_question_stili;
      if (typeof edit.regen_fact_stili === "string" && edit.regen_fact_stili) q.fact_image_stili = edit.regen_fact_stili;

      // WYR: ayrı alanlar + audio text'i atla
      if (edit.question_type === "would_you_rather") {
        if (edit.visible_option) {
          if (!q.visible_option) q.visible_option = {};
          if (typeof edit.visible_option.label === "string") q.visible_option.label = edit.visible_option.label;
          if (typeof edit.visible_option.image_prompt === "string") q.visible_option.image_prompt = edit.visible_option.image_prompt;
        }
        if (edit.surprise_option) {
          if (!q.surprise_option) q.surprise_option = {};
          if (typeof edit.surprise_option.label === "string") q.surprise_option.label = edit.surprise_option.label;
          if (typeof edit.surprise_option.surprise_outcome === "string") q.surprise_option.surprise_outcome = edit.surprise_option.surprise_outcome;
          if (typeof edit.surprise_option.surprise_image_prompt === "string") q.surprise_option.surprise_image_prompt = edit.surprise_option.surprise_image_prompt;
          if (typeof edit.surprise_option.surprise_is_good === "boolean") q.surprise_option.surprise_is_good = edit.surprise_option.surprise_is_good;
        }
        if (typeof edit.jess_reaction === "string") q.jess_reaction = edit.jess_reaction;
        if (typeof edit.surprise_box_image_url === "string") q.surprise_box_image_url = edit.surprise_box_image_url;

        // ── WYR SES METİNLERİNİ YENİDEN KUR ───────────────────────────────
        // 19EYL26 HATA: bu dal aşağıda `continue` ile çıkıyor ve MC için olan
        // "Audio text yeniden hesapla" bloğuna HİÇ uğramıyordu. Sonuç: onay 2'de
        // WYR sorusunun metni düzenlendiğinde question_audio_text ESKİ kalıyor,
        // Jess eski metni okuyordu. (U2609180754L'de 21. soru WYR'di — kullanıcının
        // "özellikle son soru" gözlemi buradan geliyor.)
        // 01-icerik-uret'teki WYR şablonuyla AYNI biçim kullanılır.
        {
          const gorunen = q.visible_option?.label || "this option";
          q.question_audio_text =
            `Question ${idx + 1}. Would you rather have ${gorunen}, or open this mystery surprise box? ` +
            `You have 10 seconds to decide!`;
          // reveal metni jess_reaction'dan gelir; boşsa surprise_outcome'dan üretilir
          const tepki = sesMetniNormalize(q.jess_reaction);
          if (tepki) {
            q.reveal_audio_text = tepki;
          } else {
            const outcome = q.surprise_option?.surprise_outcome || "a surprise";
            q.reveal_audio_text = q.surprise_option?.surprise_is_good
              ? `And the mystery box reveals... ${outcome}! What a lucky pick!`
              : `Oh no! The mystery box was... ${outcome}! Better luck next time!`;
          }
          console.log(`  WYR soru ${idx + 1}: ses metinleri yeniden kuruldu`);
        }

        // WYR custom VIDEO upload (görsel yerine video)
        if (edit.custom_visible_video && hazirVideoUrl(edit.custom_visible_video)) {
          const videoUrl = hazirVideoUrl(edit.custom_visible_video); // onay 2'de zaten Drive'a yuklendi
          if (!q.visible_option) q.visible_option = {};
          q.visible_option.video_url = videoUrl;
          customUploadedCount++;
          console.log(`WYR visible video (hazir URL): ${videoUrl}`);
        } else if (edit.custom_visible_video) {
          const decoded = base64ToVideoBuffer(edit.custom_visible_video);
          if (decoded) {
            const slot = slotForQuestion(idx, "question");
            const videoUrl = await driveVideoYukle(slot, decoded, gorselKlasorId);
            if (!q.visible_option) q.visible_option = {};
            q.visible_option.video_url = videoUrl;
            customUploadedCount++;
            console.log(`WYR visible video yuklendi: slot ${slot}`);
          }
        }

        if (edit.custom_surprise_video && hazirVideoUrl(edit.custom_surprise_video)) {
          const videoUrl = hazirVideoUrl(edit.custom_surprise_video); // onay 2'de zaten Drive'a yuklendi
          if (!q.surprise_option) q.surprise_option = {};
          q.surprise_option.surprise_video_url = videoUrl;
          customUploadedCount++;
          console.log(`WYR surprise video (hazir URL): ${videoUrl}`);
        } else if (edit.custom_surprise_video) {
          const decoded = base64ToVideoBuffer(edit.custom_surprise_video);
          if (decoded) {
            const slot = slotForQuestion(idx, "fact");
            const videoUrl = await driveVideoYukle(slot, decoded, gorselKlasorId);
            if (!q.surprise_option) q.surprise_option = {};
            q.surprise_option.surprise_video_url = videoUrl;
            customUploadedCount++;
            console.log(`WYR surprise video yuklendi: slot ${slot}`);
          }
        }

        // WYR custom image upload (aynı slotlar: visible=question, surprise=fact)
        // WYR: stili guncelle (kullanici dropdown'dan degistirdiyse)
        if (typeof edit.regen_visible_stili === "string" && edit.regen_visible_stili) {
          if (!q.visible_option) q.visible_option = {};
          q.visible_option.image_stili = edit.regen_visible_stili;
        }
        if (typeof edit.regen_surprise_stili === "string" && edit.regen_surprise_stili) {
          if (!q.surprise_option) q.surprise_option = {};
          q.surprise_option.surprise_image_stili = edit.regen_surprise_stili;
        }

        if (edit.custom_visible_image) {
          const decoded = base64ToBuffer(edit.custom_visible_image);
          if (decoded) {
            const slot = slotForQuestion(idx, "question");
            const slotStr = String(slot).padStart(2, "0");
            await driveDosyaSil(gorselKlasorId, new RegExp(`^gorsel-${slotStr}[-.]`));
            const filename = `gorsel-${slotStr}.${decoded.ext}`; // deterministik ad, timestamp yok
            const filepath = `/tmp/${filename}`;
            fs.writeFileSync(filepath, decoded.buffer);
            try {
              await driveDosyaYukle({ filename, filepath }, gorselKlasorId, `image/${decoded.ext === "jpg" ? "jpeg" : decoded.ext}`);
              customUploadedCount++;
            } finally {
              try { fs.unlinkSync(filepath); } catch (e) {}
            }
          }
        } else if (edit.regen_visible_image) {
          const vStili = q.visible_option?.image_stili || DEFAULT_STIL;
          const vSuffix = GORSEL_STILLERI[vStili]?.promptAppend || "";
          regenQuestionImages.push({ index: idx, prompt: cleanGorselPrompt(q.visible_option?.image_prompt || "") + vSuffix });
        }

        if (edit.custom_surprise_image) {
          const decoded = base64ToBuffer(edit.custom_surprise_image);
          if (decoded) {
            const slot = slotForQuestion(idx, "fact");
            const slotStr = String(slot).padStart(2, "0");
            await driveDosyaSil(gorselKlasorId, new RegExp(`^gorsel-${slotStr}[-.]`));
            const filename = `gorsel-${slotStr}.${decoded.ext}`; // deterministik ad, timestamp yok
            const filepath = `/tmp/${filename}`;
            fs.writeFileSync(filepath, decoded.buffer);
            try {
              await driveDosyaYukle({ filename, filepath }, gorselKlasorId, `image/${decoded.ext === "jpg" ? "jpeg" : decoded.ext}`);
              customUploadedCount++;
            } finally {
              try { fs.unlinkSync(filepath); } catch (e) {}
            }
          }
        } else if (edit.regen_surprise_image) {
          const sStili = q.surprise_option?.surprise_image_stili || DEFAULT_STIL;
          const sSuffix = GORSEL_STILLERI[sStili]?.promptAppend || "";
          regenFactImages.push({ index: idx, prompt: cleanGorselPrompt(q.surprise_option?.surprise_image_prompt || "") + sSuffix });
        }

        continue;
      }

      // Audio text yeniden hesapla (cevap/şıklar değişmiş olabilir)
      Object.assign(q, sesMetinleriKur(q, idx, questionsData.format));
      
      // Custom VIDEO upload (görsel yerine video)
      if (edit.custom_question_video && hazirVideoUrl(edit.custom_question_video)) {
        const videoUrl = hazirVideoUrl(edit.custom_question_video); // onay 2'de zaten Drive'a yuklendi
        q.question_video_url = videoUrl;
        customUploadedCount++;
        console.log(`Custom question video (hazir URL): ${videoUrl}`);
      } else if (edit.custom_question_video) {
        const decoded = base64ToVideoBuffer(edit.custom_question_video);
        if (decoded) {
          const slot = slotForQuestion(idx, "question");
          const videoUrl = await driveVideoYukle(slot, decoded, gorselKlasorId);
          q.question_video_url = videoUrl;
          customUploadedCount++;
          console.log(`Custom question video yuklendi: slot ${slot}`);
        }
      }

      if (edit.custom_fact_video && hazirVideoUrl(edit.custom_fact_video)) {
        const videoUrl = hazirVideoUrl(edit.custom_fact_video); // onay 2'de zaten Drive'a yuklendi
        q.fun_fact_video_url = videoUrl;
        customUploadedCount++;
        console.log(`Custom fact video (hazir URL): ${videoUrl}`);
      } else if (edit.custom_fact_video) {
        const decoded = base64ToVideoBuffer(edit.custom_fact_video);
        if (decoded) {
          const slot = slotForQuestion(idx, "fact");
          const videoUrl = await driveVideoYukle(slot, decoded, gorselKlasorId);
          q.fun_fact_video_url = videoUrl;
          customUploadedCount++;
          console.log(`Custom fact video yuklendi: slot ${slot}`);
        }
      }

      // Custom image upload (öncelikli: FLUX'a gitmeden direkt upload)
      if (edit.custom_question_image) {
        const decoded = base64ToBuffer(edit.custom_question_image);
        if (decoded) {
          const slot = slotForQuestion(idx, "question");
          // Eski dosyayı sil
          const slotStr = String(slot).padStart(2, "0");
          await driveDosyaSil(gorselKlasorId, new RegExp(`^gorsel-${slotStr}[-.]`));
          // Yeni dosyayı yükle
          const filename = `gorsel-${slotStr}.${decoded.ext}`; // deterministik ad, timestamp yok
          const filepath = `/tmp/${filename}`;
          fs.writeFileSync(filepath, decoded.buffer);
          try {
            await driveDosyaYukle({ filename, filepath }, gorselKlasorId, `image/${decoded.ext === "jpg" ? "jpeg" : decoded.ext}`);
            customUploadedCount++;
            console.log(`Custom question image yuklendi: ${filename}`);
          } finally {
            try { fs.unlinkSync(filepath); } catch (e) {}
          }
        }
      } else if (edit.regen_question_image) {
        const qStili = q.question_image_stili || DEFAULT_STIL;
        const qSuffix = GORSEL_STILLERI[qStili]?.promptAppend || "";
        regenQuestionImages.push({ index: idx, prompt: cleanGorselPrompt(q.image_prompt || "") + qSuffix });
      }

      if (edit.custom_fact_image) {
        const decoded = base64ToBuffer(edit.custom_fact_image);
        if (decoded) {
          const slot = slotForQuestion(idx, "fact");
          const slotStr = String(slot).padStart(2, "0");
          await driveDosyaSil(gorselKlasorId, new RegExp(`^gorsel-${slotStr}[-.]`));
          const filename = `gorsel-${slotStr}.${decoded.ext}`; // deterministik ad, timestamp yok
          const filepath = `/tmp/${filename}`;
          fs.writeFileSync(filepath, decoded.buffer);
          try {
            await driveDosyaYukle({ filename, filepath }, gorselKlasorId, `image/${decoded.ext === "jpg" ? "jpeg" : decoded.ext}`);
            customUploadedCount++;
            console.log(`Custom fact image yuklendi: ${filename}`);
          } finally {
            try { fs.unlinkSync(filepath); } catch (e) {}
          }
        }
      } else if (edit.regen_fact_image) {
        const fStili = q.fact_image_stili || DEFAULT_STIL;
        const fSuffix = GORSEL_STILLERI[fStili]?.promptAppend || "";
        regenFactImages.push({ index: idx, prompt: cleanGorselPrompt(q.fun_fact_image_prompt || "") + fSuffix });
      }
    }
    
    // 5a. Drive'daki video-NN dosyalarini sorulara bagla
    try {
      const baglanan = await videolariBagla(questionsData.questions || [], edits, gorselKlasorId);
      console.log(`Video baglama: ${baglanan.length ? baglanan.join(", ") : "yeni baglanan yok"}`);
    } catch (e) {
      console.warn(`Video baglama hatasi (devam): ${e.message}`);
      videoSorunlari.push(`Drive'daki videolar sorulara baglanamadi: ${e.message}`);
    }

    // 5b. topic_emojis güncelle (edits içinde "topic_emojis" anahtarı varsa)
    if (Array.isArray(edits.topic_emojis) && edits.topic_emojis.length > 0) {
      questionsData.topic_emojis = edits.topic_emojis;
      console.log(`topic_emojis güncellendi: ${edits.topic_emojis.join(" ")}`);
    }

    // 5c. Video başlığı güncelle (onay2'den geliyorsa) — questions.json + Sheet job.baslik
    //     08-youtube-upload başlığı Sheet'ten (job.baslik) okur, bu yüzden Sheet de güncellenmeli
    if (VIDEO_BASLIK && VIDEO_BASLIK.trim()) {
      questionsData.baslik = VIDEO_BASLIK.trim();
      await jobGuncelle(JOB_ID, { baslik: VIDEO_BASLIK.trim() });
      console.log(`Video başlığı güncellendi (stage2, questions.json + Sheet): "${VIDEO_BASLIK.trim()}"`);
    }

    // 5d. Ekran başlığı + Jess giriş/kapanış metinleri (onay2'den geliyorsa)
    // Jess metni DEĞİŞTİYSE ilgili ses segmentinin yeniden üretilmesi gerekir —
    // questions.json'a işaret bırakılır, 03-seslendirme bunu okur.
    let ekranBasligiDegisti = false;
    let konuDuyuruDegisti = false;
    let jessOutroDegisti = false;

    if (EKRAN_BASLIGI && EKRAN_BASLIGI.trim()) {
      const eb = String(EKRAN_BASLIGI).replace(/[*]{2}/g, "").trim().substring(0, 40);
      ekranBasligiDegisti = eb !== String(questionsData.ekran_basligi || "").trim();
      questionsData.ekran_basligi = eb;
      console.log(`Ekran başlığı (stage2): "${eb}" [${ekranBasligiDegisti ? "DEĞİŞTİ" : "aynı"}]`);
    }

    // GÜVENLİK KİLİDİ: alan BOŞ geldiyse questions.json'daki mevcut değer KORUNUR,
    // üzerine yazılmaz. Boş metnin sesi üretilemez, sahne sessiz kalırdı.
    const jessMetniUygula = (envDeger, alan, etiket) => {
      const yeni = String(envDeger || "").replace(/\s+/g, " ").trim();
      const eski = String(questionsData[alan] || "").replace(/\s+/g, " ").trim();
      if (!yeni) {
        console.log(
          `${etiket} (stage2): form BOŞ geldi → mevcut değer KORUNDU` +
          (eski ? ` (${eski.split(" ").filter(Boolean).length} kelime): "${eski.substring(0, 90)}"` : " (mevcut da boş)")
        );
        return false;
      }
      const degisti = yeni !== eski;
      questionsData[alan] = yeni;
      console.log(`${etiket} (stage2, ${yeni.split(" ").filter(Boolean).length} kelime): "${yeni.substring(0, 90)}" [${degisti ? "DEĞİŞTİ" : "aynı"}]`);
      return degisti;
    };
    konuDuyuruDegisti = jessMetniUygula(JESS_KONU_DUYURU, "konu_duyuru_audio_text", "SEGMENT 2 Konu duyurusu");
    jessOutroDegisti = jessMetniUygula(JESS_OUTRO, "outro_audio_text", "SEGMENT 3 Jess kapanış");

    // ── 03-seslendirme'nin okuyacağı yeniden-üretim işareti ────────────────
    // ESKİ HALİ BOZUKTU: liste SADECE Jess metinlerine bakılarak kuruluyordu
    // (konuDuyuruDegisti || jessOutroDegisti). Onay 2'de bir SORUNUN metni
    // değiştiğinde o segment listeye girmiyordu; 03 seçici modda çalışıp
    // soru sesini Drive'daki ESKİ mp3'ten alıyordu → düzenleme yok sayılıyordu.
    // ARTIK: onay 3 ile AYNI ortak yardımcı kullanılıyor — metni değişen HER
    // segment (soru sesi, cevap sesi, konu duyurusu, kapanış) listeye girer.
    const sesYenidenUret = sesYenidenUretListesiKur(
      sesMetinleriOnce,
      sesMetinHaritasi(questionsData),
      questionsData.ses_bekleyen
    );
    // ses_bekleyen: metni Drive'a onceden yazilmis (Kaydet) ama henuz seslendirilmemis segmentler.
    // Bu calistirma 03'e gitmiyorsa liste sonraki tura saklanir, yoksa eski mp3 kullanilirdi.
    const sesCalisacak = APPROVAL !== "regen_only" && (APPROVAL !== "render_only" || konuDuyuruDegisti || jessOutroDegisti);
    if (sesCalisacak) delete questionsData.ses_bekleyen;
    else questionsData.ses_bekleyen = sesYenidenUret;
    // İşaret HER ZAMAN yazılır — hiçbir metin değişmediyse BOŞ DİZİ olarak.
    // Alanı SİLMEK 03'ü "tam üretim" moduna sokuyordu: hiçbir şey değişmemişken
    // 44 segmentin tamamı yeniden seslendiriliyordu (kota israfı, doğrulama D).
    // Boş dizi = seçici mod + liste boş → mevcut mp3'ler aynen kullanılır.
    // İLK ÇALIŞTIRMADA Drive'da mp3 olmadığı için 03 zaten hepsini üretir
    // ("AYNEN BIRAK seçiliydi ama Drive'da mp3 yok → mecburen üretiliyor").
    questionsData.ses_yeniden_uret = sesYenidenUret;
    if (sesYenidenUret.length) {
      console.log(`🔁 Ses yenilenecek (${sesYenidenUret.length}): ${sesYenidenUret.map(segmentAdi).join(", ")}`);
    } else {
      console.log("🔁 Hiçbir ses metni değişmedi — mevcut sesler AYNEN kalacak (TTS çağrısı yok)");
    }

    // SEGMENT 1 SABİT: questions.json'da intro_audio_text TUTULMAZ
    // (metin shared/jess-intro.js'te; eski job'lardan kalan alan temizlenir)
    if (questionsData.intro_audio_text !== undefined) {
      delete questionsData.intro_audio_text;
      console.log("SEGMENT 1 Jess selamlama: SABİT alan → questions.json'dan temizlendi");
    }

    // 6. questions.json'u Drive'a geri yaz
    // questions.json'u Drive'a geri yaz (OAuth ile çünkü dosya sahibi OAuth)
    await driveWrite.files.update({
      fileId: questionsFileId,
      media: {
        mimeType: "application/json",
        body: Readable.from(JSON.stringify(questionsData, null, 2)),
      },
    });
    console.log(`questions.json guncellendi (${Object.keys(edits).length} edit, ${customUploadedCount} custom upload)`);
    
    // 7. FLUX regen
    let fluxRegenSayisi = 0;
    
    let regenDriveHata = 0;
    let regenFluxHata = 0;

    if (regenQuestionImages.length > 0) {
      console.log(`FLUX: ${regenQuestionImages.length} soru gorseli regen...`);
      const prompts = regenQuestionImages.map(r => r.prompt);
      // flux-1-schnell width/height KABUL ETMIYOR (resmi dokuman: prompt/steps/seed)
      const res = await fluxRotationCagri(prompts, {
        onSuccess: async (filteredIdx, buffer) => {
          const slot = slotForQuestion(regenQuestionImages[filteredIdx].index, "question");
          const ok = await regenSlotYaz(gorselKlasorId, slot, buffer, filteredIdx + 1, prompts.length, "soru");
          if (ok) fluxRegenSayisi++; else regenDriveHata++;
        },
      });
      regenFluxHata += (res.hatalar || []).length;
      for (const h of res.hatalar || []) {
        const slot = slotForQuestion(regenQuestionImages[h.index].index, "question");
        console.error(`soru regen ${h.index + 1}/${prompts.length} (slot ${String(slot).padStart(2, "0")}): FLUX HATA (${String(h.hata).substring(0, 120)}) -> eski gorsel korundu`);
      }
      console.log(`Soru regen: ${res.sonuclar.length}/${prompts.length} FLUX ok, ${fluxRegenSayisi} Drive ok`);
    }

    if (regenFactImages.length > 0) {
      console.log(`FLUX: ${regenFactImages.length} fact gorseli regen...`);
      const prompts = regenFactImages.map(r => r.prompt);
      // flux-1-schnell width/height KABUL ETMIYOR (resmi dokuman: prompt/steps/seed)
      const res = await fluxRotationCagri(prompts, {
        onSuccess: async (filteredIdx, buffer) => {
          const slot = slotForQuestion(regenFactImages[filteredIdx].index, "fact");
          const ok = await regenSlotYaz(gorselKlasorId, slot, buffer, filteredIdx + 1, prompts.length, "fact");
          if (ok) fluxRegenSayisi++; else regenDriveHata++;
        },
      });
      regenFluxHata += (res.hatalar || []).length;
      for (const h of res.hatalar || []) {
        const slot = slotForQuestion(regenFactImages[h.index].index, "fact");
        console.error(`fact regen ${h.index + 1}/${prompts.length} (slot ${String(slot).padStart(2, "0")}): FLUX HATA (${String(h.hata).substring(0, 120)}) -> eski gorsel korundu`);
      }
      console.log(`Fact regen: ${res.sonuclar.length}/${prompts.length} FLUX ok`);
    }

    const regenIstenen = regenQuestionImages.length + regenFactImages.length;
    if (regenIstenen > 0) {
      console.log(`📊 Regen özeti: istenen ${regenIstenen}, Drive ok ${fluxRegenSayisi}, Drive hata ${regenDriveHata}, FLUX hata ${regenFluxHata}`);
    }
    
    const editCount = Object.keys(edits).length;

    // Video slot ozeti (questions.json'daki SON durum): kac slotta video var
    let videoSlotSayisi = 0;
    for (const q of (questionsData.questions || [])) {
      if (q.question_video_url || q.uploaded_video_url || q.visible_option?.video_url) videoSlotSayisi++;
      if (q.fun_fact_video_url || q.uploaded_fact_video_url || q.surprise_option?.surprise_video_url) videoSlotSayisi++;
    }
    const videoRaporMetni = `\nVideo slot: ${videoSlotSayisi}` +
      (videoSorunlari.length ? `\n⚠ ${videoSorunlari.join("\n⚠ ")}` : "");
    
    await jobGuncelle(JOB_ID, { onay_status: `completed:${APPROVAL}` });
    
    // 8. Approval level'a göre sonraki adım
    if (APPROVAL === "regen_only") {
      // Sadece görsel + text değişiklikleri uygulandı, yeni onay turuna git
      await telegram(
        job.chat_id,
        `Degisiklikler uygulandi\n\nJob: ${JOB_ID}\nEdit: ${editCount} soru\nCustom upload: ${customUploadedCount}${videoRaporMetni}\nFLUX regen: ${fluxRegenSayisi}/${regenIstenen}${regenDriveHata || regenFluxHata ? ` (FLUX hata: ${regenFluxHata}, Drive hata: ${regenDriveHata})` : ""}
Ekran basligi: ${ekranBasligiDegisti ? "degisti" : "ayni"} / Jess selamlama: sabit
Ses yenilendi: ${sesYenidenUret.length ? sesYenidenUret.map(segmentAdi).join(", ") : "hicbiri"}\n\nYeni onay sayfasi hazirlaniyor...`
      );
      // 02.5'i tetikle (yeni link gönderecek)
      await tetikle("onay_tetikle", { job_id: JOB_ID, chat_id: job.chat_id });
      console.log("02.5-onay-tetikle yeniden cagrildi");
    } else if (APPROVAL === "render_only" && !konuDuyuruDegisti && !jessOutroDegisti) {
      // TTS atla, doğrudan 07-video-montaj
      await telegram(
        job.chat_id,
        `Degisiklikler uygulandi\n\nJob: ${JOB_ID}\nEdit: ${editCount} soru\nCustom upload: ${customUploadedCount}${videoRaporMetni}\nFLUX regen: ${fluxRegenSayisi}/${regenIstenen}${regenDriveHata || regenFluxHata ? ` (FLUX hata: ${regenFluxHata}, Drive hata: ${regenDriveHata})` : ""}
Ekran basligi: ${ekranBasligiDegisti ? "degisti" : "ayni"} / Jess selamlama: sabit
Ses yenilendi: ${sesYenidenUret.length ? sesYenidenUret.map(segmentAdi).join(", ") : "hicbiri"}\n\nVideo render basliyor (ses korunuyor)...`
      );
      await tetikle("video_montaj", { job_id: JOB_ID, chat_id: job.chat_id });
      console.log("07-video-montaj tetiklendi");
    } else {
      // NOT: "render_only" seçilmiş olsa bile Jess intro/outro metni DEĞİŞTİYSE
      // buraya düşülür — aksi halde yeni metin sese hiç dönüşmez, video eski sesle
      // render edilirdi. Metin değiştiyse TTS zorunlu.
      if (APPROVAL === "render_only") {
        console.log("⚠ render_only seçildi ama Jess metni değişti → 03-seslendirme'ye yönlendiriliyor (yeni metin seslendirilmeli)");
      }
      // full: 03-seslendirme (sonra 07 zaten otomatik tetikleniyor)
      const ilkSesMi = !String(job.ses_status || "").startsWith("completed");
      await telegram(
        job.chat_id,
        `Degisiklikler uygulandi\n\nJob: ${JOB_ID}\nEdit: ${editCount} soru\nCustom upload: ${customUploadedCount}${videoRaporMetni}\nFLUX regen: ${fluxRegenSayisi}/${regenIstenen}${regenDriveHata || regenFluxHata ? ` (FLUX hata: ${regenFluxHata}, Drive hata: ${regenDriveHata})` : ""}
Ekran basligi: ${ekranBasligiDegisti ? "degisti" : "ayni"} / Jess selamlama: sabit
Ses yenilendi: ${sesYenidenUret.length ? sesYenidenUret.map(segmentAdi).join(", ") : "hicbiri"}\n\n${ilkSesMi ? "Ses üretiliyor..." : "Sesler yeniden üretiliyor..."}`
      );
      await tetikle("seslendirme_uret", { job_id: JOB_ID, chat_id: job.chat_id });
      console.log("03-seslendirme tetiklendi");
    }
    
    process.exit(0);
    
  } catch (error) {
    console.error("HATA:", error.message);
    console.error(error.stack);
    // HATA BILDIRIMI: Telegram ILK sirada ve DUZ METIN (hata metinleri `_ * [`
    // icerdigi icin Markdown 400 doner). Her adim AYRI try — biri patlarsa
    // digeri yine calisir. Eskiden tek try + `catch (e) {}` vardi ve
    // jobOku/jobGuncelle patlayinca bildirim HIC gitmiyordu.
    let chatId = process.env.TELEGRAM_CHAT_ID || "";
    try {
      const job = await jobOku(JOB_ID);
      if (job?.chat_id) chatId = job.chat_id;
    } catch (e) {
      console.error(`jobOku basarisiz (chat_id icin env yedegi): ${e.message}`);
    }
    const gonderildi = await telegramHata(chatId, `02.7-Degisiklik hatasi (job ${JOB_ID})`, `${error.message}\n\n${String(error.stack || "").split("\n").slice(1, 4).join("\n")}`);
    if (!gonderildi) console.error("Hata bildirimi Telegram'a ULASTIRILAMADI — tek kayit yukaridaki log.");
    try {
      await jobGuncelle(JOB_ID, { onay_status: `error: ${error.message.substring(0, 100)}` });
    } catch (e) {
      console.error(`onay_status yazilamadi: ${e.message}`);
    }
    process.exit(1);
  }
}

async function tetikle(eventType, payload) {
  const repoOwner = GITHUB_REPO_OWNER || "murturhan";
  const repoName = GITHUB_REPO_NAME || "bilgisok-otomasyon";
  const res = await fetch(
    `https://api.github.com/repos/${repoOwner}/${repoName}/dispatches`,
    {
      method: "POST",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${GITHUB_TOKEN}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "geniminitests-degisiklik-uygula",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ event_type: eventType, client_payload: payload }),
    }
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`${eventType} dispatch hatasi: ${res.status} ${txt.substring(0, 200)}`);
  }
}

main();
