import { useState, useEffect } from "react";

// ── Airtable ──────────────────────────────────────────────────────────────────
const AIRTABLE_TOKEN   = import.meta.env.VITE_AIRTABLE_TOKEN;
const AIRTABLE_BASE_ID = import.meta.env.VITE_AIRTABLE_BASE_ID;
export async function postToAirtable(table, fields) {
  try {
    await fetch(`https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(table)}`, {
      method:"POST", headers:{"Authorization":`Bearer ${AIRTABLE_TOKEN}`,"Content-Type":"application/json"},
      body:JSON.stringify({records:[{fields}]}),
    });
  } catch(e){console.error("Airtable:",e);}
}

// ── TTS ───────────────────────────────────────────────────────────────────────
export function detectPlatform(){const ua=navigator.userAgent;if(/iPad|iPhone|iPod/.test(ua))return"ios";if(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)return"ios";if(/Macintosh|Mac OS X/.test(ua))return"mac";if(/Windows/.test(ua))return"windows";return"other";}
function getPreferredVoice(voices){const p=detectPlatform();if(p==="ios")return voices.find(v=>/daniel/i.test(v.name)&&/en/i.test(v.lang))||voices.find(v=>/karen|samantha|moira/i.test(v.name))||voices.find(v=>v.lang==="en-GB")||voices.find(v=>v.lang==="en-US")||voices[0];return voices.find(v=>/gordon/i.test(v.name)&&/en/i.test(v.lang))||voices.find(v=>/gordon/i.test(v.name))||voices.find(v=>/daniel|oliver|arthur/i.test(v.name))||voices.find(v=>v.lang==="en-GB")||voices.find(v=>v.lang==="en-US")||voices[0];}
export function speakText(text,onStart,onEnd){if(!window.speechSynthesis)return;window.speechSynthesis.cancel();const voices=window.speechSynthesis.getVoices();const utt=new SpeechSynthesisUtterance(text);utt.rate=0.78;utt.pitch=0.85;utt.volume=1.0;const pref=getPreferredVoice(voices);if(pref)utt.voice=pref;utt.onstart=onStart||(()=>{});utt.onend=onEnd||(()=>{});utt.onerror=onEnd||(()=>{});window.speechSynthesis.speak(utt);}
