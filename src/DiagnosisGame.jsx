import { useState, useRef, useEffect } from "react";
import { postToAirtable, detectPlatform, speakText } from "./shared.jsx";
import { useTheme, ThemeButton, GameBar, GameHome, Feedback } from "./ui.jsx";
import { Animal } from "./animals.jsx";
import "./diagnosis.css";

// ── ANIMAL DIAGNOSIS ──────────────────────────────────────────────────────────
const DIAG_TTS=`Hey, welcome. This is the Animal Diagnosis Challenge — built for someone with real clinical experience. Each round gives you a patient with presenting symptoms. Pick the right diagnosis from three options. You get two attempts per case, and after each one we'll walk through exactly what the diagnosis was and why. No time pressure. Take as long as you need. Tap Begin Rounds when you're ready.`;
const DIAG_BYE=`Well done, Doctor. You've made it through all the cases. That kind of clinical recall doesn't just disappear — it stays with you. Come back whenever you're ready for another round.`;
const RANKS=[[0,"Veterinary Intern"],[4,"Junior Practitioner"],[8,"General Practitioner"],[13,"Senior Clinician"],[18,"Clinical Specialist"],[23,"Consulting Veterinarian"],[28,"Chief of Veterinary Medicine"]];
const rankFor=score=>RANKS.filter(([min])=>score>=min).pop()[1];
const CASES=[
  {species:"canine",animal:"🐕 Golden Retriever",name:"Max",age:"8 years",sex:"Male (neutered)",symptoms:["Excessive thirst and urination","Pot-bellied appearance","Symmetrical hair loss on flanks","Lethargy and muscle weakness"],options:["Hypothyroidism","Hyperadrenocorticism (Cushing's Disease)","Diabetes Mellitus"],correct:1,explanation:"Cushing's Disease classically presents with PU/PD, pot-belly from muscle wasting, and bilateral flank alopecia due to excess cortisol. A hallmark in older dogs."},
  {species:"canine",animal:"🐕 Dachshund",name:"Fritz",age:"6 years",sex:"Male (neutered)",symptoms:["Sudden onset paralysis of hind limbs","Crying out when back is touched","History of jumping off furniture","Inability to urinate"],options:["Hip Dysplasia","Intervertebral Disc Disease (IVDD)","Degenerative Myelopathy"],correct:1,explanation:"IVDD is the classic chondrodystrophic breed emergency. Rapid-onset paralysis, pain, and bladder dysfunction are the giveaways."},
  {species:"canine",animal:"🐕 Boxer",name:"Rocky",age:"7 years",sex:"Male (intact)",symptoms:["Rapid abdominal distension","Unproductive retching","Restlessness and hypersalivation","Pale gums and rapid heart rate"],options:["Acute Pancreatitis","Gastric Dilatation-Volvulus (GDV)","Splenic Mass Rupture"],correct:1,explanation:"GDV is a life-threatening emergency in deep-chested breeds. Gastric twisting traps gas and cuts off blood supply — cardiovascular collapse follows quickly without intervention."},
  {species:"canine",animal:"🐕 Labrador Retriever",name:"Bailey",age:"9 years",sex:"Female (spayed)",symptoms:["Progressive hindlimb weakness","Difficulty rising from rest","Painful on lumbar palpation","Normal forelimb strength"],options:["Degenerative Myelopathy","Lumbosacral Stenosis","Fibrocartilaginous Embolism"],correct:1,explanation:"Lumbosacral stenosis is common in large breeds. Pelvic limb weakness and lumbosacral pain are key — often misattributed to hip dysplasia until a careful neuro exam is done."},
  {species:"canine",animal:"🐕 Border Collie",name:"Finn",age:"3 years",sex:"Male (intact)",symptoms:["Seizure lasting 90 seconds","Paddling limbs and jaw chomping","Disoriented for 20 minutes after","No prior illness or trauma"],options:["Portosystemic Shunt","Idiopathic Epilepsy","Hypoglycaemia"],correct:1,explanation:"Idiopathic epilepsy is the most common cause of seizures in young to middle-aged dogs. Classic tonic-clonic episode with post-ictal confusion and no metabolic history."},
  {species:"canine",animal:"🐕 German Shepherd",name:"Rex",age:"11 years",sex:"Male (neutered)",symptoms:["Gradual hindlimb ataxia over 12 months","Knuckling of rear paws","No spinal pain on palpation","Normal bladder and bowel"],options:["Lumbosacral Stenosis","Degenerative Myelopathy","Fibrocartilaginous Embolism"],correct:1,explanation:"Degenerative myelopathy — slow, painless progressive ataxia in hindlimbs with knuckling. No pain differentiates it from disc disease."},
  {species:"feline",animal:"🐈 Domestic Shorthair",name:"Luna",age:"12 years",sex:"Female (spayed)",symptoms:["Weight loss despite increased appetite","Increased vocalization","Heart rate of 240 bpm","Fine muscle tremors"],options:["Hyperthyroidism","Chronic Kidney Disease","Inflammatory Bowel Disease"],correct:0,explanation:"Hyperthyroidism is the most common endocrine disorder in cats over 10. Weight loss with ravenous appetite and tachycardia — the contrast between eating well and losing weight is the giveaway."},
  {species:"feline",animal:"🐈 Maine Coon",name:"Thor",age:"5 years",sex:"Male (neutered)",symptoms:["Sudden hind limb paralysis","Cold and painful hind limbs","Absent femoral pulses bilaterally","Crying out in severe pain"],options:["Spinal Cord Injury","Aortic Thromboembolism (Saddle Thrombus)","Feline Infectious Peritonitis"],correct:1,explanation:"Aortic thromboembolism — thrombus lodges at the aortic bifurcation. Bilateral cold limbs and absent pulses are unmistakable."},
  {species:"feline",animal:"🐈 Persian",name:"Bella",age:"8 years",sex:"Female (spayed)",symptoms:["Increased water intake and urination","Weight loss over several months","Unkempt coat and lethargy","Vomiting 2–3 times per week"],options:["Hyperthyroidism","Chronic Kidney Disease","Diabetes Mellitus"],correct:1,explanation:"Chronic kidney disease in middle-aged to older cats — PU/PD, weight loss, vomiting, and a dull coat are the hallmarks."},
  {species:"feline",animal:"🐈 Siamese",name:"Mochi",age:"6 years",sex:"Male (neutered)",symptoms:["Straining in litter box with little output","Crying when urinating","Blood-tinged urine","Restlessness and frequent box visits"],options:["Constipation","Feline Idiopathic Cystitis (FIC)","Urinary Tract Infection"],correct:1,explanation:"FIC is the most common cause of lower urinary tract signs in young male cats. Straining, haematuria, and frequent attempts with little output — classic FIC."},
  {species:"chicken",animal:"🐔 Rhode Island Red",name:"Rosie",age:"2 years",sex:"Female (hen)",symptoms:["Egg-laying stopped suddenly","Distended abdomen with fluid wave","Lethargy and tail drooping","Laboured breathing when handled"],options:["Egg Binding","Ascites (Water Belly)","Egg Yolk Peritonitis"],correct:2,explanation:"Egg Yolk Peritonitis — yolk enters the abdomen triggering inflammation. Fluid accumulation, cessation of laying, and dyspnoea are key signs."},
  {species:"chicken",animal:"🐔 Buff Orpington",name:"Goldie",age:"3 years",sex:"Female (hen)",symptoms:["Egg stuck visible at vent","Straining without passing egg","Hunched posture","Vent area swollen and reddened"],options:["Cloacal Prolapse","Egg Binding","Vent Gleet"],correct:1,explanation:"Egg binding — visible egg at vent with straining and hunched posture. Warm soaking, lubrication, and calcium supplementation are first-line."},
  {species:"chicken",animal:"🐔 Leghorn",name:"Pearl",age:"1 year",sex:"Female (hen)",symptoms:["Sudden flock-wide respiratory distress","Gasping and tracheal rales","Nasal discharge and conjunctivitis","40% mortality in 48h"],options:["Infectious Laryngotracheitis (ILT)","Newcastle Disease","Avian Influenza"],correct:0,explanation:"ILT — herpesvirus causing acute severe respiratory distress. Gasping, bloody tracheal mucus, and rapid flock spread are hallmarks."},
  {species:"chicken",animal:"🐔 Sussex",name:"Hazel",age:"18 months",sex:"Female (hen)",symptoms:["Pale comb and wattles","Watery green diarrhoea","Sudden drop in egg production","High fever — 110°F"],options:["Fowl Cholera","Coccidiosis","Infectious Bursal Disease"],correct:0,explanation:"Fowl Cholera (Pasteurella multocida) — high fever, green diarrhoea, pale comb, and rapid flock spread. Prompt bacteriology is essential."},
  {species:"chicken",animal:"🐔 Silkie",name:"Flossy",age:"1 year",sex:"Female (hen)",symptoms:["Thickened crusty leg scales","Legs lifted repeatedly when walking","Scaly debris lifting from shanks","Bird pecks at own legs"],options:["Bumblefoot","Scaly Leg Mite (Knemidocoptes mutans)","Dermatitis"],correct:1,explanation:"Scaly Leg Mite burrows under scales causing crusting and thickening. Silkies are especially prone. Treat with petroleum jelly or ivermectin."},
];

