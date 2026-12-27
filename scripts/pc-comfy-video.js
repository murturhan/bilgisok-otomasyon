// REV 001/27ARA26 - PC tarafi: ComfyUI (MiniMax H3 t2v) ile 704x1280 5 sn soru videosu uret, yedekle, Drive 01-gorseller'e video-NN-<zaman>.mp4 yukle
/**
 * PC'de calisir (GitHub Actions'tan DEGIL). pc-comfy-gorsel.js'in video karsiligi.
 *
 * Kullanim:
 *   node scripts/pc-comfy-video.js <JOB_ID> [--slots 01,03] [--yukle]
 *
 *   --slots 01,03  sadece bu slotlar. Yoksa tum soru slotlari (tek numaralar).
 *                  CIFT slot (fun fact) kabul edilmez: fun fact gorsel kalir.
 *   --yukle        uretilenleri Drive'a yukle. Yoksa sadece yerelde uretir (deneme).
 *
 * Akis:
 *   1. gh ile job issue'sundan drive_folder_id
 *   2. questions.json (public) -> image_prompt + stil + hareket tarifi
 *   3. 01-gorseller'deki TUM gorsel-NN / video-NN dosyalari yerel yedek klasorune indirilir
 *   4. ComfyUI acilir (~2 dk), klipler uretilir (~4 dk/klip, RTX 4090 Laptop 16 GB), ComfyUI kapatilir
 *   5. --yukle: worker /api/upload-medya (video_ayri=1) -> video-NN-<ts>.mp4; slot gorseli SILINMEZ
 *   Soruya baglama 02.7'de: bir sonraki 02.7 calismasi en yeni video-NN'i soruya baglar.
 *
 * Ortam:
 *   COMFY_URL  acik bir ComfyUI varsa adresi (o zaman ACILMAZ ve KAPATILMAZ)
 *   COMFY_DIR  ComfyUI portable klasoru (varsayilan D:/AI/dizi_studyo/ComfyUI_windows_portable)
 *
 * LISANS: MiniMax H3 Community License — ciktilarin AB, Ingiltere, Guney Kore ve ABD'de
 * kullanimi/gosterimi lisans kapsaminda DEGIL (V.4). Yayindan once karar kullanicida.
 */

import fs from "fs";
import path from "path";
import os from "os";
import { execFileSync, spawn } from "child_process";
import { GORSEL_STILLERI, DEFAULT_STIL } from "./lib/gorsel-stilleri.js";

const WORKER = "https://telegram-to-github.murturhan.workers.dev";
const REPO = "murturhan/bilgisok-otomasyon";
const PORT = 8199; // kullanicinin kendi ComfyUI'siyle (8188) cakismasin
const COMFY = process.env.COMFY_URL || `http://127.0.0.1:${PORT}`;
const COMFY_DIR = process.env.COMFY_DIR || "D:/AI/dizi_studyo/ComfyUI_windows_portable";
const EN = 704, BOY = 1280; // H3 32'nin katlarini ister; 1080x1920'yi cok az kirpmayla doldurur
const KARE = 124;           // 24 fps, ~5.2 sn (modelin 17k+5 kare izgarasi)
const HAREKET = "slow camera push in, the animal moves naturally, gentle wind in the grass";

const args = process.argv.slice(2);
const argDeger = (ad) => { const i = args.indexOf(ad); return i >= 0 ? args[i + 1] : undefined; };
const SLOT_ARG = argDeger("--slots");
const YUKLE = args.includes("--yukle");
const JOB_ID = args[0] && !args[0].startsWith("--") ? args[0] : undefined;
if (!JOB_ID || (args.includes("--slots") && !SLOT_ARG)) {
  console.error("Kullanim: node scripts/pc-comfy-video.js <JOB_ID> [--slots 01,03] [--yukle]");
  process.exit(1);
}

// pc-comfy-gorsel.js cleanGorselPrompt ile ayni temizlik (orada export yok, kopya)
function cleanGorselPrompt(p) {
  if (!p) return "";
  p = p.replace(/jess\s*(the\s*)?fox|jess\s*karakteri?|fox\s*character|fox\s*mascot|the\s*fox\s*mascot|cartoon\s+fox|a\s+fox\s+wearing|a\s+fox\s+holding|a\s+fox\s+presenting|fox\s+holding|fox\s+presenting/gi, "");
  p = p.replace(/\(\s*\)/g, "");
  p = p.replace(/watercolor\s+painting(?:\s+style)?|pencil\s+sketch(?:\s+style)?|(?:pixar|cartoon|anime|watercolor|pencil\s*sketch|realistic)[\s-]*(?:3d\s+)?(?:animation\s+)?style|pixar\s*3d|photorealistic|3d\s+animation|stylized|\bcartoon\b|\bfriendly\b|\bcute\b|\badorable\b|\billustration\b|\brendered\b|\billustrated\b|\banimated\b|\bwhimsical\b|\bcharming\b|\bdelightful\b/gi, "");
  p = p.replace(/\bTurkey\b/gi, "Turkiye");
  return p.replace(/,\s*,+/g, ",").replace(/^\s*,\s*/, "").replace(/\s*,\s*$/, "").replace(/\s{2,}/g, " ").trim();
}

