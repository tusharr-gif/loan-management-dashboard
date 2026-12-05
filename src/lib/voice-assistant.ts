import type { AuditEvent, UserRole } from "@/lib/recovery-engine";

export type VoiceLang = "en" | "hi";

export interface VoicePreset {
  id: string;
  name: string;
  accent: string;
}

export const ELEVENLABS_VOICES: VoicePreset[] = [
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel", accent: "Warm & Clear Pro" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah", accent: "Soft Executive" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam", accent: "Deep Authority" },
  { id: "TxGEqnHWrfWFTfGW9XjX", name: "Josh", accent: "Conversational" },
];

export interface PortalLiveContext {
  pathname: string;
  role: UserRole;
  activeCases: number;
  holdsCount: number;
  pendingReviews: number;
  offlineQueueCount: number;
  simulatedHourIst: number;
}

let activeAudio: HTMLAudioElement | null = null;
let activeBlobUrl: string | null = null;

export function stopAllVoice(): void {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  if (activeBlobUrl) {
    URL.revokeObjectURL(activeBlobUrl);
    activeBlobUrl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export async function speakText(params: {
  text: string;
  lang: VoiceLang;
  apiKey?: string | undefined;
  voiceId?: string | undefined;
}): Promise<{ provider: "elevenlabs" | "browser" | "none"; error?: string | undefined }> {
  const { text, lang, apiKey, voiceId } = params;
  if (!text.trim() || typeof window === "undefined") {
    return { provider: "none" };
  }

  stopAllVoice();

  const key = apiKey?.trim() || (import.meta.env["VITE_ELEVENLABS_API_KEY"] as string | undefined)?.trim();
  if (key) {
    try {
      const selectedVoice = voiceId || ELEVENLABS_VOICES[0]!.id;
      const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${selectedVoice}`, {
        method: "POST",
        headers: {
          "xi-api-key": key,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.78,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`ElevenLabs HTTP ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      activeBlobUrl = url;
      const audio = new Audio(url);
      activeAudio = audio;
      await audio.play();
      return { provider: "elevenlabs" };
    } catch (err) {
      // Fall back cleanly to browser speech synthesis so live demos never break
      speakWithBrowserTts(text, lang);
      return {
        provider: "browser",
        error: err instanceof Error ? err.message : "ElevenLabs fallback",
      };
    }
  }

  speakWithBrowserTts(text, lang);
  return { provider: "browser" };
}

function speakWithBrowserTts(text: string, lang: VoiceLang): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang === "hi" ? "hi-IN" : "en-IN";
  utter.rate = 1.0;
  const voices = window.speechSynthesis.getVoices();
  const preferred = voices.find((v) =>
    lang === "hi" ? v.lang.toLowerCase().startsWith("hi") : v.lang.toLowerCase().includes("en-in") || v.lang.toLowerCase().startsWith("en"),
  );
  if (preferred) utter.voice = preferred;
  window.speechSynthesis.speak(utter);
}

export function explainRoute(ctx: PortalLiveContext, lang: VoiceLang): string {
  const rbiStatusEn = ctx.simulatedHourIst >= 8 && ctx.simulatedHourIst < 19 ? "within permitted hours" : "in RBI quiet hours, so outbound nudges are blocked";
  const rbiStatusHi = ctx.simulatedHourIst >= 8 && ctx.simulatedHourIst < 19 ? "अनुमत समय के अंदर है" : "RBI क्वाइट आवर्स में है, इसलिए कॉल और मैसेज ब्लॉक हैं";

  if (ctx.pathname === "/cases") {
    return lang === "hi"
      ? `यह यूनिफाइड रिकवरी केस वर्कस्पेस है। यहां हर ओवरड्यू लोन का एक ही केस रिकॉर्ड है। अभी ${ctx.activeCases} सक्रिय केस हैं। आप AI रीजन क्लासिफिकेशन, पेमेंट-ट्रुथ गेट, कैटेगरी A और B फ्लेक्सिबल EMI, और RBI गाइडलाइंस को लाइव टेस्ट कर सकते हैं।`
      : `This is the Unified Recovery Case Workspace. Every overdue loan has one deduplicated case record. There are currently ${ctx.activeCases} active cases. You can inspect explainable AI priority scores, test the Payment-Truth Gate webhook, approve Category A or B EMI flexibility, and send compliant nudges.`;
  }
  if (ctx.pathname === "/field-agent") {
    return lang === "hi"
      ? `यह फील्ड एजेंट मोबाइल वर्कस्पेस है। एजेंट यहां अपनी प्राथमिकता वाली केस लिस्ट देख सकते हैं, ऑफलाइन मोड में विजिट लॉग कर सकते हैं, और बिना फर्जी रैंकिंग के असली डेटा वाला लीडरबोर्ड देख सकते हैं। अभी ऑफलाइन क्यू में ${ctx.offlineQueueCount} आइटम हैं।`
      : `This is the mobile-first Field Agent Workspace. Agents see their prioritised territory worklist, log visits even in offline mode with idempotent sync, and track performance on a real-data leaderboard. Offline queue currently has ${ctx.offlineQueueCount} pending items.`;
  }
  if (ctx.pathname === "/borrower") {
    return lang === "hi"
      ? `यह बॉरोअर सेल्फ-सर्व पोर्टल है। ग्राहक यहां अपनी EMI स्थिति देख सकते हैं, पेमेंट न होने का कारण या UPI UTR नंबर दर्ज कर सकते हैं, कैटेगरी A या B फ्लेक्सिबल EMI प्लान के लिए आवेदन कर सकते हैं, या गलत राशि पर डिस्प्यूट दर्ज कर सकते हैं।`
      : `This is the Borrower Self-Serve Portal. Borrowers can check EMI status, report why an EMI was missed, submit a UPI UTR reference, request a Category A or B flexible EMI plan, or raise an amount dispute to pause collection pressure.`;
  }
  if (ctx.pathname === "/compliance") {
    return lang === "hi"
      ? `यह कम्प्लायंस और ऑडिट ट्रेल पेज है। अभी सिस्टम ${String(ctx.simulatedHourIst).padStart(2, "0")}:00 IST पर है, जो ${rbiStatusHi}। यहां आप RBI 8 AM से 7 PM नियम, डिस्प्यूट होल्ड्स और हर एक्शन का इम्यूटेबल ऑडिट लॉग देख सकते हैं।`
      : `This is the Compliance, Guardrails, and Audit Trail view. The clock is at ${String(ctx.simulatedHourIst).padStart(2, "0")}:00 IST, which is ${rbiStatusEn}. You can test contact-window blocking, review ${ctx.holdsCount} active exception holds, and inspect the immutable audit log.`;
  }
  if (ctx.pathname === "/collections") {
    return lang === "hi"
      ? `यह EMI कलेक्शंस और वेरिफाइड पेमेंट लेजर है। पेमेंट-ट्रुथ गेट के तहत कोई भी केस तब तक पेड मार्क नहीं होता जब तक गेटवे कन्फर्म न कर दे।`
      : `This is the EMI Collections and Verified Payment Ledger. Under the Payment-Truth Gate, overdue cases only close after payment gateway confirmation, and disputed loans are protected from accidental marking.`;
  }
  if (ctx.pathname === "/loans" || ctx.pathname === "/customers") {
    return lang === "hi"
      ? `यहां आप ग्राहकों के प्रोफाइल (रोल-आधारित PII मास्किंग के साथ) और लोन एप्लिकेशन, ब्याज दर व EMI प्रोग्रेस मैनेज कर सकते हैं।`
      : `Here you can manage borrower profiles with role-based PII masking, create loan applications, approve pending loans, and monitor EMI repayment progress.`;
  }

  return lang === "hi"
    ? `रिवकर-IQ में आपका स्वागत है। अभी आप ${ctx.role} के रूप में लॉग-इन हैं। पोर्टल में ${ctx.activeCases} सक्रिय रिकवरी केस, ${ctx.pendingReviews} पेंडिंग ह्यूमन रिव्यू, और ${ctx.holdsCount} एक्टिव होल्ड्स हैं। आप ओवरव्यू से तीन मुख्य डेमो जर्नी — सैलरी डिले, ऑलरेडी पेड, और डिस्प्यूटेड अमाउंट — सीधे खोल सकते हैं।`
    : `Welcome to Recover-IQ, your AI-powered debt recovery platform. You are signed in as ${ctx.role}. There are ${ctx.activeCases} active recovery cases, ${ctx.pendingReviews} pending human reviews, and ${ctx.holdsCount} active holds. From Overview you can launch all three demo journeys: Salary Delay, Already Paid, and Disputed Amount.`;
}

export function answerPortalQuestion(query: string, lang: VoiceLang, ctx: PortalLiveContext): string {
  const q = query.toLowerCase();

  if (q.includes("page") || q.includes("here") || q.includes("samjhao") || q.includes("इस पेज") || q.includes("kya hai")) {
    return explainRoute(ctx, lang);
  }

  if (q.includes("payment") || q.includes("utr") || q.includes("already paid") || q.includes("पेमेंट") || q.includes("वेबुक")) {
    return lang === "hi"
      ? `पेमेंट-ट्रुथ गेट का नियम है कि जब ग्राहक UPI या NEFT से भुगतान बताता है, तो केस को 'पेंडिंग पेमेंट वेरिफिकेशन' में डालकर सभी रिमाइंडर रोक दिए जाते हैं। केस तभी क्लोज होता है जब पेमेंट गेटवे से 'Posted and Reconciled' कन्फर्म हो और आइडेंपोटेंसी की डुप्लिकेट पोस्टिंग रोकती है।`
      : `The Payment-Truth Gate ensures we never spam a borrower who already paid. Submitting a UTR or webhook moves the case to Pending Verification and suppresses reminders, while the loan is only marked Paid once the gateway reaches Posted and Reconciled with idempotency protection.`;
  }

  if (q.includes("flex") || q.includes("emi") || q.includes("category") || q.includes("कैटेगरी") || q.includes("फ्लेक्स")) {
    return lang === "hi"
      ? `इंटेलिजेंट EMI फ्लेक्सिबिलिटी दो कैटेगरी में काम करती है: कैटेगरी A उच्च-आय वाले ग्राहकों के लिए है (अचानक जॉब लॉस में 40% तक अस्थायी डेफरमेंट, स्कोर 550+) और कैटेगरी B कम-आय वाले ग्राहकों के लिए है (5 से 6 महीने का आंशिक EMI प्लान, जैसे 8000 में से 2000 अभी और 6000 आगे कैरी फॉरवर्ड)। दोनों के लिए कलेक्शन मैनेजर की मंजूरी जरूरी है।`
      : `Intelligent EMI Flexibility supports two categories: Category A for higher-income borrowers facing sudden disruption like layoffs, allowing up to 40 percent temporary deferment at score 550 plus; and Category B for lower-income borrowers, enabling a 5 to 6 month partial EMI plan where remaining balances carry forward cleanly. Both require Collection Manager approval.`;
  }

  if (q.includes("rbi") || q.includes("guardrail") || q.includes("compliance") || q.includes("dispute") || q.includes("नियम") || q.includes("डिस्प्यूट")) {
    return lang === "hi"
      ? `RBI गाइडलाइंस के अनुसार सुबह 8 बजे से शाम 7 बजे के बाहर कोई कॉल या मैसेज नहीं भेजा जा सकता। साथ ही सप्ताह में अधिकतम 3 संपर्क की सीमा है, और डिस्प्यूट, हार्डशिप या वेरिफिकेशन पेंडिंग होने पर ऑटोमैटिक होल्ड लग जाता है। हर एक्शन ऑडिट ट्रेल में सुरक्षित रहता है।`
      : `Recover-IQ enforces RBI fair-practice rules deterministically: outbound contact is strictly blocked outside 08:00 to 19:00 IST, capped at 3 nudges per week, and automatically paused on Dispute Holds, Hardship Reviews, or Pending Payment Verification. Every action is logged in the immutable audit trail.`;
  }

  if (q.includes("demo") || q.includes("journey") || q.includes("salary") || q.includes("जर्नी") || q.includes("डेमो")) {
    return lang === "hi"
      ? `पोर्टल में तीन मुख्य डेमो जर्नी हैं: पहला, CASE-101 सैलरी डिले — जहां AI कारण समझकर प्रॉमिस-टू-पे सेट करता है। दूसरा, CASE-102 ऑलरेडी पेड — जहां पेमेंट-ट्रुथ गेट रिमाइंडर रोकता है। तीसरा, CASE-103 डिस्प्यूटेड अमाउंट — जहां तुरंत डिस्प्यूट होल्ड लगकर केस ह्यूमन रिव्यू में जाता है।`
      : `Our three core demo journeys are: Journey 1, CASE-101 Salary Delay, where AI classifies the timing reason and sets a Promise-to-Pay without field escalation; Journey 2, CASE-102 Already Paid, where the Payment-Truth Gate suppresses reminders; and Journey 3, CASE-103 Disputed Amount, which triggers a Dispute Hold and human grievance review.`;
  }

  if (q.includes("offline") || q.includes("field") || q.includes("agent") || q.includes("फील्ड") || q.includes("ऑफलाइन")) {
    return lang === "hi"
      ? `फील्ड एजेंट ऐप में कमजोर नेटवर्क के लिए ऑफलाइन सिंक क्यू है। एजेंट ऑफलाइन विजिट लॉग कर सकते हैं और नेटवर्क आने पर एक क्लिक में सिंक कर सकते हैं। दोबारा विजिट करने पर कारण लिखना अनिवार्य है, और लीडरबोर्ड पूरी तरह असली डेटा पर आधारित है।`
      : `The Field Agent App supports weak-connectivity areas with an Offline Sync Queue. Agents can log visits offline and sync idempotently later. Repeat visits require a documented reason, PII is masked by default, and the Agent Leaderboard uses real verified metrics only.`;
  }

  return explainRoute(ctx, lang);
}

export function formatAuditEventForVoice(ev: AuditEvent, lang: VoiceLang): string {
  const actionLower = ev.action.toLowerCase();

  if (actionLower.includes("blocked")) {
    return lang === "hi"
      ? `अलर्ट (${ev.caseId}): RBI या पेमेंट गाइडलाइंस के कारण आउटबाउंड मैसेज ब्लॉक कर दिया गया है।`
      : `Guardrail Alert on ${ev.caseId}: Outbound contact was blocked automatically to stay RBI compliant.`;
  }
  if (actionLower.includes("posted & reconciled")) {
    return lang === "hi"
      ? `पेमेंट अपडेट (${ev.caseId}): पेमेंट वेरिफाई और रिकन्साइल हो गया है। लोन स्टेटस अपडेट कर दिया गया है।`
      : `Payment Reconciled on ${ev.caseId}: Gateway confirmed settlement and updated the loan account.`;
  }
  if (actionLower.includes("payment state")) {
    return lang === "hi"
      ? `पेमेंट-ट्रुथ अपडेट (${ev.caseId}): स्थिति अब ${ev.afterState} है। कन्फर्म होने तक रिमाइंडर रुके रहेंगे।`
      : `Payment Truth update on ${ev.caseId}: Status is now ${ev.afterState}. Reminders remain suppressed.`;
  }
  if (actionLower.includes("dispute")) {
    return lang === "hi"
      ? `डिस्प्यूट अपडेट (${ev.caseId}): ${ev.afterState}। ग्राहक सुरक्षा के लिए कलेक्शन प्रेशर रोक दिया गया है।`
      : `Dispute update on ${ev.caseId}: State moved to ${ev.afterState}. Collection pressure paused.`;
  }
  if (actionLower.includes("flexible emi")) {
    return lang === "hi"
      ? `फ्लेक्सिबल EMI अपडेट (${ev.caseId}): ${ev.action}।`
      : `Flexible EMI update on ${ev.caseId}: ${ev.action}.`;
  }
  if (actionLower.includes("synced offline") || actionLower.includes("field visit")) {
    return lang === "hi"
      ? `फील्ड विजिट सिंक (${ev.caseId}): ${ev.actor} द्वारा विजिट रिकॉर्ड अपडेट किया गया।`
      : `Field Visit update on ${ev.caseId}: ${ev.actor} synced visit outcome to the shared case.`;
  }

  return lang === "hi"
    ? `सिस्टम एक्शन (${ev.caseId}): ${ev.action}।`
    : `Portal Action on ${ev.caseId}: ${ev.action}.`;
}
