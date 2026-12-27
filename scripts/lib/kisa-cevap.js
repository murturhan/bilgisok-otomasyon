// REV 001/26ARA26 - Shorts cevap cumlesi: fun fact yerine en fazla 4 kelimelik kisa cevap ("It's a joey!")

const KISA_CEVAP_MAX_KELIME = 4;
const sade = (t) => String(t || "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
const kelimeler = (t) => sade(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/**
 * Shorts'ta cevap aninda okunacak cumle.
 * Gemini'nin cevap_kisa alani dogru sikki icermiyorsa (onay sayfasinda cevap degismis olabilir)
 * veya 4 kelimeyi asiyorsa kullanilmaz; yerine sikkin kendisi okunur ("Joey!").
 */
export function kisaCevap(q) {
  const sik = sade(q.options?.[q.correct_answer]);
  const aday = sade(q.cevap_kisa).replace(/[.!?\s]+$/, "");
  const adayKelime = kelimeler(aday);
  const icerir = ` ${adayKelime.join(" ")} `.includes(` ${kelimeler(sik).join(" ")} `);
  if (sik && aday && icerir && aday.split(" ").length <= KISA_CEVAP_MAX_KELIME) return `${aday}!`;
  // 03-seslendirme 3 karakterden kisa metni atlar ("7!" sessiz kalirdi)
  return sik.length < 2 ? `${sik}! ${sik}!` : `${sik}!`;
}
