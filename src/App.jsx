import { useState, useLayoutEffect, lazy, Suspense } from "react";
import Hub from "./Hub.jsx";
import DiagnosisGame from "./DiagnosisGame.jsx";
import PatternGame from "./PatternGame.jsx";
import WordGame from "./WordGame.jsx";
import StoriesGame from "./StoriesGame.jsx";
import MemoryGame from "./MemoryGame.jsx";
import PoolGame from "./PoolGame.jsx";
import BowlingGame from "./BowlingGame.jsx";
import { useTheme, BackButton } from "./ui.jsx";

// The 3D games are bigger downloads, so each loads only when someone opens it.
// If the device can't show 3D, or the download fails, they get the flat version.
const canShow3D=()=>{try{return !!document.createElement("canvas").getContext("webgl2");}catch{return false;}};
const load3D=(load,flat)=>lazy(()=>(canShow3D()?load():Promise.reject()).catch(()=>flat).then(game=>({default:game})));
const Bowling3D=load3D(()=>import("./Bowling3D.jsx").then(m=>m.default),BowlingGame);
const Pool3D=load3D(()=>import("./pool3d/scene.js").then(m=>({onBack})=><PoolGame onBack={onBack} createScene={m.createPoolScene}/>),PoolGame);
function Loading({title,onBack}){
  const[theme]=useTheme();
  return <main className="cg" data-theme={theme}><div className="cg-home"><h1>{title}</h1><p role="status">Loading...</p><BackButton onBack={onBack}/></div></main>;
}
const Bowling=({onBack})=><Suspense fallback={<Loading title="Bowling" onBack={onBack}/>}><Bowling3D onBack={onBack}/></Suspense>;
const Pool=({onBack})=><Suspense fallback={<Loading title="Table Pool" onBack={onBack}/>}><Pool3D onBack={onBack}/></Suspense>;

const GAMES={diagnosis:DiagnosisGame,pattern:PatternGame,word:WordGame,stories:StoriesGame,memory:MemoryGame,pool:Pool,bowling:Bowling};

export default function App(){
  const[view,setView]=useState("hub");
  useLayoutEffect(()=>{window.scrollTo(0,0);},[view]);
  const Game=GAMES[view];
  return Game?<Game onBack={()=>setView("hub")}/>:<Hub onSelect={setView}/>;
}
