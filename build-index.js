/* build-index.js — semantic tagging + weight/icon scoring for MS Clipart
   Reads clipart-data.js (window.CLIPART paths), writes clipart-index.js. */
const fs = require('fs');
global.window = {};
require('./clipart-data.js');
const ALL = window.CLIPART;

/* ---- taxonomy: modern app/dev icon mindset ----
   color tints kept on the orange/blue/green chalkboard palette */
const O='#ff7a18', O2='#ffb066', B='#2f9fd0', B2='#7fd0ec', G='#6cc04a', G2='#a9e08c';
const CATS = [
  {k:'nav',     label:'Navigation & Arrows', color:O,  kw:{arrow:3,arrows:3,direction:2,directions:2,pointer:2,pointers:2,navigation:3,navigate:2,back:1,forward:1,next:1,previous:1,up:1,down:1,left:1,right:1,menu:2,hamburger:2,chevron:3,cursor:2}},
  {k:'comm',    label:'Communication',       color:B,  kw:{email:3,emails:3,mail:3,envelope:3,envelopes:2,message:3,messages:3,messaging:3,chat:3,chats:2,talk:2,talking:2,conversation:2,phone:2,phones:2,telephone:2,call:2,inbox:2,comment:2,comments:2,sms:2,notification:1}},
  {k:'media',   label:'Media & Playback',    color:G,  kw:{play:3,pause:2,stop:2,music:3,musical:2,audio:3,sound:2,video:3,videos:2,film:3,films:2,movie:2,movies:2,camera:3,cameras:2,photo:2,photos:2,photography:2,microphone:3,headphones:3,speaker:2,speakers:2,record:2,volume:2,note:1,notes:1}},
  {k:'files',   label:'Files & Documents',   color:O,  kw:{file:3,files:3,folder:3,folders:3,document:3,documents:3,page:2,pages:2,paper:2,papers:1,clipboard:3,copy:2,paste:1,download:3,upload:3,archive:2,pdf:2,attachment:2,attachments:2,save:2}},
  {k:'users',   label:'Users & People',      color:B,  kw:{user:3,users:3,person:2,people:2,profile:3,profiles:2,account:3,accounts:2,avatar:3,team:2,teams:2,group:2,groups:2,contact:2,contacts:2,member:2,members:2,id:1,identity:2}},
  {k:'money',   label:'Commerce & Money',    color:G,  kw:{money:3,cash:2,currency:2,currencies:2,dollar:3,dollars:2,coin:2,coins:2,cart:3,carts:2,shopping:3,shop:3,store:2,stores:2,purchase:2,payment:3,payments:2,buy:2,sell:2,price:2,sale:2,bag:1,wallet:3,'credit card':3,credit:2,bank:2,banking:2,finance:2,invoice:2,receipt:2,tag:2,tags:1,basket:2}},
  {k:'settings',label:'Settings & Tools',    color:O,  kw:{settings:3,setting:3,gear:3,gears:3,cog:3,cogs:2,tool:3,tools:3,wrench:3,configuration:3,configure:2,options:2,controls:2,control:2,preferences:2,toolbox:2,screwdriver:2,hammer:2,maintenance:2,fix:1,repair:2}},
  {k:'data',    label:'Data & Analytics',    color:B,  kw:{chart:3,charts:3,graph:3,graphs:3,analytics:3,statistics:3,statistic:2,data:3,dashboard:3,report:2,reports:2,pie:2,bar:1,trend:2,trends:2,metric:2,metrics:2,diagram:2,diagrams:2,plot:2,histogram:2,percentage:1,growth:1}},
  {k:'devices', label:'Devices & Hardware',  color:G,  kw:{computer:3,computers:3,laptop:3,laptops:2,desktop:2,monitor:2,monitors:2,screen:2,mobile:3,smartphone:3,tablet:3,device:2,devices:2,server:3,servers:2,printer:2,printers:2,keyboard:2,keyboards:2,mouse:2,hardware:2,chip:2,processor:2,disk:2,usb:2,battery:2}},
  {k:'security',label:'Security & Privacy',  color:O,  kw:{lock:3,locks:2,locked:2,unlock:2,key:3,keys:2,shield:3,shields:2,security:3,secure:2,password:3,passwords:2,protect:2,protection:2,safe:2,safety:2,privacy:3,encryption:2,firewall:2,vault:2,fingerprint:2,guard:1}},
  {k:'status',  label:'Status & Alerts',     color:B,  kw:{warning:3,warnings:2,error:3,errors:2,alert:3,alerts:2,check:3,checkmark:3,success:2,info:2,information:2,notification:3,notifications:2,bell:3,bells:2,flag:2,flags:2,exclamation:2,question:1,'thumbs up':2,help:2,caution:2,danger:2,ok:1}},
  {k:'time',    label:'Time & Calendar',     color:G,  kw:{clock:3,clocks:3,time:3,timer:2,calendar:3,calendars:3,date:2,dates:2,schedule:3,scheduling:2,watch:2,watches:2,hourglass:3,stopwatch:3,deadline:2,alarm:2,hour:1,minute:1,appointment:2,reminder:2}},
  {k:'location',label:'Location & Maps',     color:O,  kw:{map:3,maps:3,location:3,locations:2,pin:3,pins:2,marker:2,globe:3,world:2,navigation:2,compass:3,gps:3,destination:2,route:2,travel:1,earth:2,country:1,city:1,address:2,place:2,geography:2}},
  {k:'cloud',   label:'Cloud & Network',     color:B,  kw:{cloud:3,clouds:2,network:3,networks:2,networking:2,internet:3,web:3,website:2,wifi:3,connection:2,connections:2,connectivity:2,sync:2,wireless:2,broadcast:2,signal:2,online:2,link:2,links:1,satellite:2,router:2}},
  {k:'dev',     label:'Dev & Code',          color:G,  kw:{code:3,coding:3,programming:3,program:2,software:3,developer:3,development:2,bug:3,bugs:2,debug:2,terminal:3,database:3,databases:2,api:3,script:2,scripts:2,binary:2,algorithm:2,function:1,git:2,version:1,compile:2,html:2}},
  {k:'ai',      label:'AI & Robots',         color:O,  kw:{robot:3,robots:3,robotic:2,ai:3,'artificial intelligence':3,brain:3,brains:2,automation:3,automated:2,bot:3,bots:2,cyborg:2,android:2,machine:2,intelligence:2,neural:2,smart:1,think:1,thinking:1}},
  {k:'social',  label:'Social & Engagement', color:B,  kw:{star:3,stars:3,heart:3,hearts:2,love:2,like:2,likes:2,share:3,sharing:2,'thumbs up':3,thumb:2,thumbs:2,badge:2,badges:2,award:3,awards:2,ribbon:2,ribbons:2,trophy:3,trophies:2,medal:2,medals:2,prize:2,follow:2,favorite:2,favorites:2,rating:2}},
  {k:'nature',  label:'Nature & Weather',    color:G,  kw:{weather:3,sun:3,sunny:2,rain:2,rainy:2,snow:2,storm:2,cloud:1,clouds:1,tree:3,trees:2,leaf:3,leaves:2,plant:2,plants:2,flower:2,flowers:2,nature:3,eco:2,green:1,environment:2,recycle:2,recycling:2,water:1,wind:2,lightning:2}},
  {k:'health',  label:'Health & Medical',    color:O,  kw:{medical:3,medicine:2,health:3,healthcare:2,hospital:3,doctor:3,doctors:2,nurse:2,heart:1,cross:2,'first aid':3,pill:3,pills:2,pharmacy:2,stethoscope:3,bandage:2,ambulance:2,clinic:2,patient:2,wellness:2,fitness:2}},
  {k:'edu',     label:'Education & Learning',color:B,  kw:{book:3,books:3,school:3,schools:2,academic:3,academics:2,education:3,educational:2,graduation:3,graduate:2,learn:2,learning:3,study:2,student:2,students:2,teacher:2,pencil:3,pen:2,notebook:2,library:2,diploma:2,lesson:2,knowledge:2,classroom:2}},
  {k:'transport',label:'Transport & Travel', color:G,  kw:{car:3,cars:2,plane:3,planes:2,airplane:3,travel:2,traveling:2,transport:3,transportation:2,truck:2,trucks:2,bike:2,bicycle:3,bus:2,buses:2,train:3,trains:2,ship:2,ships:2,boat:2,rocket:3,vehicle:2,vehicles:2,flight:2,luggage:2,road:1}},
  {k:'food',    label:'Food & Drink',        color:O,  kw:{food:3,foods:2,coffee:3,drink:2,drinks:2,restaurant:2,cup:2,cups:2,meal:2,meals:2,fruit:2,fruits:2,pizza:2,burger:2,cake:2,bread:2,kitchen:2,cooking:2,dinner:2,breakfast:2,beverage:2,wine:2,tea:2,snack:2}},
  {k:'office',  label:'Office & Business',   color:B,  kw:{business:3,office:3,offices:2,briefcase:3,meeting:3,meetings:2,presentation:3,presentations:2,handshake:3,corporate:2,company:2,companies:2,desk:2,workplace:2,professional:2,manager:2,employee:2,career:2,suit:2,boardroom:2,strategy:2,workflow:2}},
  {k:'symbols', label:'Symbols & Shapes',    color:G,  kw:{symbol:3,symbols:3,icon:3,icons:3,sign:3,signs:3,button:3,buttons:2,shape:3,shapes:3,geometric:2,abstract:2,circle:2,square:2,triangle:2,arrow:1,logo:3,metaphor:2,metaphors:2,silhouette:2,pictogram:3,glyph:3,emblem:2,sphere:1,'3-d':1}}
];

