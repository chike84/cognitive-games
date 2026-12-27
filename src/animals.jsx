// One drawing per species, recoloured per breed. Add a breed by adding a row to COATS.
const INK="#1f2a37";
const COATS={
  "Golden Retriever":{coat:"#d99a3e",ear:"#b87420"},
  "Boxer":{coat:"#b8743a",ear:"#5a3a26",chest:"#fffdf6"},
  "Labrador Retriever":{coat:"#e6c98a",ear:"#c9a25e"},
  "Border Collie":{coat:"#4a5361",ear:"#2b323d",chest:"#fffdf6"},
  "German Shepherd":{coat:"#a8713a",ear:"#3a2a20",saddle:"#3a2a20"},
  "Dachshund":{coat:"#a8562d",ear:"#7a3a1c",short:true},
  "Domestic Shorthair":{coat:"#8d99a6",ear:"#6b7784",stripes:"#5f6b78"},
  "Maine Coon":{coat:"#a06a3c",ear:"#7a4a26",stripes:"#6b4022",fluffy:true},
  "Persian":{coat:"#efdfc2",ear:"#d9b98c",fluffy:true},
  "Siamese":{coat:"#f0e2c8",ear:"#5a4034",mask:"#6b4d3e"},
  "Rhode Island Red":{coat:"#9c3a26",wing:"#7a2a1a",tail:"#3f2a26"},
  "Buff Orpington":{coat:"#e0a04c",wing:"#c4822f",tail:"#c4822f"},
  "Leghorn":{coat:"#fffdf6",wing:"#e6dcc6",tail:"#fffdf6"},
  "Sussex":{coat:"#fffdf6",wing:"#e6dcc6",tail:"#3a424d",neck:"#3a424d"},
  "Silkie":{coat:"#f3ece0",wing:"#ddd2bf",tail:"#f3ece0",crest:true},
};
const LINE={stroke:INK,strokeWidth:4,strokeLinejoin:"round",strokeLinecap:"round"};

