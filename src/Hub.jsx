import { useState, useEffect } from "react";
import { speakText } from "./shared.jsx";
import "./hub.css";

const HUB_TTS=`Welcome to Cognitive Games. This is a suite of brain training games designed for sharp, curious minds of all ages. There are seven games to choose from. Animal Diagnosis Challenge — clinical reasoning with real veterinary cases. Pattern Completion — visual logic puzzles across three levels. Veterinary Word Association — find the term that doesn't belong. What Would You Do — everyday decision-making stories. Memory Pair Match — a card matching memory game. Table Pool — an accessible billiards game where you drag to aim and clear the table. And Bowling — drag to aim, pull back to throw, and knock down all ten pins across a full ten-frame game. Take your time, tap any game to begin, and enjoy.`;

const INK="#1f2a37",MUSTARD="#e0a526",BRICK="#a63d2a",GREEN="#1f5f4a",NAVY="#1d4e66";

// Flat illustrations, outlined in the panel colour so overlapping shapes stay separate.
const ART={
  diagnosis:<><path d="M56 74 60 18 88 38h24l28-20 4 56c0 32-20 50-44 50S56 106 56 74z" fill={MUSTARD}/><ellipse cx="100" cy="98" rx="24" ry="17" fill="#fffdf6"/><g fill={INK} stroke="none"><circle cx="80" cy="72" r="6"/><circle cx="120" cy="72" r="6"/><path d="M93 90h14l-7 8z"/></g><path className="hub-line" d="M100 98v6M44 86l20 4M44 104l20-4M156 86l-20 4M156 104l-20-4" strokeWidth="4"/></>,
  pattern:<><circle cx="38" cy="42" r="26" fill={BRICK}/><path d="M74 16h52v52H74z" fill={GREEN}/><path d="M162 14l30 54h-60z" fill={NAVY}/><path d="M12 80h52v48H12z" fill={GREEN}/><path d="M100 78l30 50H70z" fill={NAVY}/><circle cx="162" cy="104" r="26" fill="#f3c75a"/><Letter x={162} y={118}>?</Letter></>,
  word:<><Tile x={8} y={56} fill={MUSTARD}>A</Tile><Tile x={74} y={14} fill={BRICK} color="#ffffff" tilt={10}>B</Tile><Tile x={136} y={56} fill={MUSTARD}>C</Tile><path className="hub-line" d="M4 126h192" strokeWidth="6"/></>,
  stories:<><path d="M93 10h14v120H93z" fill="#8a5a36"/><path d="M107 20h56l22 18-22 18H78V20z" fill={MUSTARD}/><path d="M93 66H42L20 84l22 18h80V66z" fill={BRICK}/><path className="hub-line" d="M60 130h80" strokeWidth="6"/></>,
  memory:<><Card x={22} tilt={-10}/><Card x={106} tilt={10}/></>,
  pool:<><path d="M4 128 92 62" style={{stroke:"#8a5a36"}} strokeWidth="9"/><circle cx="128" cy="62" r="46" fill={INK}/><circle cx="120" cy="52" r="22" fill="#fffdf6" stroke="none"/><Letter x={120} y={64} size={34}>8</Letter><circle cx="68" cy="112" r="20" fill={BRICK}/></>,
  bowling:<><Pin x={112} y={8}/><Pin x={166} y={8}/><Pin x={139} y={24}/><circle cx="52" cy="90" r="38" fill={BRICK}/><g fill={INK} stroke="none"><circle cx="46" cy="72" r="5"/><circle cx="62" cy="72" r="5"/><circle cx="56" cy="86" r="5"/></g></>,
};
function Letter({x,y,size=42,color=INK,children}){return <text className="hub-letter" x={x} y={y} fontSize={size} fill={color}>{children}</text>;}
function Tile({x,y,fill,color,tilt=0,children}){return <g transform={`rotate(${tilt} ${x+28} ${y+30})`}><rect x={x} y={y} width="56" height="60" rx="8" fill={fill}/><Letter x={x+28} y={y+45} color={color}>{children}</Letter></g>;}
function Card({x,tilt}){return <g transform={`rotate(${tilt} ${x+36} 70)`}><rect x={x} y="16" width="72" height="106" rx="10" fill={NAVY}/><path d={`M${x+36} 48l7 14 15 2-11 11 3 15-14-7-14 7 3-15-11-11 15-2z`} fill="#f3c75a" stroke="none"/></g>;}
function Pin({x,y}){return <g transform={`translate(${x} ${y})`}><path d="M0 0c12 0 15 11 12 22-2 9 10 22 10 44 0 16-7 26-10 32h-24c-3-6-10-16-10-32 0-22 12-35 10-44C-15 11-12 0 0 0z" fill={NAVY}/><path d="M-12 26h24" style={{stroke:"#f3c75a"}} strokeWidth="8" strokeLinecap="butt"/></g>;}

