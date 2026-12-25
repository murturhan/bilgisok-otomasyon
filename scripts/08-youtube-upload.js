// REV 007/25ARA26 - Bilgisok metadata temizlendi (Ingilizce GeniMini), kids-quiz-* videolari bulunur, baslik/aciklama/dosya secimi disaridan verilebilir, yanlis kanal korumasi
// REV 006/19SEP26 - hata bildirimi: Telegram ILK + duz metin, sessiz yutma kaldirildi
/**
 * 08 - YouTube Upload
 * - Drive'dan final video + thumbnail indirir
 * - YouTube'a yükler (privacy: private varsayılan)
 * - Telegram'a sonuç linkini gönderir
 */

import fs from "fs";
import path from "path";
import { google } from "googleapis";
import {
  jobOku,
  jobGuncelle,
  driveAltKlasorBul,
  getOAuthClient,
} from "./lib/google.js";
import { telegram, telegramHata } from "./lib/telegram.js";

const {
  JOB_ID,
  YOUTUBE_CLIENT_ID,
  YOUTUBE_CLIENT_SECRET,
  YOUTUBE_REFRESH_TOKEN,
  YOUTUBE_PRIVACY,
  YT_BASLIK,        // bos ise job.baslik
  YT_ACIKLAMA,      // bos ise job.aciklama
  VIDEO_DOSYA_ID,   // bos ise en son yuklenen video
  SADECE_KONTROL,   // "true": dosya + kanal + metadata yazilir, YUKLENMEZ
} = process.env;

const TMP_DIR = "/tmp/youtube-upload";
const PRIVACY = YOUTUBE_PRIVACY || "private"; // private / unlisted / public

// YouTube için ayrı OAuth client (Cloud project: bilgisok-youtube)
function getYouTubeAuth() {
  const oauth2Client = new google.auth.OAuth2(
    YOUTUBE_CLIENT_ID,
    YOUTUBE_CLIENT_SECRET
  );
  oauth2Client.setCredentials({
    refresh_token: YOUTUBE_REFRESH_TOKEN,
  });
  return oauth2Client;
}

async function driveKlasorIcerigi(klasorId, auth) {
  const drive = google.drive({ version: "v3", auth });
  const res = await drive.files.list({
    q: `'${klasorId}' in parents and trashed=false`,
    fields: "files(id, name, mimeType, size)",
    pageSize: 100,
    orderBy: "name",
  });
  return res.data.files || [];
}

async function driveIndir(fileId, hedefYol, auth) {
  const drive = google.drive({ version: "v3", auth });
  const res = await drive.files.get(
    { fileId, alt: "media" },
    { responseType: "stream" }
  );
  
  return new Promise((resolve, reject) => {
    const writeStream = fs.createWriteStream(hedefYol);
    res.data.on("end", () => resolve()).on("error", reject).pipe(writeStream);
  });
}