function Dog({coat,ear,chest,saddle,short}){
  const foot=short?136:152,top=short?0:-6;
  const leg=x=>`M${x} 108V${foot}h18V108`;
  return(<svg viewBox="0 -4 206 164" aria-hidden="true"><g {...LINE}>
    <path d="M172 82c18-4 24-18 20-32" fill="none" strokeWidth="12"/><path d="M172 82c18-4 24-18 20-32" fill="none" stroke={coat} strokeWidth="5"/>
    <path d={`${leg(94)}${leg(142)}`} fill={ear}/>
    <path d="M70 74h92c16 0 24 12 24 26 0 13-9 22-24 22H72c-20 0-26-14-24-30z" fill={coat}/>
    {saddle&&<path d="M92 74h62c14 0 18 10 14 18-24 8-60 8-76-2z" fill={saddle}/>}
    <path d={`${leg(66)}${leg(166)}`} fill={coat}/>
    {chest&&<path d="M50 88c-4 16 4 32 20 32 4-12 2-24-4-34z" fill={chest}/>}
    <g transform={`translate(0 ${top})`}>
      <path d="M8 62c0-8 10-12 22-14 4-14 16-22 30-22 20 0 30 14 30 32 0 20-12 34-32 34-14 0-22-6-26-14-12 0-24-4-24-16z" fill={coat}/>
      <path d="M66 30c18-4 34 10 34 36 0 16-6 26-14 26-14 0-24-20-26-40-1-10 0-20 6-22z" fill={ear}/>
      <path d="M46 88c12 8 28 8 38-1l4 9c-14 10-32 10-45 2z" fill="#e3a92f" strokeWidth="3"/>
    </g>
  </g><g fill={INK} transform={`translate(0 ${top})`}><circle cx="45" cy="50" r="5"/><ellipse cx="11" cy="58" rx="8" ry="6.5"/></g></svg>);
}
function Cat({coat,ear,stripes,mask,fluffy}){
  return(<svg viewBox="0 -4 206 164" aria-hidden="true"><g {...LINE}>
    <path d="M150 138c38 4 48-28 30-52" fill="none" strokeWidth={fluffy?30:20}/><path d="M150 138c38 4 48-28 30-52" fill="none" stroke={mask||coat} strokeWidth={fluffy?22:12}/>
    <path d="M66 154c-6-34 6-70 36-70s52 34 48 70z" fill={coat}/>
    {fluffy&&<path d="M74 92l4 16 10-6 8 14 10-14 10 8 6-16z" fill={ear}/>}
    {stripes&&<path d="M136 104l-16 6M144 122l-18 4M146 140l-18 1" fill="none" stroke={stripes} strokeWidth="6"/>}
    <path d="M92 154v-22M116 154v-22" fill="none"/>
    <path d="M56 56 58 8l26 18h32l26-18 2 48c0 28-20 42-44 42S56 84 56 56z" fill={coat}/>
    <path d="M65 22l12 9-11 8zM135 22l-12 9 11 8z" fill={ear} strokeWidth="2"/>
    {mask&&<path d="M76 58c0-12 48-12 48 0 0 18-8 32-24 32S76 76 76 58z" fill={mask} stroke="none"/>}
    {stripes&&<path d="M100 28v14M88 30l3 11M112 30l-3 11" fill="none" stroke={stripes} strokeWidth="5"/>}
    <path d="M46 66l18 3M46 80l18-3M154 66l-18 3M154 80l-18-3" strokeWidth="3" fill="none"/>
  </g><g><circle cx="82" cy="58" r="8" fill="#f3c75a" stroke={INK} strokeWidth="3"/><circle cx="118" cy="58" r="8" fill="#f3c75a" stroke={INK} strokeWidth="3"/><circle cx="82" cy="58" r="3.5" fill={INK}/><circle cx="118" cy="58" r="3.5" fill={INK}/><path d="M94 70h12l-6 7z" fill="#e58a7a" stroke={INK} strokeWidth="2.5" strokeLinejoin="round"/><path d="M100 77v4c-2 5-8 5-10 2M100 81c2 5 8 5 10 2" fill="none" stroke={mask?"#fffdf6":INK} strokeWidth="3" strokeLinecap="round"/></g></svg>);
}
function Hen({coat,wing,tail,neck,crest}){
  return(<svg viewBox="0 -4 206 164" aria-hidden="true"><g {...LINE}>
    <path d="M92 126v26M92 152H78M92 152h12M118 126v26M118 152h-14M118 152h12" fill="none" stroke={INK} strokeWidth="9"/><path d="M92 126v26M92 152H78M92 152h12M118 126v26M118 152h12" fill="none" stroke="#e3a92f" strokeWidth="4"/>
    <path d="M146 82c4-26 18-42 36-44-2 10-4 14-8 18 8-2 14 0 18 4-10 2-14 6-16 10 6 0 10 2 12 6-10 6-18 24-34 32z" fill={tail}/>
    {!crest&&<path d="M46 26c-4-12 6-18 12-10 2-12 16-12 16 0 8-6 16 2 10 12z" fill="#c43a34"/>}
    <path d="M42 48c0-18 12-28 26-28 16 0 24 12 26 26 4 20 20 28 44 28 16 0 24 10 22 24-3 22-26 34-54 34-34 0-56-20-60-46z" fill={coat}/>
    {neck&&<path d="M46 62c12 8 34 6 50-6 4 10 10 16 18 18-18 14-50 14-66 4z" fill={neck}/>}
    {crest&&<path d="M40 34c-10-10-2-22 8-18 0-14 18-18 24-6 12-6 24 4 16 16 6 8-2 16-12 12-12 4-28 6-36-4z" fill={coat}/>}
    <path d="M42 46 22 54l20 8z" fill="#e3a92f"/><path d="M44 62c-6 6-6 16 2 18 8-2 8-12 4-18z" fill="#c43a34"/>
    <path d="M96 88c16-8 40-6 48 4-4 18-20 24-32 22-10-2-16-12-16-26z" fill={wing}/>
  </g><circle cx="60" cy="46" r="5" fill={INK}/></svg>);
}
const SPECIES={canine:Dog,feline:Cat,chicken:Hen};
export function Animal({species,breed}){const Drawing=SPECIES[species];return <Drawing {...COATS[breed]}/>;}
