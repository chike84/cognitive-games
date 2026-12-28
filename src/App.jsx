import { useState, useLayoutEffect, lazy, Suspense } from "react";
import Hub from "./Hub.jsx";
import DiagnosisGame from "./DiagnosisGame.jsx";
import PatternGame from "./PatternGame.jsx";
import WordGame from "./WordGame.jsx";
import StoriesGame from "./StoriesGame.jsx";
import MemoryGame from "./MemoryGame.jsx";
import PoolGame from "./PoolGame.jsx";
import BowlingGame from "./BowlingGame.jsx";

// Test only: not listed on the hub, and its 3D code loads only when the address ends in #bowling-3d.
const Bowling3D=lazy(()=>import("./Bowling3D.jsx"));

const GAMES={diagnosis:DiagnosisGame,pattern:PatternGame,word:WordGame,stories:StoriesGame,memory:MemoryGame,pool:PoolGame,bowling:BowlingGame};

export default function App(){
  const[view,setView]=useState(()=>window.location.hash==="#bowling-3d"?"bowling3d":"hub");
  useLayoutEffect(()=>{window.scrollTo(0,0);},[view]);
  if(view==="bowling3d")return <Suspense fallback={<main className="cg"><div className="cg-home"><h1>Bowling in 3D</h1><p role="status">Loading...</p></div></main>}><Bowling3D onBack={()=>{window.history.replaceState(null,"",window.location.pathname);setView("hub");}}/></Suspense>;
  const Game=GAMES[view];
  return Game?<Game onBack={()=>setView("hub")}/>:<Hub onSelect={setView}/>;
}