const ICON_WORDS = {icon:5,icons:5,symbol:4,symbols:4,sign:3,signs:3,button:3,buttons:3,metaphor:3,metaphors:3,silhouette:4,silhouettes:4,logo:4,logos:4,pictogram:5,glyph:5,emblem:3,badge:2,simple:3,flat:3,outline:3,outlines:3,shape:2,shapes:2,sphere:1};
const PENALTY_WORDS = {photo:4,photograph:4,photographs:4,realistic:3,scene:3,scenes:3,landscape:4,landscapes:4,cartoon:2,cartoons:2,expletive:5,expletives:5,text:3,texts:3,word:2,words:3,letter:2,letters:3,handwriting:4,handwritten:4,paragraph:4,sentence:4,sentences:4,quotation:3,quote:2};
const PEOPLE_WORDS = new Set(['man','woman','men','women','people','person','boy','girl','guy','lady','businessman','businesswoman','kid','kids','child','children','crowd']);
const STOP = new Set(['the','a','an','and','of','to','in','on','for','with','s','is','are','at','by']);

function clipWords(file){
  const stem = file.replace(/\.svg$/i,'');
  const parts = stem.split(',');
  let id = parts[parts.length-1], tags = parts.slice(0,-1);
  if(!/^MC/i.test(id)){ tags = parts; id=''; }
  const words = new Set();
  for(const t of tags){
    for(const w of t.toLowerCase().split(/[^a-z0-9]+/)){
      if(w && !STOP.has(w)) words.add(w);
    }
  }
  return {tags, id, words, joined:tags.join(' ').toLowerCase()};
}
function hasKw(kw, cw){
  if(kw.indexOf(' ')===-1) return cw.words.has(kw);
  return kw.split(' ').every(p=>cw.words.has(p)); // multiword
}

