import React from 'react';
const stages=[
 ['Discover','Where do I start?','Explore the sample','Pan the canvas','Find a useful idea','#e2ecff','#3e67a7'],
 ['Try it','This feels simple.','Create a workspace','Open a new board','Place a note','#fff0c9','#9b6615'],
 ['Create','Make it mine.','Shape the first idea','Name the board','Add note context','#e7e0fa','#76539c'],
 ['Return','Pick up the thread.','Reopen the board','Find the board','See your changes','#ddefdf','#39764f']
];
export function Artwork(){return <g className="art">
<text x="24" y="49" fontSize="47" fontWeight="700">First-run onboarding</text>
<path d="M28 59 Q187 54 329 60" fill="none" stroke="#ff4a26" strokeWidth="4"/>
<text x="28" y="89" fontSize="23" fill="#565b66">From a first visit to a first saved idea.</text>
<text x="29" y="140" fontSize="24" fill="#16181d">The user journey</text>
{stages.map(([name,quote,action,a,b,base,ink],i)=><g transform={'translate('+(28+i*233)+' 163)'} key={name}>
{i<3&&<path d="M190 55 q22 -5 39 0 m-8 -6 8 6 -9 5" stroke="#8b909c" fill="none" strokeWidth="2"/>}
<rect width="187" height="112" rx="10" fill="white" stroke={ink} strokeOpacity=".55"/>
<path d="M10 0H177Q187 0 187 10V38H0V10Q0 0 10 0" fill={base}/>
<text x="14" y="27" fill={ink} fontSize="24" fontWeight="700">{name}</text>
<text x="14" y="64" fontSize="21">{action}</text><text x="14" y="91" fontSize="18" fill="#565b66">{quote}</text>
<path d="M87 122 q-8 22 1 42 m-7 -7 7 8 5 -10" fill="none" stroke={ink} strokeWidth="1.8"/>
<g transform={'translate(3 183) rotate('+(i%2?2:-2)+' 89 46)'}>
  <rect x="2" y="3" width="177" height="89" fill="#16181d" opacity=".06"/>
  <svg width="177" height="89" overflow="hidden">
    <rect width="177" height="89" fill={base}/>
    <text x="13" y="35" fontSize="21">{a}</text>
    <text x="13" y="65" fontSize="19">{b}</text>
  </svg>
</g>
</g>)}
<path d="M116 456 q5 32 36 32 h604 q40 0 47 -32" fill="none" stroke="#8b909c" strokeWidth="1.6" strokeDasharray="5 5"/>
<text x="467" y="525" textAnchor="middle" fontSize="24" fill="#16181d">One complete loop, from curiosity to creation.</text>
</g>}