async function main() {
  try {
    console.log(`Job: ${JOB_ID}`);
    const job = await jobOku(JOB_ID);
    
    const baslik = (YT_BASLIK || job.baslik || "").trim();
    if (!baslik) throw new Error("Başlık yok!");
    
    console.log(`📌 Başlık: ${baslik}`);
    console.log(`🔒 Privacy: ${PRIVACY}`);
    
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
    fs.mkdirSync(TMP_DIR, { recursive: true });
    
    const driveAuth = getOAuthClient(); // Drive için (eski project)
    
    // 1. Video dosyasını bul ve indir
    console.log("📂 Video aranıyor...");
    const videoKlasorler = await driveAltKlasorBul("07-video", job.drive_folder_id);
    if (videoKlasorler.length === 0) throw new Error("07-video klasörü yok");
    
    const videolar = await driveKlasorIcerigi(videoKlasorler[0].id, driveAuth);
    const finalVideos = videolar.filter(v => /^(final|kids-quiz)-.*\.mp4$/.test(v.name));
    
    if (finalVideos.length === 0) throw new Error("Final video bulunamadı!");
    
    // En son yüklenen
    const videoDosya = VIDEO_DOSYA_ID
      ? finalVideos.find(v => v.id === VIDEO_DOSYA_ID)
      : finalVideos.sort((a, b) => b.name.localeCompare(a.name))[0];
    if (!videoDosya) throw new Error(`İstenen video 07-video klasöründe yok: ${VIDEO_DOSYA_ID}`);
    console.log(`  ✓ Video: ${videoDosya.name} (${videoDosya.size} bayt, ${(parseInt(videoDosya.size) / 1024 / 1024).toFixed(1)}MB, id=${videoDosya.id})`);
    
    const videoYol = path.join(TMP_DIR, "video.mp4");
    await driveIndir(videoDosya.id, videoYol, driveAuth);
    console.log(`  ✓ İndirildi`);
    
    // 2. Thumbnail bul ve indir (varsa)
    console.log("📂 Thumbnail aranıyor...");
    let thumbYol = null;
    
    const thumbKlasorler = await driveAltKlasorBul("05-thumbnail", job.drive_folder_id);
    if (thumbKlasorler.length > 0) {
      const thumbs = await driveKlasorIcerigi(thumbKlasorler[0].id, driveAuth);
      const thumbDosyalar = thumbs.filter(t => t.name.match(/\.(jpg|jpeg|png)$/i));
      
      if (thumbDosyalar.length > 0) {
        // İlk thumbnail'i kullan (thumbnail-1-*)
        const thumb = thumbDosyalar.sort((a, b) => a.name.localeCompare(b.name))[0];
        console.log(`  ✓ Thumbnail: ${thumb.name}`);
        thumbYol = path.join(TMP_DIR, "thumbnail.jpg");
        await driveIndir(thumb.id, thumbYol, driveAuth);
      }
    }
    
    if (!thumbYol) {
      console.log("  ⚠ Thumbnail bulunamadı, otomatik thumbnail kullanılacak");
    }
    
    // 3. YouTube'a yükle
    console.log("📤 YouTube'a yükleniyor...");
    const youtubeAuth = getYouTubeAuth();
    const youtube = google.youtube({ version: "v3", auth: youtubeAuth });
    
    // YANLIŞ KANAL KORUMASI: anahtarlar baska kanala bagliysa yukleme YAPILMAZ
    const kanalRes = await youtube.channels.list({ part: ["snippet"], mine: true });
    const kanal = kanalRes.data.items?.[0];
    console.log(`  Kanal: ${kanal?.snippet?.title || "YOK"} (${kanal?.snippet?.customUrl || "-"}, ${kanal?.id || "-"})`);
    if (!/geni\s*mini/i.test(kanal?.snippet?.title || "")) {
      throw new Error(`YANLIS KANAL: anahtarlar "${kanal?.snippet?.title || "bilinmeyen"}" kanalina bagli, GeniMini Tests degil. Yukleme yapilmadi.`);
    }
    
    // Başlık ":" ile ana ve alt'a ayrılmış olabilir, YouTube için tek satır kullan
    const fullTitle = baslik.length > 100 ? baslik.substring(0, 100) : baslik;
    
    // Açıklama: aciklama + footer
    let description = (YT_ACIKLAMA || job.aciklama || "").trim();
    description += "\n\n━━━━━━━━━━━━━━━━━━━━━━━\n";
    description += "🦊 New kids quiz every day on GeniMini Tests\n";
    description += "👍 Subscribe and turn on notifications\n\n";
    description += "#shorts #kidsquiz #babyanimals";
    
    // Tags: konudan üret
    const tags = ["kids quiz", "animal quiz for kids", "baby animals",
      "baby animal names", "learning for kids", "preschool", "quiz"];
    // Sadece konunun ILK cumlesi: devami uretim talimati ("Each question shows..."), etiket olmaz
    const konuKelimeler = (job.konu || "").split(/[.!?\n]/)[0].toLowerCase()
      .split(/[\s,:\-]+/).filter(k => k.length > 3).slice(0, 5);
    tags.push(...konuKelimeler.filter((k, i) => !tags.includes(k) && konuKelimeler.indexOf(k) === i));
    
    console.log(`  Başlık: ${fullTitle}`);
    console.log(`  Tags: ${tags.join(", ")}`);
    console.log(`  Privacy: ${PRIVACY}`);
    console.log(`  Açıklama:\n${description}`);
    
    if (SADECE_KONTROL === "true") {
      console.log("🔎 SADECE KONTROL: yükleme yapılmadı.");
      process.exit(0);
    }
    
    const uploadBaslangic = Date.now();
    
    const uploadResponse = await youtube.videos.insert({
      part: ["snippet", "status"],
      requestBody: {
        snippet: {
          title: fullTitle,
          description: description,
          tags: tags,
          categoryId: "27", // Education kategorisi
          defaultLanguage: "en",
          defaultAudioLanguage: "en",
        },
        status: {
          privacyStatus: PRIVACY,
          selfDeclaredMadeForKids: false,
        },
      },
      media: {
        body: fs.createReadStream(videoYol),
      },
    });
    
    const uploadSure = ((Date.now() - uploadBaslangic) / 1000).toFixed(0);
    const videoId = uploadResponse.data.id;
    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    
    console.log(`✅ Yüklendi: ${videoUrl}`);
    console.log(`   Süre: ${uploadSure}s`);
    // YouTube'un KAYDETTIGI degerler (gonderdigimiz degil, donen cevap)
    const yt = uploadResponse.data;
    console.log(`   YT kanal: ${yt.snippet?.channelTitle}`);
    console.log(`   YT baslik: ${yt.snippet?.title}`);
    console.log(`   YT etiketler: ${(yt.snippet?.tags || []).join(", ")}`);
    console.log(`   YT kategori: ${yt.snippet?.categoryId}, privacy: ${yt.status?.privacyStatus}, selfDeclaredMadeForKids: ${yt.status?.selfDeclaredMadeForKids}, madeForKids: ${yt.status?.madeForKids}`);
    
    // 4. Thumbnail ayarla (varsa)
    if (thumbYol) {
      try {
        console.log("🖼️ Thumbnail yükleniyor...");
        await youtube.thumbnails.set({
          videoId: videoId,
          media: {
            body: fs.createReadStream(thumbYol),
          },
        });
        console.log("  ✓ Thumbnail set edildi");
      } catch (e) {
        console.log(`  ⚠ Thumbnail set hatası: ${e.message}`);
        // Thumbnail başarısız olursa videoyu sil değil, devam
      }
    }
    
    // 5. Cleanup
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
    
    // 6. Job'u güncelle
    await jobGuncelle(JOB_ID, { 
      video_status: `uploaded:${videoId}` 
    });
    
    // 7. Telegram'a bildir
    const privacyEmoji = {
      "public": "🌍 Yayında",
      "private": "🔒 Sadece sen",
      "unlisted": "🔗 Linki olanlar",
    }[PRIVACY];
    
    await telegram(
      job.chat_id,
      `📺 *Video YouTube'a yüklendi!* 🎉\n\n` +
      `📌 ${fullTitle}\n` +
      `${privacyEmoji}\n` +
      `⚡ Upload süresi: ${uploadSure}s\n\n` +
      `🔗 [Videoyu aç](${videoUrl})\n\n` +
      `${PRIVACY === "private" ? "_Videoyu kontrol edip elle yayına alabilirsin._" : ""}`
    );
    
    console.log("✅ YouTube upload tamam.");
    process.exit(0);
    
  } catch (error) {
    console.error("HATA:", error.message);
    console.error(error.stack);
    // Telegram ILK sirada + DUZ METIN (hata metinleri Markdown'i bozuyor),
    // her adim AYRI try — sessiz yutma yok.
    let chatId = process.env.TELEGRAM_CHAT_ID || "";
    try {
      const job = await jobOku(JOB_ID);
      if (job?.chat_id) chatId = job.chat_id;
    } catch (e) {
      console.error(`jobOku basarisiz (chat_id icin env yedegi): ${e.message}`);
    }
    const gonderildi = await telegramHata(chatId, `08-YouTube Upload hatasi (job ${JOB_ID})`, `${error.message}\n\n${String(error.stack || "").split("\n").slice(1, 4).join("\n")}`);
    if (!gonderildi) console.error("Hata bildirimi Telegram'a ULASTIRILAMADI — tek kayit yukaridaki log.");
    try {
      await jobGuncelle(JOB_ID, { video_status: `upload-error: ${error.message.substring(0, 100)}` });
    } catch (e) {
      console.error(`video_status yazilamadi: ${e.message}`);
    }
    process.exit(1);
  }
}

main();
