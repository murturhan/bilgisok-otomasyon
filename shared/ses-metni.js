// REV 001/28ARA26 - Coktan secmeli sorunun ses metinleri TEK KAYNAK (worker.js Kaydet + 02.7 ayni yerden okur)
import { kisaCevap } from "../scripts/lib/kisa-cevap.js";

/**
 * Coktan secmeli (3 sikli) sorunun Jess'in okuyacagi metinleri.
 * @param {Object} q      soru
 * @param {number} idx    0-tabanli soru sirasi
 * @param {string} format "shorts" ise cevap kisa cumledir (kisaCevap)
 */
export function sesMetinleriKur(q, idx, format) {
  const letters = ["A", "B", "C"];
  const correctLetter = letters[q.correct_answer];
  const correctOption = q.options[q.correct_answer];
  return {
    question_audio_text: `Question ${idx + 1}. ${q.question_text} Is it A: ${q.options[0]}, B: ${q.options[1]}, or C: ${q.options[2]}?`,
    answer_audio_text: format === "shorts"
      ? kisaCevap(q)
      : `The correct answer is ${correctLetter}: ${correctOption}! ${q.fun_fact}`,
  };
}