/** Gorsel prompt'u oldugu gibi kalir (hayvanin kendi hareketi varsa korunur), hareket cumlesi SONA eklenir. */
function videoPrompt(base, stili) {
  const govde = (cleanGorselPrompt(base) + (GORSEL_STILLERI[stili || DEFAULT_STIL]?.promptAppend || "")).replace(/[\s.,]+$/, "");
  return `${govde}. ${HAREKET}`;
}

// Public klasor listesi (embeddedfolderview) -> [{name, id}]
async function klasorListele(id) {
  const h = await (await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`)).text();
  return h.split('<div class="flip-entry"').slice(1).map(b => ({
    id: (b.match(/id="entry-([^"]+)"/) || [])[1],
    name: (b.match(/flip-entry-title">([^<]+)/) || [])[1],
  })).filter(f => f.id && f.name);
}

async function driveIndir(id, hedef) {
  const r = await fetch(`https://drive.google.com/uc?export=download&confirm=t&id=${id}`);
  if (!r.ok) throw new Error(`indirme ${r.status} (${id})`);
  fs.writeFileSync(hedef, Buffer.from(await r.arrayBuffer()));
}

function videoBilgi(dosya) {
  const out = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", dosya]).toString();
  const j = JSON.parse(out);
  return { w: j.streams?.[0]?.width, h: j.streams?.[0]?.height, sn: parseFloat(j.format?.duration) || 0 };
}

const bekle = (ms) => new Promise(res => setTimeout(res, ms));

// ─── ComfyUI acilis / kapanis ───
let comfySurec = null;
const comfyAcikMi = async () => {
  try { return (await fetch(`${COMFY}/system_stats`, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; }
};

async function comfyAc(gecici) {
  if (await comfyAcikMi()) { console.log(`ComfyUI zaten acik (${COMFY}), kapatilmayacak`); return; }
  if (process.env.COMFY_URL) throw new Error(`COMFY_URL verildi ama cevap yok: ${COMFY}`);
  const python = path.join(COMFY_DIR, "python_embeded", "python.exe");
  if (!fs.existsSync(python)) throw new Error(`ComfyUI bulunamadi: ${python} (COMFY_DIR ile ver)`);
  for (const k of ["output", "temp", "user"]) fs.mkdirSync(path.join(gecici, k), { recursive: true }); // user klasoru yoksa ComfyUI acilmaz
  const logYol = path.join(gecici, "comfyui.log");
  const log = fs.openSync(logYol, "w");
  const t0 = Date.now();
  console.log(`ComfyUI aciliyor (~2 dk), log: ${logYol}`);
  comfySurec = spawn(python, [
    "-s", "ComfyUI/main.py", "--windows-standalone-build", "--disable-auto-launch", "--reserve-vram", "1.5",
    "--port", String(PORT),
    "--output-directory", path.join(gecici, "output"),
    "--temp-directory", path.join(gecici, "temp"),
    "--user-directory", path.join(gecici, "user"),
    "--database-url", "sqlite:///:memory:",
  ], { cwd: COMFY_DIR, stdio: ["ignore", log, log], windowsHide: true });
  let acilmaHatasi = null;
  comfySurec.on("error", (e) => { acilmaHatasi = e; });
  while (Date.now() - t0 < 360000) {
    if (acilmaHatasi) throw new Error(`ComfyUI baslatilamadi: ${acilmaHatasi.message}`);
    if (comfySurec.exitCode !== null) throw new Error(`ComfyUI acilirken kapandi (kod ${comfySurec.exitCode}), log: ${logYol}`);
    if (await comfyAcikMi()) { console.log(`ComfyUI acildi: ${((Date.now() - t0) / 1000).toFixed(0)}s`); return; }
    await bekle(2000);
  }
  throw new Error(`ComfyUI 360s icinde acilmadi, log: ${logYol}`);
}

/** Sadece bu script'in actigi ComfyUI kapatilir. */
function comfyKapat() {
  if (!comfySurec || comfySurec.exitCode !== null) return;
  comfySurec.kill();
  comfySurec = null;
  console.log("ComfyUI kapatildi");
}
process.on("exit", comfyKapat);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(130));

// MiniMax H3 t2v + 4 adim turbo LoRA (dizi_studyo/studio/workflows/h3_metinden_video.json ile ayni ayarlar)
function workflow(prompt, seed, onek) {
  return {
    "1": { class_type: "UNETLoader", inputs: { unet_name: "minimax_h3_fl2va_pruned_w6a8.safetensors", weight_dtype: "default" } },
    "2": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "minimax_h3_fl2v_turbo_4step_v1.0_768p_comfyui_bf16.safetensors", strength_model: 1, model: ["1", 0] } },
    "3": { class_type: "CLIPLoader", inputs: { clip_name: "qwen3vl_32b_minimax_h3_int8_convrot.safetensors", type: "minimax", device: "default" } },
    "4": { class_type: "VAELoader", inputs: { vae_name: "minimax_h3_video_vae_int8_convrot.safetensors" } },
    "5": { class_type: "VAELoader", inputs: { vae_name: "minimax_h3_audio_vae_fp32.safetensors" } },
    "6": { class_type: "MiniMaxH3ImageToVideo", inputs: { prompt, width: EN, height: BOY, length: KARE, clip: ["3", 0], vae: ["4", 0] } },
    "7": { class_type: "RandomNoise", inputs: { noise_seed: seed } },
    "8": { class_type: "BasicGuider", inputs: { model: ["2", 0], conditioning: ["6", 0] } },
    "9": { class_type: "KSamplerSelect", inputs: { sampler_name: "res_multistep" } },
    "10": { class_type: "BasicScheduler", inputs: { scheduler: "simple", steps: 4, denoise: 1, model: ["2", 0] } },
    "11": { class_type: "SamplerCustomAdvanced", inputs: { noise: ["7", 0], guider: ["8", 0], sampler: ["9", 0], sigmas: ["10", 0], latent_image: ["6", 1] } },
    "12": { class_type: "VAEDecode", inputs: { samples: ["11", 0], vae: ["4", 0] } },
    "13": { class_type: "VAEDecodeAudio", inputs: { samples: ["11", 0], vae: ["5", 0] } },
    "14": { class_type: "CreateVideo", inputs: { fps: 24, bit_depth: 8, color_space: "sRGB", chroma_subsampling: "auto", codec: "none", images: ["12", 0], audio: ["13", 0] } },
    "15": { class_type: "SaveVideo", inputs: { filename_prefix: onek, format: "auto", "format.codec": "auto", codec: "auto", video: ["14", 0] } },
  };
}

