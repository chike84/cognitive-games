import { useState } from "react";
import { GameHome } from "./ui.jsx";
import { useQuiz, QuizPage, QuizDone, Answers, spokenOptions, shuffle } from "./quiz.jsx";
import "./word.css";

// ── WORD ASSOCIATION ──────────────────────────────────────────────────────────
const WORD_TTS=`Hey, welcome. This one is Veterinary Word Association. Each round shows you a theme word at the top and three options below it. Two of them belong with the theme — one doesn't. Your job is to find the odd one out. Two attempts per round, no time pressure, and after each answer we'll explain exactly why the odd one is the odd one. Tap Start Rounds when you're ready.`;
const WORD_BYE=`That's all the rounds — well done. Every one of those took real clinical reasoning to work through. Come back whenever you'd like another session.`;
const RANKS=[[0,"Clinical Intern"],[4,"Junior Clinician"],[8,"General Practitioner"],[13,"Senior Clinician"],[18,"Clinical Specialist"],[22,"Consulting Veterinarian"],[25,"Chief of Medicine"]];
const WQS=[
  {cat:"digestive",diff:"easy",theme:"RUMINANT STOMACH CHAMBERS",options:["Rumen","Omasum","Cecum"],odd:2,explanation:"Rumen and omasum are both true chambers of the ruminant stomach. The cecum is a separate intestinal organ — not a stomach chamber at all."},
  {cat:"digestive",diff:"easy",theme:"DIGESTIVE ENZYMES",options:["Lipase","Amylase","Insulin"],odd:2,explanation:"Lipase and amylase are both digestive enzymes. Insulin is a pancreatic hormone that regulates blood glucose — not a digestive enzyme."},
  {cat:"digestive",diff:"medium",theme:"AVIAN DIGESTION",options:["Proventriculus","Gizzard","Duodenum"],odd:2,explanation:"The proventriculus and gizzard are the two-part stomach unique to birds. The duodenum is the first section of the small intestine — present across most vertebrates, nothing specifically avian about it."},
  {cat:"digestive",diff:"medium",theme:"LIVER FUNCTIONS",options:["Bile Production","Glycogen Storage","Erythropoiesis"],odd:2,explanation:"Bile production and glycogen storage are both hepatic functions. Erythropoiesis happens in bone marrow in adult mammals — not the liver."},
  {cat:"pharmacology",diff:"easy",theme:"NSAIDs IN VETERINARY MEDICINE",options:["Meloxicam","Carprofen","Metronidazole"],odd:2,explanation:"Meloxicam and carprofen are both NSAIDs for pain and inflammation. Metronidazole is an antibiotic — it treats infections, not inflammation."},
  {cat:"pharmacology",diff:"easy",theme:"ANTIPARASITIC DRUGS",options:["Ivermectin","Fenbendazole","Dexamethasone"],odd:2,explanation:"Ivermectin and fenbendazole are both antiparasitic agents. Dexamethasone is a corticosteroid for inflammation and immune suppression."},
  {cat:"pharmacology",diff:"medium",theme:"HEPATOTOXIC IN CATS",options:["Acetaminophen","Diazepam","Penicillin"],odd:2,explanation:"Acetaminophen and oral diazepam are both documented as hepatotoxic in cats. Penicillin is generally safe at therapeutic doses."},
  {cat:"pharmacology",diff:"medium",theme:"OPIOID ANALGESICS",options:["Buprenorphine","Butorphanol","Tramadol"],odd:2,explanation:"Buprenorphine and butorphanol are true opioids acting on mu and kappa receptors. Tramadol's opioid effect in dogs is minimal due to poor conversion to its active metabolite."},
  {cat:"reproduction",diff:"easy",theme:"HORMONES IN PARTURITION",options:["Oxytocin","Relaxin","Testosterone"],odd:2,explanation:"Oxytocin drives contractions and relaxin softens the cervix — both central to birth. Testosterone is an androgen with no role in parturition."},
  {cat:"reproduction",diff:"medium",theme:"CAUSES OF DYSTOCIA",options:["Fetal Malpresentation","Uterine Inertia","Cryptorchidism"],odd:2,explanation:"Malpresentation and uterine inertia are both direct causes of difficult birth. Cryptorchidism is a male reproductive condition completely unrelated to parturition."},
  {cat:"hematology",diff:"easy",theme:"COMPONENTS OF A CBC",options:["PCV","WBC Count","ALT"],odd:2,explanation:"PCV and WBC count are both standard CBC components. ALT is a liver enzyme on a chemistry panel — not a CBC."},
  {cat:"hematology",diff:"easy",theme:"WHITE BLOOD CELL TYPES",options:["Neutrophil","Eosinophil","Erythrocyte"],odd:2,explanation:"Neutrophils and eosinophils are both leukocytes. Erythrocytes are red blood cells — responsible for oxygen transport, not immune defence."},
  {cat:"hematology",diff:"medium",theme:"CAUSES OF ANEMIA IN DOGS",options:["Immune-Mediated Hemolysis","Ehrlichiosis","Polycythemia"],odd:2,explanation:"Immune-mediated hemolysis and ehrlichiosis are both recognised causes of anaemia. Polycythemia is the opposite — an abnormal increase in red blood cells."},
  {cat:"neurology",diff:"easy",theme:"SIGNS OF VESTIBULAR DISEASE",options:["Head Tilt","Nystagmus","Paraplegia"],odd:2,explanation:"Head tilt and nystagmus are hallmark vestibular signs. Paraplegia indicates spinal cord disease — a different system entirely."},
  {cat:"neurology",diff:"medium",theme:"CAUSES OF SEIZURES IN DOGS",options:["Idiopathic Epilepsy","Hypoglycemia","Hyperkalemia"],odd:2,explanation:"Idiopathic epilepsy and hypoglycemia are both recognised seizure triggers. Hyperkalemia primarily causes cardiac arrhythmias — not seizures."},
  {cat:"dermatology",diff:"easy",theme:"CAUSES OF PRURITUS IN DOGS",options:["Atopic Dermatitis","Flea Allergy","Hypothyroidism"],odd:2,explanation:"Atopic dermatitis and flea allergy both cause pruritus. Hypothyroidism causes alopecia and scaling — but affected dogs typically don't scratch excessively."},
  {cat:"dermatology",diff:"easy",theme:"ENDOCRINE DISORDERS IN CATS",options:["Hyperthyroidism","Diabetes Mellitus","Addison's Disease"],odd:2,explanation:"Hyperthyroidism and diabetes mellitus are both common feline endocrine disorders. Addison's disease is extremely rare in cats."},
  {cat:"dermatology",diff:"medium",theme:"CLINICAL SIGNS OF CUSHING'S",options:["Polydipsia","Pot-Belly","Hypoglycemia"],odd:2,explanation:"Polydipsia and pot-belly are classic Cushing's signs. Hypoglycemia is associated with Addison's or insulinoma — Cushing's typically causes hyperglycemia."},
];
const CATEGORIES={digestive:"Digestive system",pharmacology:"Pharmacology",reproduction:"Reproduction",hematology:"Hematology and immunity",neurology:"Neurology",dermatology:"Dermatology and endocrine"};
// Themes are stored in capitals, which are harder to read, so show them as a normal sentence.
const readable=theme=>{const s=theme.toLowerCase().replace("nsaids","NSAIDs").replace("cbc","CBC").replace("cushing","Cushing");return s[0].toUpperCase()+s.slice(1);};
const WordTile=({x,fill,color,tilt=0,children})=><g transform={`rotate(${tilt} ${x+28} 34)`}><rect x={x} y="6" width="56" height="58" rx="8" fill={fill} stroke="#1f2a37" strokeWidth="4"/><text x={x+28} y="50" textAnchor="middle" fontFamily="Josefin Sans" fontWeight="700" fontSize="42" fill={color}>{children}</text></g>;