const N = ALL.length;
const CAT = new Array(N), W = new Array(N), ICON = new Array(N);
const CATCOUNT = new Array(CATS.length).fill(0);

for(let i=0;i<N;i++){
  const file = ALL[i].slice(ALL[i].lastIndexOf('/')+1);
  const cw = clipWords(file);
  // category scoring
  let bestRaw=0, bestCat=-1;
  for(let c=0;c<CATS.length;c++){
    const kw = CATS[c].kw; let s=0;
    for(const k in kw){ if(hasKw(k,cw)) s += kw[k]; }
    if(s>bestRaw){ bestRaw=s; bestCat=c; }
  }
  CAT[i]=bestCat;
  W[i]=Math.min(999, bestRaw*10);
  if(bestCat>=0) CATCOUNT[bestCat]++;
  // icon suitability
  let iconBonus=0;
  for(const k in ICON_WORDS){ if(cw.words.has(k)) iconBonus+=ICON_WORDS[k]; }
  iconBonus=Math.min(30,iconBonus);
  const wc = cw.words.size;
  const concision = wc<=3?18: wc<=5?11: wc<=8?5:0;
  const catBonus = Math.min(20, bestRaw*2);
  let penalty=0;
  for(const k in PENALTY_WORDS){ if(cw.words.has(k)) penalty+=PENALTY_WORDS[k]; }
  let peopleN=0; for(const w of cw.words) if(PEOPLE_WORDS.has(w)) peopleN++;
  if(peopleN>0 && wc>6) penalty+=6;
  ICON[i]=Math.max(0,Math.min(100, Math.round(15 + iconBonus + concision + catBonus - penalty)));
}

const slimCats = CATS.map(c=>({k:c.k,label:c.label,color:c.color}));
const out =
  'window.CATS='+JSON.stringify(slimCats)+';\n'+
  'window.CATCOUNT='+JSON.stringify(CATCOUNT)+';\n'+
  'window.CLIPART='+JSON.stringify(ALL)+';\n'+
  'window.CAT='+JSON.stringify(CAT)+';\n'+
  'window.W='+JSON.stringify(W)+';\n'+
  'window.ICON='+JSON.stringify(ICON)+';\n';
fs.writeFileSync('clipart-index.js', out);

// ---- report ----
const uncat = CAT.filter(c=>c===-1).length;
console.log('Total clips:', N);
console.log('Uncategorized:', uncat, '('+(100*uncat/N).toFixed(1)+'%)');
console.log('Index size: '+(out.length/1024/1024).toFixed(1)+' MB');
console.log('\nCategory distribution (by primary):');
CATS.map((c,i)=>[c.label,CATCOUNT[i]]).sort((a,b)=>b[1]-a[1])
  .forEach(([l,n])=>console.log('  '+String(n).padStart(6)+'  '+l));
// top icon picks sanity
const order=[...Array(N).keys()].sort((a,b)=>ICON[b]-ICON[a]||W[b]-W[a]);
console.log('\nTop 12 app-icon picks:');
order.slice(0,12).forEach(i=>{
  const f=ALL[i].slice(ALL[i].lastIndexOf('/')+1).replace(/,MC\d+\.svg$/i,'');
  console.log('  ICON='+String(ICON[i]).padStart(3)+' W='+String(W[i]).padStart(3)+' ['+(CAT[i]>=0?CATS[CAT[i]].k:'-')+'] '+f.slice(0,50));
});
