// Plays every check through real page events, copying the built-in player. Returns those that did not pass.
(async()=>{
 const S=[0,1,2,3,4,5].map(i=>['Space','ShiftLeft','KeyW','KeyD','KeyS','KeyA'][i]),bad=[],ok=[];let axes=[0,0];
 const pad={buttons:Array.from({length:17},()=>({pressed:false})),get axes(){return axes}};let usePad=false;
 Object.defineProperty(navigator,'getGamepads',{value:()=>usePad?[pad]:[],configurable:true});
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 for(const e of SC.data.entries){
  location.hash=e.name;await wait(60);
  const canvas=document.getElementById('stageCanvas');let best=null;
  document.getElementById('play').click();const s=SC.active();s.visible=false;const real=s.check;
  const shadow=SC.create(real.D,{Difficulty:.5,Seed:real.Params.Seed});shadow.Begin();shadow.SetAutoPlay(true);
  let next=0,steps=0,want=[0,0],owed=[0,0];const taps=e.name==="Balance"||e.name==="HotAndCold",down={};const key=(c,on)=>{if(!!down[c]!==on){down[c]=on;window.dispatchEvent(new KeyboardEvent(on?"keydown":"keyup",{code:c,key:"x",cancelable:true}))}};usePad=false;axes=[0,0];
  const usesP=()=>SC.usesPointer(real.GetActive().D);
  const at=(x,y)=>{const r=canvas.getBoundingClientRect(),t=s.view.fit();return{clientX:r.left+t.offset.X+(230+x*300)*t.scale,clientY:r.top+t.offset.Y+(100+y*300)*t.scale}};
  let where={clientX:0,clientY:0};
  while(real.Phase!=='Finished'&&steps++<14400){
   const done=shadow.Phase==='Finished';if(!done)shadow.StepOnce();
   for(;next<shadow.Inputs.length;++next){const[,t,b,x,y]=shadow.Inputs[next];
    if(t===0||t===1){ if(usesP()&&b===0&&!taps)canvas.dispatchEvent(new PointerEvent(t?'pointerup':'pointerdown',{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,button:0,...where}));else window.dispatchEvent(new KeyboardEvent(t?'keyup':'keydown',{code:S[b],key:'x',cancelable:true}));}
    else if(t===2){want=[x,y];if(!taps){usePad=true;axes=[x,-y];}}
    else if(t===3){where=at(x,y);canvas.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',pointerId:1,...where}));}
    else if(t===5)window.dispatchEvent(new KeyboardEvent('keydown',{code:'Key'+String.fromCharCode(x),key:String.fromCharCode(x),cancelable:true}));
   }
   if(taps)for(const i of [0,1]){owed[i]+=want[i];const g=owed[i]>.5?1:owed[i]<-.5?-1:0;owed[i]-=g;key(i?"KeyW":"KeyD",g>0);key(i?"KeyS":"KeyA",g<0);}
   SC.input.poll();real.StepOnce();
  }
  const line=e.name+' '+real.Result.Outcome+' (shadow '+shadow.Result.Outcome+') '+real.Result.Hits+'/'+shadow.Result.Hits+' misses '+real.Result.Misses;
  (real.Result.Outcome===shadow.Result.Outcome?ok:bad).push(line);
  s.visible=true;usePad=false;axes=[0,0];document.getElementById('watch').click();
 }
 return JSON.stringify({ok:ok.length,bad});
})()
