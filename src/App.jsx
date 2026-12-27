import { useState, useLayoutEffect } from "react";
import Hub from "./Hub.jsx";
import DiagnosisGame from "./DiagnosisGame.jsx";
import PatternGame from "./PatternGame.jsx";
import WordGame from "./WordGame.jsx";
import StoriesGame from "./StoriesGame.jsx";
import MemoryGame from "./MemoryGame.jsx";
import PoolGame from "./PoolGame.jsx";
import BowlingGame from "./BowlingGame.jsx";

const GAMES={diagnosis:DiagnosisGame,pattern:PatternGame,word:WordGame,stories:StoriesGame,memory:MemoryGame,pool:PoolGame,bowling:BowlingGame};

export default function App(){
  const[view,setView]=useState("hub");
  useLayoutEffect(()=>{window.scrollTo(0,0);},[view]);
  const Game=GAMES[view];
  return Game?<Game onBack={()=>setView("hub")}/>:<Hub onSelect={setView}/>;
}