const breedOf=c=>c.animal.split(" ").slice(1).join(" ");
const caseSpeech=c=>`${c.name}. ${breedOf(c)}, ${c.age}, ${c.sex}. Symptoms: ${c.symptoms.join(". ")}. What is your diagnosis? ${c.options.map((o,i)=>`${"ABC"[i]}: ${o}`).join(". ")}.`;
const Mark=({ok})=><svg aria-hidden="true" viewBox="0 0 24 24"><path d={ok?"M5 12.5l5 5 9-11":"M6 6l12 12M18 6L6 18"} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></svg>;

export default function DiagnosisGame({onBack}){
  const[theme,toggleTheme]=useTheme();
  const[cases]=useState(()=>[...CASES].sort(()=>Math.random()-0.5));
  const[idx,setIdx]=useState(0),[tries,setTries]=useState([]),[score,setScore]=useState(0),[screen,setScreen]=useState("home");
  const ss=useRef(Date.now()),qt=useRef([]),qs=useRef(Date.now()),byeTimer=useRef(null);
  const nameRef=useRef(null),resultRef=useRef(null);
  const c=cases[idx],total=cases.length,solved=tries.includes(c.correct),isLocked=solved||tries.length>=2;

  useEffect(()=>()=>clearTimeout(byeTimer.current),[]);
  useEffect(()=>{window.scrollTo(0,0);if(screen==="game")nameRef.current?.focus({preventScroll:true});},[screen,idx]);
  // Bring the explanation and Next button into view once the case is decided.
  useEffect(()=>{
    if(!isLocked)return;
    const calm=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultRef.current?.scrollIntoView({block:"nearest",behavior:calm?"auto":"smooth"});
  },[isLocked]);

  const start=()=>{ss.current=qs.current=Date.now();setScreen("game");};
  const answer=i=>{
    if(isLocked||tries.includes(i))return;
    const nt=[...tries,i],ok=i===c.correct;
    setTries(nt);
    if(ok||nt.length>=2)qt.current.push({animal:c.animal,elapsed:Date.now()-qs.current,correct:ok,tries:nt.length});
    if(ok&&nt.length===1)setScore(s=>s+1);
  };
  const finalize=()=>{
    const now=new Date(),base={Date:now.toLocaleDateString(),Time:now.toLocaleTimeString(),Game:"Animal Diagnosis"};
    for(const q of qt.current)postToAirtable("Animal Diagnosis",{...base,Type:"question",Label:q.animal,Correct:q.correct?"Yes":"No",Tries:q.tries,"Elapsed (s)":Math.round(q.elapsed/1000)});
    postToAirtable("Animal Diagnosis",{...base,Type:"session",Score:score,Total:total,"Duration (s)":Math.round((Date.now()-ss.current)/1000),Answered:qt.current.length,"Drop-Off":"No","Ease Rating":"—","Enjoy Rating":"—",Platform:detectPlatform()});
    byeTimer.current=setTimeout(()=>speakText(DIAG_BYE,null,null),700);
  };
  const next=()=>{
    qs.current=Date.now();
    if(idx+1>=total){finalize();setScreen("done");return;}
    setIdx(i=>i+1);setTries([]);
  };

  if(screen==="home")return <GameHome title="Animal Diagnosis Challenge" lede="A clinical reasoning game for the experienced veterinary mind." art={<Animal species="canine" breed="Dachshund"/>} tts={DIAG_TTS}
    steps={["Meet the patient and read the symptoms","Pick the diagnosis that fits best","You get 2 attempts, then we explain the answer"]} startLabel="Begin rounds" onStart={start} onBack={onBack} note="No time limits · Large text · 2 attempts per case"/>;
  if(screen==="done")return(<Feedback gameName="Animal Diagnosis" onBack={onBack}>
    <h1>Rounds complete</h1><p className="cg-lede">You got <strong>{score} of {total}</strong> right on the first try.</p><p>Your rank: <strong>{rankFor(score)}</strong></p>
  </Feedback>);

  const result=!isLocked?null:solved?(tries.length===1?"Correct diagnosis!":"Correct on the second try!"):`The answer was ${c.options[c.correct]}`;
  return(<main className="cg dx" data-theme={theme}>
    <GameBar title="Animal Diagnosis" stat={[`Case ${idx+1} of ${total}`,`Score ${score}`]} onBack={onBack} readText={isLocked?`${result}. ${c.explanation}`:caseSpeech(c)}/>
    <div className="dx-board">
      <svg className="dx-clip" aria-hidden="true" viewBox="0 0 190 60"><path d="M8 24h48c4-28 74-28 78 0h48v32H8z" fill="#c9d2d6" stroke="#1f2a37" strokeWidth="5" strokeLinejoin="round"/><circle cx="95" cy="22" r="8" fill="#8a5a36" stroke="#1f2a37" strokeWidth="4"/></svg>
      <div className="dx-paper">
        <div className="dx-patient">
          <div className="dx-photo"><Animal species={c.species} breed={breedOf(c)}/></div>
          <div><h2 ref={nameRef} tabIndex={-1}>{c.name}</h2><p>{breedOf(c)}</p><p>{c.age}, {c.sex.toLowerCase()}</p></div>
        </div>
        <section><h3>Symptoms</h3><ul>{c.symptoms.map(s=><li key={s}><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 2v16M2 10h16" stroke="currentColor" strokeWidth="5"/></svg>{s}</li>)}</ul></section>
        <section><h3 className="dx-ask">What is your diagnosis?</h3>
          <p role="status">{isLocked?result:tries.length?"Not quite. You have 1 more try.":"You have 2 attempts"}</p>
          <div className="dx-options">{c.options.map((o,i)=>{
            const right=isLocked&&i===c.correct,wrong=tries.includes(i)&&i!==c.correct,off=isLocked||wrong;
            return(<button type="button" key={o} className={right?"right":wrong?"wrong":""} aria-disabled={off} onClick={()=>answer(i)}>
              <span className="dx-letter">{right?<Mark ok/>:wrong?<Mark/>:"ABC"[i]}</span><span>{o}{right&&<span className="cg-sr"> (correct answer)</span>}{wrong&&<span className="cg-sr"> (not correct)</span>}</span>
            </button>);
          })}</div>
        </section>
        {isLocked&&<section className="dx-result" ref={resultRef}><p>{c.explanation}</p><button type="button" className="cg-btn cg-btn-main" onClick={next}>{idx+1>=total?"See final score":"Next case"}</button></section>}
      </div>
    </div>
    <div className="cg-foot"><ThemeButton theme={theme} onToggle={toggleTheme}/></div>
  </main>);
}
