import { useState } from "react";
import { GameHome } from "./ui.jsx";
import { useQuiz, QuizPage, QuizDone, Answers, spokenOptions, shuffle } from "./quiz.jsx";
import "./pattern.css";

// ── PATTERN COMPLETION ────────────────────────────────────────────────────────
const PAT_TTS=`Hey, welcome. You'll see four shapes in a row and your job is to figure out what comes fifth. Each puzzle has a pattern — could be the colours, could be the shapes, could be both. You get two tries per puzzle, no timer, no rush. After each one we'll walk through exactly what the pattern was. Tap Start Puzzles when you're ready.`;
const PAT_BYE=`And that's a wrap. You made it through all ten puzzles. Every one of those patterns took real focus to work through. Come back whenever you're ready for another round.`;
const COLORS={red:{fill:"#c43a34",label:"Red"},blue:{fill:"#3a86c8",label:"Blue"},yellow:{fill:"#f6d04d",label:"Yellow"},green:{fill:"#2f9d6a",label:"Green"},purple:{fill:"#8a55b0",label:"Purple"},orange:{fill:"#ee8a3c",label:"Orange"}};
const CK=Object.keys(COLORS),SHAPES=["circle","square","triangle","diamond","star","hexagon"],SIZES=["small","medium","large"];
const RANKS=[[0,"Pattern Novice"],[4,"Shape Spotter"],[8,"Sequence Thinker"],[13,"Logic Analyst"],[18,"Pattern Strategist"],[23,"Visual Mastermind"],[28,"Grand Pattern Master"]];
const sh=shuffle,pk=(a,n)=>sh(a).slice(0,n),rnd=a=>a[Math.floor(Math.random()*a.length)],cyc=(a,i)=>a[i%a.length];
function genL1(){const shape=rnd(SHAPES),[c1,c2]=pk(CK,2),C1=COLORS[c1].label,C2=COLORS[c2].label;const pats=[{seq:[c1,c1,c2,c2,c1],ex:`The colours move in pairs — two ${C1}s, then two ${C2}s, then back to ${C1}.`},{seq:[c1,c2,c1,c2,c1],ex:`Straight alternation: ${C1}, ${C2}, ${C1}, ${C2} — the fifth has to be ${C1}.`},{seq:[c1,c2,c2,c1,c2],ex:`Block ${C1}–${C2}–${C2} repeats. Position five follows as ${C2}.`},{seq:[c1,c1,c1,c2,c1],ex:`Three ${C1}s, then one ${C2} break, then it resets to ${C1}.`}];const ch=rnd(pats);const tiles=ch.seq.map(color=>({shape,color,size:"medium"}));return{label:`Color Seq — ${shape}`,shown:tiles.slice(0,4),answer:tiles[4],wrongs:pk(CK.filter(c=>c!==tiles[4].color),2).map(color=>({shape,color,size:"medium"})),rule:"What colour completes the pattern?",explanation:ch.ex};}
function genL2(){const[s1,s2]=pk(SHAPES,2),[c1,c2]=pk(CK,2);const S1=s1[0].toUpperCase()+s1.slice(1),S2=s2[0].toUpperCase()+s2.slice(1),C1=COLORS[c1].label,C2=COLORS[c2].label;const seq=[{shape:s1,color:c1},{shape:s2,color:c2},{shape:s1,color:c1},{shape:s2,color:c2},{shape:s1,color:c1}].map(t=>({...t,size:"medium"}));return{label:`Shape+Color — ${S1}`,shown:seq.slice(0,4),answer:seq[4],wrongs:sh([{shape:s1,color:c2,size:"medium"},{shape:s2,color:c1,size:"medium"}]).slice(0,2),rule:"Which shape and colour comes next?",explanation:`Shape and colour swap together as a pair: ${S1}+${C1}, then ${S2}+${C2}, then back again. The fifth slot is a ${C1} ${S1}.`};}
function genL3(){const shape=rnd(SHAPES),S=shape[0].toUpperCase()+shape.slice(1),colors=pk(CK,3),seq=[0,1,2,3,4].map(i=>({shape,color:cyc(colors,i),size:cyc(SIZES,i)}));const ans=seq[4];const[C0,C1,C2]=colors.map(c=>COLORS[c].label);return{label:`Multi-Rule — ${S}`,shown:seq.slice(0,4),answer:ans,wrongs:[{shape,color:cyc(colors,4),size:SIZES[(SIZES.indexOf(ans.size)+1)%3]},{shape,color:colors[(colors.indexOf(ans.color)+1)%3],size:ans.size}],rule:"Shape, colour AND size follow a pattern — what's next?",explanation:`Three things at once here. Shape: always a ${S}. Colour goes ${C0}, ${C1}, ${C2}, then repeats. Size goes small, medium, large, then repeats. Position five is a ${ans.size} ${COLORS[ans.color].label} ${S}.`};}
const PGENS=[genL1,genL1,genL2,genL2,genL3,genL3,genL1,genL2,genL3,genL2],LEVELS=new Map([[genL1,"Level 1: colours"],[genL2,"Level 2: shape and colour"],[genL3,"Level 3: shape, colour and size"]]);