const GAMES=[
  {id:"diagnosis",title:"Animal Diagnosis Challenge", desc:"Clinical reasoning across dogs, cats and chickens",box:"#1f5f4a",text:"#ffffff",stripe:"#e0a526",shift:0},
  {id:"pattern",  title:"Pattern Completion",         desc:"Visual logic puzzles across 3 difficulty levels", box:"#e3a92f",text:INK,      stripe:"#a63d2a",shift:22},
  {id:"word",     title:"Veterinary Word Association",desc:"Find the clinical term that doesn't belong",      box:"#a63d2a",text:"#ffffff",stripe:"#f3c75a",shift:6},
  {id:"stories",  title:"What Would You Do?",         desc:"Everyday decision-making scenarios",              box:"#1d4e66",text:"#ffffff",stripe:"#e0a526",shift:28},
  {id:"memory",   title:"Memory Pair Match",          desc:"Flip cards and find the matching pairs",          box:"#7fb3a2",text:INK,      stripe:"#a63d2a",shift:10},
  {id:"pool",     title:"Table Pool",                 desc:"Drag to aim, plan your shot, clear the table",    box:"#4a2f45",text:"#ffffff",stripe:"#e38b6d",shift:24},
  {id:"bowling",  title:"Bowling",                    desc:"Drag to aim, throw, and knock down all ten pins", box:"#e58257",text:INK,      stripe:"#1f5f4a",shift:0},
];

const RAYS=Array.from({length:12},(_,k)=>{
  const a=Math.PI+k*0.262,b=a+0.131,p=t=>`${Math.round(Math.cos(t)*600)} ${Math.round(Math.sin(t)*600)}`;
  return `M0 0L${p(a)}L${p(b)}z`;
}).join("");

// Follows the device's light/dark setting until the player picks one, then remembers the choice.
const THEME_KEY="hubTheme",DARK_QUERY="(prefers-color-scheme: dark)";
function savedTheme(){try{const t=localStorage.getItem(THEME_KEY);return t==="dark"||t==="light"?t:null;}catch{return null;}}
function useTheme(){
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

function ListenButton(){
  const[speaking,setSpeaking]=useState(false);
  useEffect(()=>()=>window.speechSynthesis?.cancel(),[]);
  const handle=()=>{
    if(speaking){window.speechSynthesis.cancel();setSpeaking(false);return;}
    speakText(HUB_TTS,()=>setSpeaking(true),()=>setSpeaking(false));
  };
  return(<button type="button" className="hub-listen" onClick={handle}>
    <svg aria-hidden="true" viewBox="0 0 24 24">{speaking
      ?<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>
      :<><path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.7 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/></>}</svg>
    <span><strong>{speaking?"Tap to stop":"Tap here first"}</strong><span>{speaking?"Playing the instructions":"Hear how to play"}</span></span>
  </button>);
}

export default function Hub({onSelect}){
  const[theme,toggleTheme]=useTheme();
  return(<main className="hub" data-theme={theme}>
    <header className="hub-lid">
      <svg className="hub-rays" aria-hidden="true" viewBox="-500 -330 1000 270" preserveAspectRatio="xMidYMax slice"><path d={RAYS}/></svg>
      <div className="hub-lid-inner">
        <svg className="hub-shapes" aria-hidden="true" viewBox="0 0 220 64"><circle cx="32" cy="32" r="30" fill="#e3a92f"/><path d="M80 2h60v60H80z" fill="#e58257"/><path d="M188 2l32 60h-64z" fill="#a9d3c5"/></svg>
        <h1>Cognitive Games</h1>
        <p>Brain training games for sharp, curious minds, designed with care for players of all ages and abilities.</p>
      </div>
    </header>
    <div className="hub-body">
      <button type="button" className="hub-theme" onClick={toggleTheme}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.5"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>
        {theme==="dark"?"Switch to light colours":"Switch to dark colours"}
      </button>
      <ListenButton/>
      <p className="hub-note">We'll walk you through everything before you start.</p>
      <h2 className="hub-sr">Choose a game</h2>
      <ul className="hub-stack">
        {GAMES.map(g=>(<li key={g.id} style={{"--shift":g.shift}}>
          <button type="button" className="hub-box" onClick={()=>onSelect(g.id)} style={{background:g.box,color:g.text}}>
            <span className="hub-art" style={{borderRightColor:g.stripe}}><svg aria-hidden="true" viewBox="0 0 200 140">{ART[g.id]}</svg></span>
            <span className="hub-label"><strong>{g.title}</strong> <span>{g.desc}</span></span>
          </button>
        </li>))}
      </ul>
      <div className="hub-shelf" aria-hidden="true"/>
      <p className="hub-note">No time limits · Large text · Accessibility first</p>
    </div>
  </main>);
}
