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

// 3D Bowling is a large download, so it loads only when someone opens Bowling.
// If the device can't show 3D, or the download fails, they get the flat version.
const canShow3D=()=>{try{return !!document.createElement("canvas").getContext("webgl2");}catch{return false;}};
const Bowling3D=lazy(()=>canShow3D()?import("./Bowling3D.jsx").catch(()=>({default:BowlingGame})):Promise.resolve({default:BowlingGame}));
function Loading({onBack}){
  const[theme]=useTheme();
  return <main className="cg" data-theme={theme}><div className="cg-home"><h1>Bowling</h1><p role="status">Loading...</p><BackButton onBack={onBack}/></div></main>;
}
const Bowling=({onBack})=><Suspense fallback={<Loading onBack={onBack}/>}><Bowling3D onBack={onBack}/></Suspense>;

const GAMES={diagnosis:DiagnosisGame,pattern:PatternGame,word:WordGame,stories:StoriesGame,memory:MemoryGame,pool:PoolGame,bowling:Bowling};

export default function App(){
  const[view,setView]=useState("hub");
  useLayoutEffect(()=>{window.scrollTo(0,0);},[view]);
  const Game=GAMES[view];
  return Game?<Game onBack={()=>setView("hub")}/>:<Hub onSelect={setView}/>;
}
