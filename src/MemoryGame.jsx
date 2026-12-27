import { useState, useEffect, useRef } from "react";
import { postToAirtable, detectPlatform, speakText } from "./shared.jsx";
import { useTheme, ThemeButton, BackButton, GameBar, GameHome, Star } from "./ui.jsx";
import "./memory.css";

// ── MEMORY PAIR MATCH ─────────────────────────────────────────────────────────
const MEMORY_TTS=`Welcome to Memory Pair Match. You'll see a grid of face-down cards — each one has a hidden picture. Tap a card to flip it, then tap another to try to find its match. If they match, they stay face-up. If they don't, they'll flip back over. Try to remember where each card is and find all the pairs in as few attempts as possible. The fewer attempts you use, the more stars you earn. Take your time — there's no timer. Tap Start Game when you're ready.`;
const MEMORY_BYE=`Excellent work. You found all the pairs — that's your memory working exactly as it should. Come back whenever you'd like to play again.`;

// Card pictures, drawn on a 100×100 grid. Outlines and shapes differ as well as colour.
const L={stroke:"#1f2a37",strokeWidth:4,strokeLinejoin:"round",strokeLinecap:"round"},INK="#1f2a37",NONE={fill:"none"};
const PICTURES={
  dog:<><path d="M26 34c0-16 48-16 48 0v28c0 18-10 28-24 28S26 80 26 62z" fill="#c4713f"/><path d="M28 26C10 22 6 44 14 62c4 8 12 6 14-4zM72 26c18-4 22 18 14 36-4 8-12 6-14-4z" fill="#7a3a1c"/><ellipse cx="50" cy="68" rx="15" ry="13" fill="#fffdf6"/><path d="M43 60h14l-7 8zM39 46v2M61 46v2" fill={INK} strokeWidth="6"/></>,
  cat:<><path d="M18 52 20 12l20 14h20l20-14 2 40c0 24-14 36-32 36S18 76 18 52z" fill="#e3a92f"/><path d="M36 48v4M64 48v4" strokeWidth="7"/><path d="M45 61h10l-5 6z" fill={INK}/><path d="M50 67v5c-3 5-9 4-10 1M50 72c3 5 9 4 10 1M4 56l18 3M4 70l18-3M96 56l-18 3M96 70l-18-3" {...NONE}/></>,
  tree:<><path d="M43 74h14v20H43z" fill="#8a5a36"/><path d="M50 6l22 28H62l20 24H68l18 20H14l18-20H18l20-24H28z" fill="#2f7d5f"/></>,
  microscope:<><path d="M20 92h60v-8H20z" fill="#1d4e66"/><path d="M58 28c24 6 26 40 4 56H48" {...NONE} strokeWidth="13"/><path d="M58 28c24 6 26 40 4 56H48" {...NONE} stroke="#5b93ad" strokeWidth="6"/><path d="M30 66h30" strokeWidth="9"/><path d="M36 14l18-8 16 36-18 8z" fill="#5b93ad"/><path d="M50 50l13-6 4 9-13 6z" fill="#1d4e66"/></>,
  sunflower:<><path d="M50 58v36M50 84c-14 0-20-8-20-14 12 0 20 4 20 14z" fill="#2f7d5f"/>{[0,45,90,135,180,225,270,315].map(a=><ellipse key={a} cx="50" cy="16" rx="9" ry="13" fill="#f3c75a" transform={`rotate(${a} 50 38)`}/>)}<circle cx="50" cy="38" r="13" fill="#7a3a1c"/></>,
  butterfly:<><path d="M48 46C36 14 6 12 8 34c1 14 18 20 40 16M52 46c12-32 42-34 40-12-1 14-18 20-40 16" fill="#e58257"/><path d="M48 52C26 50 14 64 22 78c8 12 24 2 26-22M52 52c22-2 34 12 26 26-8 12-24 2-26-22" fill="#f3c75a"/><path d="M50 34v44" strokeWidth="9"/><path d="M50 34c-2-10-8-16-14-18M50 34c2-10 8-16 14-18" {...NONE}/></>,
  cow:<><path d="M24 26C10 24 4 32 8 42c8 4 14 2 18-4zM76 26c14-2 20 6 16 16-8 4-14 2-18-4z" fill="#fffdf6"/><path d="M30 20C24 16 22 10 24 4c8 2 14 8 16 14M70 20c6-4 8-10 6-16-8 2-14 8-16 14" fill="#e6d3a8"/><path d="M26 34c0-22 48-22 48 0v34H26z" fill="#fffdf6"/><path d="M56 19c14 2 18 8 18 18v16c-14 2-22-14-18-34z" fill={INK}/><ellipse cx="50" cy="74" rx="29" ry="17" fill="#f0a3a0"/><path d="M40 74v2M60 74v2" strokeWidth="7"/><path d="M38 44v3" strokeWidth="7"/><path d="M62 43v3" stroke="#fffdf6" strokeWidth="7"/></>,
  key:<><path d="M50 44v46h20V78H58v-6h9V61h-9V44z" fill="#e3a92f"/><circle cx="50" cy="28" r="21" fill="#e3a92f"/><circle cx="50" cy="26" r="8" fill="var(--face)"/></>,
  wave:<><path d="M6 82C8 40 32 14 60 16c22 2 32 18 28 32-10-10-26-8-28 6-2 16 14 24 34 22v14H6z" fill="#3a86a8"/><path d="M24 74c4-24 16-38 32-42" {...NONE} stroke="#fffdf6" strokeWidth="6"/></>,
  apple:<><path d="M50 32c-26-14-42 4-38 28 3 20 16 36 28 32 6-2 14-2 20 0 12 4 25-12 28-32 4-24-12-42-38-28z" fill="#c43a34"/><path d="M50 32c0-10 2-18 8-24" {...NONE}/><path d="M56 22c4-12 16-14 26-12-2 12-14 18-26 12z" fill="#2f7d5f"/></>,
  parrot:<><path d="M52 66l22 30-28-14z" fill="#1d4e66"/><path d="M30 34C30 8 70 4 74 36c3 28-8 48-26 48S30 58 30 34z" fill="#2f9d6a"/><path d="M50 46c18-4 24 8 20 24-4 8-12 12-18 10-8-10-8-24-2-34z" fill="#c43a34"/><path d="M32 26C16 24 12 38 20 50c4-6 8-8 14-8z" fill="#f3c75a"/><circle cx="44" cy="28" r="8" fill="#fffdf6"/><circle cx="43" cy="28" r="2" fill={INK}/></>,
  "first aid cross":<><rect x="8" y="8" width="84" height="84" rx="16" fill="#2f7d5f"/><path d="M40 22h20v18h18v20H60v18H40V60H22V40h18z" fill="#fffdf6"/></>,
};
const NAMES=Object.keys(PICTURES),TOTAL=NAMES.length;
const an=name=>`${/^[aeiou]/.test(name)?"an":"a"} ${name}`;
const RANKS=["Forgetful Fawn","Curious Cub","Sharp Eye","Memory Keeper","Pattern Finder","Steel Trap Mind"];
const starsFor=moves=>moves<=TOTAL+2?3:moves<=TOTAL+6?2:1;
const deal=()=>[...NAMES,...NAMES].sort(()=>Math.random()-0.5).map((name,id)=>({id,name,up:false,matched:false}));
const Picture=({name})=><svg aria-hidden="true" viewBox="0 0 100 100"><g {...L}>{PICTURES[name]}</g></svg>;
const CardBack=()=><svg aria-hidden="true" viewBox="0 0 80 110" preserveAspectRatio="xMidYMid slice"><path d="M40 18l27 37-27 37-27-37z" fill="#e3a92f"/><circle cx="40" cy="55" r="11" fill="#a63d2a"/></svg>;
const START_HINT="Tap any card to turn it over.";

