import { useState, useRef, useEffect } from "react";
import { postToAirtable, detectPlatform, speakText } from "./shared.jsx";
import { useTheme, ThemeButton, GameBar, Feedback, Stars } from "./ui.jsx";

export function shuffle(list){
  const a=[...list];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
export const spokenOptions=options=>options.map((o,i)=>`${"ABC"[i]}: ${o}`).join(". ")+".";
const starsFor=entry=>!entry.correct?0:entry.tries===1?3:2;

// The flow every quiz game shares: answer (with retries), explanation, next, then save the results.
export function useQuiz({game,items,labelOf,answerOf,maxTries=2,bye}){
  const[screen,setScreen]=useState("home"),[idx,setIdx]=useState(0),[tries,setTries]=useState([]),[log,setLog]=useState([]);
  const startedAt=useRef(0),shownAt=useRef(0),byeTimer=useRef(null),headingRef=useRef(null);
  const item=items[idx],answer=answerOf(item),total=items.length;
  const solved=tries.includes(answer),locked=solved||tries.length>=maxTries;
  const score=log.filter(e=>e.correct&&e.tries===1).length;

  useEffect(()=>()=>clearTimeout(byeTimer.current),[]);
  useEffect(()=>{window.scrollTo(0,0);if(screen==="game")headingRef.current?.focus({preventScroll:true});},[screen,idx]);

  const start=()=>{startedAt.current=shownAt.current=Date.now();setScreen("game");};
  const pick=i=>{
    if(locked||tries.includes(i))return;
    const now=[...tries,i],correct=i===answer;
    setTries(now);
    if(correct||now.length>=maxTries)setLog(l=>[...l,{label:labelOf(item),correct,tries:now.length,elapsed:Date.now()-shownAt.current}]);
  };
  const save=()=>{
    const now=new Date(),base={Date:now.toLocaleDateString(),Time:now.toLocaleTimeString(),Game:game};
    for(const e of log)postToAirtable(game,{...base,Type:"question",Label:e.label,Correct:e.correct?"Yes":"No",...(maxTries>1&&{Tries:e.tries}),"Elapsed (s)":Math.round(e.elapsed/1000)});
    postToAirtable(game,{...base,Type:"session",Score:score,Total:total,"Duration (s)":Math.round((Date.now()-startedAt.current)/1000),Answered:log.length,"Drop-Off":"No","Ease Rating":"—","Enjoy Rating":"—",Platform:detectPlatform()});
    byeTimer.current=setTimeout(()=>speakText(bye,null,null),600);
  };
  const next=()=>{
    if(idx+1>=total){save();setScreen("done");return;}
    shownAt.current=Date.now();setIdx(idx+1);setTries([]);
  };
  return{game,screen,item,idx,total,tries,answer,solved,locked,firstTry:solved&&tries.length===1,score,log,headingRef,start,pick,next};
}

export function QuizPage({className,title,noun,quiz,question,result,explanation,onBack,children}){
  const[theme,toggleTheme]=useTheme();
  return(<main className={`cg ${className}`} data-theme={theme}>
    <GameBar title={title} stat={[`${noun} ${quiz.idx+1} of ${quiz.total}`,`Score ${quiz.score}`]} onBack={onBack} readText={quiz.locked?`${result}. ${explanation}`:question}/>
    {children}
    <div className="cg-foot"><ThemeButton theme={theme} onToggle={toggleTheme}/></div>
  </main>);
}

const Mark=({ok})=><svg aria-hidden="true" viewBox="0 0 24 24"><path d={ok?"M5 12.5l5 5 9-11":"M6 6l12 12M18 6L6 18"} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></svg>;
export function Answers({quiz,options,className="",prompt="You have 2 attempts",result,explanation,nextLabel,stars}){
  const{tries,answer,locked,pick,next}=quiz,resultRef=useRef(null);
  // Bring the explanation and Next button into view once the question is decided.
  useEffect(()=>{
    if(!locked)return;
    const calm=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultRef.current?.scrollIntoView({block:"nearest",behavior:calm?"auto":"smooth"});
  },[locked]);
  return(<>
    <p role="status">{locked?result:tries.length?"Not quite. You have 1 more try.":prompt}</p>
    <div className={`cg-options ${className}`}>{options.map((o,i)=>{
      const right=locked&&i===answer,wrong=tries.includes(i)&&i!==answer;
      return(<button type="button" key={i} className={right?"right":wrong?"wrong":""} aria-disabled={locked||wrong} onClick={()=>pick(i)}>
        <span className="cg-letter">{right?<Mark ok/>:wrong?<Mark/>:"ABC"[i]}</span><span className="cg-option">{o}{right&&<span className="cg-sr"> (correct answer)</span>}{wrong&&<span className="cg-sr"> (not correct)</span>}</span>
      </button>);
    })}</div>
    {locked&&<section className="cg-result" ref={resultRef}>
      {stars&&<Stars count={starsFor(quiz.log[quiz.log.length-1])}/>}
      <p>{explanation}</p>
      <button type="button" className="cg-btn cg-btn-main" onClick={next}>{quiz.idx+1>=quiz.total?"See final score":nextLabel}</button>
    </section>}
  </>);
}

export function QuizDone({quiz,heading,ranks,stars,scoreText,onBack}){
  const earned=quiz.log.reduce((n,e)=>n+starsFor(e),0);
  return(<Feedback gameName={quiz.game} onBack={onBack}>
    <h1>{heading}</h1>
    <p className="cg-lede">{scoreText||<>You got <strong>{quiz.score} of {quiz.total}</strong> right on the first try.</>}</p>
    <p>{stars&&<>Stars earned: <strong>{earned} of {quiz.total*3}</strong><br/></>}Your rank: <strong>{ranks.filter(([min])=>quiz.score>=min).pop()[1]}</strong></p>
  </Feedback>);
}