async function comfyUret(prompt, seed, onek) {
  const r = await fetch(`${COMFY}/prompt`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: workflow(prompt, seed, onek) }) });
  if (!r.ok) throw new Error(`ComfyUI /prompt ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const { prompt_id } = await r.json();
  const bas = Date.now();
  while (Date.now() - bas < 1200000) {
    await bekle(2000);
    if (comfySurec && comfySurec.exitCode !== null) throw new Error(`ComfyUI uretim sirasinda kapandi (kod ${comfySurec.exitCode})`);
    let h;
    try { h = await (await fetch(`${COMFY}/history/${prompt_id}`)).json(); } catch { continue; } // yogunken cevap gecikebilir
    const kayit = h[prompt_id];
    if (!kayit) continue;
    if (kayit.status?.status_str === "error") throw new Error(`ComfyUI hata: ${JSON.stringify(kayit.status.messages).slice(0, 600)}`);
    const vid = kayit.outputs?.["15"]?.images?.[0];
    if (!vid) throw new Error("ComfyUI bitti ama video cikmadi");
    const v = await fetch(`${COMFY}/view?filename=${encodeURIComponent(vid.filename)}&subfolder=${encodeURIComponent(vid.subfolder)}&type=${vid.type}`);
    if (!v.ok) throw new Error(`ComfyUI /view ${v.status}`);
    return Buffer.from(await v.arrayBuffer());
  }
  throw new Error("ComfyUI zaman asimi (1200s)");
}

async function main() {
  const zaman = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
  const yedekDir = path.join(os.tmpdir(), `bilgisok_backup_video_${JOB_ID}_${zaman}`);
  const ciktiDir = path.join(os.tmpdir(), `bilgisok_comfy_video_${JOB_ID}_${zaman}`);
  fs.mkdirSync(yedekDir, { recursive: true });
  fs.mkdirSync(ciktiDir, { recursive: true });

  // 1. job -> drive_folder_id
  const liste = JSON.parse(execFileSync("gh", ["issue", "list", "-R", REPO, "--state", "all", "--search", `worker-job:${JOB_ID} in:title`, "--json", "number,title"]).toString());
  const issue = liste.find(i => i.title === `worker-job:${JOB_ID}`);
  if (!issue) throw new Error(`issue bulunamadi: worker-job:${JOB_ID}`);
  const body = JSON.parse(execFileSync("gh", ["issue", "view", String(issue.number), "-R", REPO, "--json", "body", "-q", ".body"], { maxBuffer: 64 << 20 }).toString());
  const folderId = body.job?.drive_folder_id;
  if (!folderId) throw new Error("drive_folder_id yok");

  // 2. questions.json
  const anaListe = await klasorListele(folderId);
  const gorselKlasor = anaListe.find(f => f.name === "01-gorseller");
  const sesKlasor = anaListe.find(f => f.name === "02-ses");
  if (!gorselKlasor) throw new Error("01-gorseller bulunamadi (klasor public mi?)");
  // 02.7 ve 07 once 02-ses'e bakar: guncel kopya orada
  let qDosya = sesKlasor && (await klasorListele(sesKlasor.id)).find(f => f.name === "questions.json");
  if (!qDosya) qDosya = anaListe.find(f => f.name === "questions.json");
  if (!qDosya) throw new Error("questions.json bulunamadi");
  const qYol = path.join(yedekDir, "questions.json");
  await driveIndir(qDosya.id, qYol);
  const questions = JSON.parse(fs.readFileSync(qYol, "utf8")).questions || [];
  console.log(`Job ${JOB_ID}: ${questions.length} soru, 01-gorseller=${gorselKlasor.id}`);

  // Slot secimi: soru i -> 2i+1 (tek numaralar)
  const tumSlotlar = questions.map((_, i) => 2 * i + 1);
  const istenen = SLOT_ARG ? SLOT_ARG.split(",").map(s => parseInt(s, 10)) : tumSlotlar;
  const gecersiz = istenen.filter(s => !tumSlotlar.includes(s));
  if (gecersiz.length) throw new Error(`gecersiz slot: ${gecersiz.join(", ")} (sadece soru slotlari: ${tumSlotlar.join(", ")})`);
  const slotlar = [...new Set(istenen)];
  const ss = (s) => String(s).padStart(2, "0");
  console.log(`🎯 Slotlar: ${slotlar.map(ss).join(", ")}`);

  // 3. YEDEK: tum gorsel-NN ve video-NN dosyalari
  const medya = (await klasorListele(gorselKlasor.id)).filter(f => /^(gorsel|video)-\d+[-.]/.test(f.name));
  await Promise.all(medya.map(f => driveIndir(f.id, path.join(yedekDir, f.name))));
  console.log(`💾 Yedek: ${medya.length} dosya -> ${yedekDir}`);

  // 4. Uret (+ 5. yukle)
  await comfyAc(ciktiDir);
  const sonuc = [];
  for (const slot of slotlar) {
    const qi = (slot - 1) / 2;
    const q = questions[qi];
    const wyr = q.question_type === "would_you_rather";
    const base = wyr ? q.visible_option?.image_prompt : q.image_prompt;
    if (!base) { console.warn(`slot ${ss(slot)}: prompt yok, atlandi`); continue; }
    const prompt = videoPrompt(base, wyr ? q.visible_option?.image_stili : q.question_image_stili);
    console.log(`slot ${ss(slot)} prompt: ${prompt}`);
    const t0 = Date.now();
    const mp4 = await comfyUret(prompt, 1000 + slot, `bilgisok/${JOB_ID}/video-${ss(slot)}`);
    const sure = ((Date.now() - t0) / 1000).toFixed(1);
    const yol = path.join(ciktiDir, `video-${ss(slot)}.mp4`);
    fs.writeFileSync(yol, mp4);
    const b = videoBilgi(yol);
    let durum = "yerelde";
    if (YUKLE) {
      const fd = new FormData();
      fd.append("file", new Blob([mp4], { type: "video/mp4" }), `video-${ss(slot)}.mp4`);
      fd.append("video_ayri", "1"); // worker video-NN-<ts>.mp4 adiyla yazar, slot gorselini SILMEZ
      const r = await fetch(`${WORKER}/api/upload-medya/${JOB_ID}/${qi}/${wyr ? "visible_image" : "image"}`, { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(`slot ${ss(slot)} yukleme hatasi: ${r.status} ${j.error || ""} (dosya duruyor: ${yol})`);
      durum = `Drive ok (${j.file_id})`;
    }
    console.log(`video ${ss(slot)}: ${b.w}x${b.h} ${b.sn.toFixed(1)}sn, uretim ${sure}s -> ${durum}`);
    sonuc.push(ss(slot));
  }
  console.log(`✅ ${sonuc.length}/${slotlar.length} slot. Cikti: ${ciktiDir}  Yedek: ${yedekDir}`);
}

main().then(() => process.exit(0)).catch(e => { console.error("HATA:", e.message); process.exit(1); });
