import { useState, useEffect } from "react";
import { speakText, postToAirtable } from "./shared.jsx";
import "./theme.css";

// Follows the device's light/dark setting until the player picks one, then remembers the choice.
const THEME_KEY="hubTheme",DARK_QUERY="(prefers-color-scheme: dark)";
function savedTheme(){try{const t=localStorage.getItem(THEME_KEY);return t==="dark"||t==="light"?t:null;}catch{return null;}}
export function useTheme(){
  const[choice,setChoice]=useState(savedTheme);
  const[deviceDark,setDeviceDark]=useState(()=>window.matchMedia(DARK_QUERY).matches);
  useEffect(()=>{
    const q=window.matchMedia(DARK_QUERY),onChange=e=>setDeviceDark(e.matches);
    q.addEventListener("change",onChange);
    return()=>q.removeEventListener("change",onChange);
  },[]);
  const theme=choice||(deviceDark?"dark":"light");
  const toggle=()=>{const next=theme==="dark"?"light":"dark";setChoice(next);try{localStorage.setItem(THEME_KEY,next);}catch{}};
  return[theme,toggle];
}
export function ThemeButton({theme,onToggle}){
  return(<button type="button" className="cg-theme" onClick={onToggle}>
    <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.5"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>
    {theme==="dark"?"Switch to light colours":"Switch to dark colours"}
  </button>);
}

// Speaks `text`; stops if the text changes or the button goes away.
function useSpeech(text){
  const[speaking,setSpeaking]=useState(false);
  useEffect(()=>()=>{window.speechSynthesis?.cancel();setSpeaking(false);},[text]);
  const toggle=()=>{
    if(speaking){window.speechSynthesis.cancel();setSpeaking(false);return;}
    speakText(text,()=>setSpeaking(true),()=>setSpeaking(false));
  };
  return[speaking,toggle];
}
const SpeakIcon=({speaking})=><svg aria-hidden="true" viewBox="0 0 24 24">{speaking
  ?<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>
  :<><path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.7 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/></>}</svg>;
export function ListenButton({text}){
  const[speaking,toggle]=useSpeech(text);
  return(<button type="button" className="cg-listen" onClick={toggle}>
    <SpeakIcon speaking={speaking}/>
    <span><strong>{speaking?"Tap to stop":"Tap here first"}</strong><span>{speaking?"Playing the instructions":"Hear how to play"}</span></span>
  </button>);
}
function ReadButton({text}){
  const[speaking,toggle]=useSpeech(text);
  return <button type="button" className="cg-btn cg-read" onClick={toggle}><SpeakIcon speaking={speaking}/><span>{speaking?"Stop reading":"Read to me"}</span></button>;
}

export const BackButton=({onBack})=><button type="button" className="cg-btn" onClick={onBack}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/></svg>Games</button>;
export function GameBar({title,stat,readText,onBack}){
  return(<header className="cg-bar">
    <BackButton onBack={onBack}/>
    <div className="cg-bar-title"><h1>{title}</h1><p>{stat.map(x=><span key={x}>{x}</span>)}</p></div>
    <ReadButton text={readText}/>
  </header>);
}

export function GameHome({title,lede,art,tts,steps,startLabel,onStart,onBack,note,children}){
  const[theme,toggle]=useTheme();
  return(<main className="cg" data-theme={theme}><div className="cg-home">
    <ThemeButton theme={theme} onToggle={toggle}/>
    <div className="cg-home-art">{art}</div>
    <h1>{title}</h1>
    <p className="cg-lede">{lede}</p>
    <ListenButton text={tts}/>
    <p>We'll walk you through everything before you start.</p>
    <ol className="cg-steps">{steps.map(s=><li key={s}>{s}</li>)}</ol>
    {children}
    <div className="cg-row"><button type="button" className="cg-btn cg-btn-main" onClick={onStart}>{startLabel}</button><BackButton onBack={onBack}/></div>
    <p>{note}</p>
  </div></main>);
}

// A pick-one group of settings; options are [value, title, description].
export function Choice({name,legend,options,value,onChange}){
  return(<fieldset className="cg-choice"><legend>{legend}</legend>{options.map(([v,title,desc])=>(
    <label key={v}><input type="radio" name={name} checked={value===v} onChange={()=>onChange(v)}/><span><strong>{title}</strong>{desc}</span></label>
  ))}</fieldset>);
}

export const Stars=({count})=><div className="cg-stars" role="img" aria-label={`${count} of 3 stars`}>{[1,2,3].map(i=><Star key={i} on={i<=count}/>)}</div>;
export const Star=({on})=><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8l-6.3 3.6 1.5-7.1L1.8 9.4 9 8.6z" fill={on?"#e3a92f":"none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeDasharray={on?undefined:"2.5 2"}/></svg>;
const MOUTHS=["M7 17.500c3-4 7-4 10 0","M7.500 16.500c3-2 6-2 9 0","M7.500 15.500h9","M7.500 14.500c3 2.500 6 2.500 9 0","M6.500 13.500c2 6 9 6 11 0z"];
const Face=({level})=><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.500" fill="#e3a92f" stroke="#1f2a37" strokeWidth="1.500"/><circle cx="8.500" cy="9.500" r="1.400" fill="#1f2a37"/><circle cx="15.500" cy="9.500" r="1.400" fill="#1f2a37"/><path d={MOUTHS[level]} fill={level===4?"#1f2a37":"none"} stroke="#1f2a37" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round"/></svg>;
function Rating({name,legend,labels,faces,value,onChange}){
  return(<fieldset className="cg-rate"><legend>{legend}</legend><div>{labels.map((l,i)=>(
    <label key={l}><input type="radio" name={name} checked={value===i+1} onChange={()=>onChange(i+1)}/>{faces?<Face level={i}/>:<strong aria-hidden="true">{i+1}</strong>}{l}</label>
  ))}</div></fieldset>);
}
// End-of-game feedback. `children` is the result shown above the questions.
export function Feedback({gameName,onBack,children}){
  const[theme,toggle]=useTheme();
  const[ease,setEase]=useState(0),[enjoy,setEnjoy]=useState(0),[sent,setSent]=useState(false),[nudge,setNudge]=useState(false);
  const submit=()=>{
    if(!ease||!enjoy){setNudge(true);return;}
    postToAirtable(gameName,{Date:new Date().toLocaleDateString(),Time:new Date().toLocaleTimeString(),Game:gameName,Type:"feedback","Ease Rating":String(ease),"Enjoy Rating":String(enjoy)});
    setSent(true);
  };
  return(<main className="cg" data-theme={theme}><div className="cg-home">
    <ThemeButton theme={theme} onToggle={toggle}/>
    {children}
    {sent?<h2 role="status">Thank you for your feedback!</h2>:<>
      <h2>Two quick questions</h2>
      <Rating name="ease" legend="How easy was this to use?" labels={["Very hard","Hard","OK","Easy","Very easy"]} value={ease} onChange={setEase}/>
      <Rating name="enjoy" legend="How did you enjoy this game?" labels={["Not at all","Not much","It was OK","I liked it","I loved it"]} faces value={enjoy} onChange={setEnjoy}/>
      <p role="status">{nudge&&(!ease||!enjoy)?"Please pick one answer for each question first.":""}</p>
    </>}
    <div className="cg-row">{!sent&&<button type="button" className="cg-btn cg-btn-main" aria-disabled={!ease||!enjoy} onClick={submit}>Send feedback</button>}<button type="button" className={`cg-btn${sent?" cg-btn-main":""}`} onClick={onBack}>{sent?"Back to games":"Skip"}</button></div>
  </div></main>);
}
