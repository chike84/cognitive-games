import { useState, useEffect } from "react";

// ── Airtable (via /api/log, which holds the token) ────────────────────────────
// Records posted in the same tick are sent as one request per table.
const pending=new Map();
export function postToAirtable(table, fields) {
  if(pending.size===0)queueMicrotask(flushResults);
  if(!pending.has(table))pending.set(table,[]);
  pending.get(table).push(fields);
}
function flushResults(){
  const batches=[...pending];
  pending.clear();
  for(const[table,records]of batches)sendResults(table,records);
}
async function sendResults(table, records) {
  try {
    const res=await fetch("/api/log",{
      method:"POST", headers:{"Content-Type":"application/json"}, keepalive:true,
      body:JSON.stringify({table,records}),
    });
    if(!res.ok)console.error(`Saving results failed: HTTP ${res.status}`);
  } catch(e){console.error("Saving results failed:",e);}
}

// ── TTS ───────────────────────────────────────────────────────────────────────
export function detectPlatform(){const ua=navigator.userAgent;if(/iPad|iPhone|iPod/.test(ua))return"ios";if(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)return"ios";if(/Macintosh|Mac OS X/.test(ua))return"mac";if(/Windows/.test(ua))return"windows";return"other";}
function getPreferredVoice(voices){const p=detectPlatform();if(p==="ios")return voices.find(v=>/daniel/i.test(v.name)&&/en/i.test(v.lang))||voices.find(v=>/karen|samantha|moira/i.test(v.name))||voices.find(v=>v.lang==="en-GB")||voices.find(v=>v.lang==="en-US")||voices[0];return voices.find(v=>/gordon/i.test(v.name)&&/en/i.test(v.lang))||voices.find(v=>/gordon/i.test(v.name))||voices.find(v=>/daniel|oliver|arthur/i.test(v.name))||voices.find(v=>v.lang==="en-GB")||voices.find(v=>v.lang==="en-US")||voices[0];}
export function speakText(text,onStart,onEnd){if(!window.speechSynthesis)return;window.speechSynthesis.cancel();const voices=window.speechSynthesis.getVoices();const utt=new SpeechSynthesisUtterance(text);utt.rate=0.78;utt.pitch=0.85;utt.volume=1.0;const pref=getPreferredVoice(voices);if(pref)utt.voice=pref;utt.onstart=onStart||(()=>{});utt.onend=onEnd||(()=>{});utt.onerror=onEnd||(()=>{});window.speechSynthesis.speak(utt);}