const cap=s=>s[0].toUpperCase()+s.slice(1);
const ring=(n,r2)=>Array.from({length:n},(_,i)=>{const a=i*2*Math.PI/n-Math.PI/2,r=i%2&&r2?r2:43;return `${50+r*Math.cos(a)},${50+r*Math.sin(a)}`;}).join(" ");
const OUTLINES={circle:<circle cx="50" cy="50" r="42"/>,square:<rect x="11" y="11" width="78" height="78" rx="6"/>,triangle:<path d="M50 8 94 88H6z"/>,diamond:<path d="M50 5 88 50 50 95 12 50z"/>,star:<polygon points={ring(10,19)}/>,hexagon:<polygon points={ring(6)}/>};
const Shape=({tile})=><span className={`pt-shape ${tile.size}`}><svg aria-hidden="true" viewBox="0 0 100 100"><g fill={COLORS[tile.color].fill} stroke="#1f2a37" strokeWidth="6" strokeLinejoin="round">{OUTLINES[tile.shape]}</g></svg></span>;
// Colours are always named, so nobody has to tell two hues apart to play.
const nameOf=(t,sized)=>`${sized?t.size+" ":""}${COLORS[t.color].label.toLowerCase()}`;
const Tile=({tile,sized})=><><Shape tile={tile}/><span className="pt-name">{cap(nameOf(tile,sized))}<span className="cg-sr"> {tile.shape}</span></span></>;

export default function PatternGame({onBack}){
  const[puzzles]=useState(()=>PGENS.map(gen=>{const p=gen(),options=shuffle([p.answer,...p.wrongs]);return{...p,level:LEVELS.get(gen),sized:gen===genL3,options,correct:options.indexOf(p.answer)};}));
  const quiz=useQuiz({game:"Pattern Completion",items:puzzles,labelOf:p=>p.label,answerOf:p=>p.correct,bye:PAT_BYE});
  const p=quiz.item,say=t=>`${nameOf(t,p.sized)} ${t.shape}`;
  if(quiz.screen==="home")return <GameHome title="Pattern Completion" lede="A visual logic puzzle for the sharp, reasoning mind." art={<svg aria-hidden="true" viewBox="0 0 220 64"><g stroke="#1f2a37" strokeWidth="4" strokeLinejoin="round"><circle cx="32" cy="32" r="26" fill="#c43a34"/><path d="M84 6h52v52H84z" fill="#2f9d6a"/><path d="M188 4l28 54h-56z" fill="#3a86c8"/></g></svg>} tts={PAT_TTS}
    steps={["Look at the four tiles in the tray","Work out the rule: colour, shape or size","Pick the tile that comes fifth","You get 2 attempts, then we explain the rule"]} startLabel="Start puzzles" onStart={quiz.start} onBack={onBack} note="No time limits · 2 attempts · Up to 3 stars per puzzle"/>;
  if(quiz.screen==="done")return <QuizDone quiz={quiz} heading="All puzzles done" ranks={RANKS} stars onBack={onBack}/>;
  const result=quiz.firstTry?"Perfect, first try!":quiz.solved?"Correct on the second try!":`The answer was ${"ABC"[p.correct]}, the ${say(p.answer)}`;
  return(<QuizPage className="pt" title="Pattern Completion" noun="Puzzle" quiz={quiz} onBack={onBack} result={result} explanation={p.explanation}
    question={`${p.shown.map((t,i)=>`${i+1}, ${say(t)}`).join(". ")}. ${p.rule} ${spokenOptions(p.options.map(say))}`}>
    <div className="pt-box">
      <h2 className="pt-level" ref={quiz.headingRef} tabIndex={-1}>{p.level}</h2>
      <ol className="pt-tray">{p.shown.map((t,i)=><li key={i}><b aria-hidden="true">{i+1}</b><Tile tile={t} sized={p.sized}/></li>)}
        <li className={quiz.locked?"":"pt-gap"}><b aria-hidden="true">5</b>{quiz.locked?<Tile tile={p.answer} sized={p.sized}/>:<><span className="pt-q" aria-hidden="true">?</span><span className="cg-sr">Missing tile</span></>}</li></ol>
      <div className="pt-panel">
        <h3 className="cg-ask">{p.rule}</h3>
        <Answers quiz={quiz} className="pt-options" options={p.options.map(t=><Tile tile={t} sized={p.sized}/>)} result={result} explanation={p.explanation} nextLabel="Next puzzle" stars/>
      </div>
    </div>
  </QuizPage>);
}