export default function WordGame({onBack}){
  // The odd word is always last in the list above, so mix up the order players see.
  const[rounds]=useState(()=>shuffle(WQS).map(q=>{const options=shuffle(q.options);return{...q,options,odd:options.indexOf(q.options[q.odd])};}));
  const quiz=useQuiz({game:"Word Association",items:rounds,labelOf:q=>q.theme,answerOf:q=>q.odd,bye:WORD_BYE});
  const q=quiz.item;
  if(quiz.screen==="home")return <GameHome title="Veterinary Word Association" lede="Find the clinical term that doesn't belong." art={<svg aria-hidden="true" viewBox="0 0 220 84"><WordTile x={14} fill="#e3a92f" color="#1f2a37">A</WordTile><WordTile x={82} fill="#a63d2a" color="#ffffff" tilt={10}>B</WordTile><WordTile x={150} fill="#e3a92f" color="#1f2a37">C</WordTile><path d="M4 74h212" stroke="#8a5a36" strokeWidth="12"/></svg>} tts={WORD_TTS}
    steps={["Read the theme at the top","Two words belong with it and one doesn't","Pick the odd one out","You get 2 attempts, then we explain why"]} startLabel="Start rounds" onStart={quiz.start} onBack={onBack} note="No time limits · 2 attempts · Up to 3 stars per round"/>;
  if(quiz.screen==="done")return <QuizDone quiz={quiz} heading="All rounds done" ranks={RANKS} stars onBack={onBack}/>;
  const result=quiz.firstTry?"Correct on the first try!":quiz.solved?"Correct on the second try!":`The odd one out was ${q.options[q.odd]}`;
  return(<QuizPage className="wd" title="Word Association" noun="Round" quiz={quiz} onBack={onBack} result={result} explanation={q.explanation}
    question={`The theme is ${readable(q.theme)}. Which word does not belong? ${spokenOptions(q.options)}`}>
    <div className="wd-board">
      <div className="wd-card"><p>{CATEGORIES[q.cat]}</p><h2 ref={quiz.headingRef} tabIndex={-1}>{readable(q.theme)}</h2></div>
      <div className="wd-panel">
        <h3 className="cg-ask">Which word does <em>not</em> belong?</h3>
        <Answers quiz={quiz} className="wd-options" options={q.options} result={result} explanation={q.explanation} nextLabel="Next round" stars/>
      </div>
    </div>
  </QuizPage>);
}