export default function MemoryGame({onBack}){
  const[theme,toggleTheme]=useTheme();
  const[cards,setCards]=useState(deal),[picked,setPicked]=useState([]),[moves,setMoves]=useState(0),[wins,setWins]=useState(0);
  const[screen,setScreen]=useState("home"),[hint,setHint]=useState(START_HINT);
  const ss=useRef(Date.now()),timers=useRef([]);
  const matches=cards.filter(c=>c.matched).length/2;

  const later=(fn,ms)=>timers.current.push(setTimeout(fn,ms));
  const clearTimers=()=>{timers.current.forEach(clearTimeout);timers.current=[];};
  useEffect(()=>clearTimers,[]);
  useEffect(()=>{window.scrollTo(0,0);},[screen]);

  // Clearing timers stops a pending flip from the old deal landing on the new one.
  const start=()=>{clearTimers();window.speechSynthesis?.cancel();setCards(deal());setPicked([]);setMoves(0);setHint(START_HINT);ss.current=Date.now();setScreen("game");};
  const finish=m=>{
    const now=new Date();
    postToAirtable("Memory Pair Match",{Date:now.toLocaleDateString(),Time:now.toLocaleTimeString(),Game:"Memory Pair Match",Type:"session",Score:starsFor(m),Total:3,"Duration (s)":Math.round((Date.now()-ss.current)/1000),Moves:m,Matches:TOTAL,"Ease Rating":"—","Enjoy Rating":"—",Platform:detectPlatform()});
    later(()=>speakText(MEMORY_BYE,null,null),600);
    setWins(w=>w+1);
    later(()=>setScreen("done"),1000);
  };
  const flip=card=>{
    if(card.up||card.matched||picked.length>=2)return;
    setCards(cs=>cs.map(c=>c.id===card.id?{...c,up:true}:c));
    if(picked.length===0){setPicked([card]);setHint(`You found ${an(card.name)}. Now find its pair.`);return;}
    const pair=[picked[0],card],ids=pair.map(c=>c.id),m=moves+1;
    setPicked(pair);setMoves(m);
    if(pair[0].name===card.name){
      setHint(`A pair! You matched the ${card.name}.`);
      later(()=>{setCards(cs=>cs.map(c=>ids.includes(c.id)?{...c,matched:true}:c));setPicked([]);if(matches+1===TOTAL)finish(m);},400);
    }else{
      setHint(`Not a pair: ${an(pair[0].name)} and ${an(card.name)}.`);
      later(()=>{setCards(cs=>cs.map(c=>ids.includes(c.id)?{...c,up:false}:c));setPicked([]);},1000);
    }
  };

  if(screen==="home")return <GameHome title="Memory Pair Match" lede="Flip cards and find the matching pairs to train your memory." art={<div className="mem-fan"><Picture name="sunflower"/><Picture name="sunflower"/></div>} tts={MEMORY_TTS}
    steps={["Tap any card to turn it over","Remember where each picture is","Find its pair, and both cards stay face up","Fewer moves earn more stars"]} startLabel="Start game" onStart={start} onBack={onBack} note={`No time limit · Find all ${TOTAL} pairs`}/>;
  if(screen==="done"){
    const stars=starsFor(moves);
    return(<main className="cg" data-theme={theme}><div className="cg-home">
      <ThemeButton theme={theme} onToggle={toggleTheme}/>
      <h1>All pairs found!</h1>
      <div className="cg-stars" role="img" aria-label={`${stars} of 3 stars`}>{[1,2,3].map(i=><Star key={i} on={i<=stars}/>)}</div>
      <p className="cg-lede">{moves} moves. {stars===3?"Outstanding memory!":stars===2?"Well played!":"Good effort. Practice makes perfect!"}</p>
      <p>Your rank: <strong>{RANKS[Math.min(wins,RANKS.length-1)]}</strong><br/>Games completed: {wins}</p>
      <div className="cg-row"><button type="button" className="cg-btn cg-btn-main" onClick={start}>Play again</button><BackButton onBack={onBack}/></div>
    </div></main>);
  }
  return(<main className="cg mem" data-theme={theme}>
    <GameBar title="Memory Pair Match" stat={[`${matches} of ${TOTAL} pairs`,`${moves} ${moves===1?"move":"moves"}`]} onBack={onBack} readText={`${hint} You have found ${matches} of ${TOTAL} pairs.`}/>
    <div className="mem-table">
      <p className="mem-hint" role="status">{hint}</p>
      <div className="mem-grid">{cards.map((c,i)=>{
        const face=c.up||c.matched;
        return(<button type="button" key={c.id} className={`mem-card${c.matched?" matched":c.up?" up":""}`} onClick={()=>flip(c)} aria-disabled={face} aria-label={`Card ${i+1}, ${face?c.name+(c.matched?", matched":""):"face down"}`}>
          {face?<Picture name={c.name}/>:<CardBack/>}
          {c.matched&&<svg className="mem-tick" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#1f5f4a"/><path d="M6.5 12.5l4 4 7-8" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg>}
        </button>);
      })}</div>
      <div className="mem-foot"><p>{TOTAL+2} moves or fewer earns 3 stars</p><button type="button" className="cg-btn" onClick={start}>Start again</button><ThemeButton theme={theme} onToggle={toggleTheme}/></div>
    </div>
  </main>);
}
