/* Original BlockCraft instrumental soundtrack. All assets are local. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.BCMusic=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const TRACKS=Object.freeze([
    Object.freeze({id:'neon-quarry',name:'Neon Quarry',style:'Bass / dubstep',bpm:144}),
    Object.freeze({id:'iron-pulse',name:'Iron Pulse',style:'Electronic rock',bpm:104}),
    Object.freeze({id:'skyline-drift',name:'Skyline Drift',style:'Melodic dubstep',bpm:138})
  ]);
  const KEY='blockcraft_audio_v1';
  const clamp=n=>Math.min(1,Math.max(0,Number.isFinite(n)?n:.32));
  function createPlayer({storage,makeAudio=()=>new Audio(),isHidden=()=>false,onChange=()=>{}}={}){
    let prefs={enabled:true,volume:.32,mode:'mix'};
    try{
      const data=JSON.parse(storage?.getItem(KEY)||'null');
      if(data&&typeof data==='object'){
        if(typeof data.enabled==='boolean')prefs.enabled=data.enabled;
        if(typeof data.volume==='number')prefs.volume=clamp(data.volume);
        if(data.mode==='mix'||TRACKS.some(t=>t.id===data.mode))prefs.mode=data.mode;
      }
    }catch{}
    let index=prefs.mode==='mix'?0:TRACKS.findIndex(t=>t.id===prefs.mode);
    let audio=null,gain=null,context=null,started=false,loading=null,blocked=false,failed=false,revision=0;
    const state=()=>({...prefs,track:TRACKS[index],started,playing:!!audio&&!audio.paused&&!failed,blocked,failed});
    const notify=()=>{try{onChange(state());}catch{}};
    const save=()=>{try{storage?.setItem(KEY,JSON.stringify(prefs));}catch{}}
    function updateVolume(){
      if(gain&&context){
        try{gain.gain.setTargetAtTime(prefs.volume,context.currentTime,.045);}catch{gain.gain.value=prefs.volume;}
      }else if(audio){try{audio.volume=prefs.volume;}catch{}}
    }
    function source(){
      revision++;loading=null;blocked=false;failed=false;
      if(!audio)return;
      audio.src='./assets/music/'+TRACKS[index].id+'.mp3';
      audio.loop=prefs.mode!=='mix';
      audio.preload='none';
      updateVolume();notify();
    }
    function ensure(ac){
      if(!audio){
        try{audio=makeAudio();}catch{return false;}
        if(!audio)return false;
        audio.preload='none';
        audio.addEventListener('ended',()=>{if(prefs.mode==='mix'){pause();index=(index+1)%TRACKS.length;source();resume(context);}else notify();});
        audio.addEventListener('playing',()=>{blocked=false;failed=false;notify();});
        audio.addEventListener('pause',notify);
        audio.addEventListener('error',()=>{failed=true;notify();});
        // Use the existing Web Audio context for music volume on iOS, where native
        // media-element volume control may be unavailable.
        if(ac&&ac.createMediaElementSource&&ac.createGain){
          try{
            const node=ac.createMediaElementSource(audio);
            const g=ac.createGain();g.gain.value=prefs.volume;
            g.connect(ac.destination);node.connect(g);
            context=ac;gain=g;audio.volume=1;
          }catch{}
        }
        source();
      }
      return true;
    }
    function pause(){
      if(audio){revision++;loading=null;try{audio.pause();}catch{}}
      notify();
    }
    function resume(ac){
      if(!started||!prefs.enabled||isHidden())return;
      if(!ensure(ac)||loading||failed||!audio.paused)return;
      try{
        if(context&&context.state!=='running')Promise.resolve(context.resume()).catch(()=>{});
        const ver=revision;
        const p=audio.play();
        if(p&&typeof p.then==='function'){
          loading=p;
          p.then(()=>{if(ver!==revision)return;loading=null;blocked=false;notify();},
            ()=>{if(ver!==revision)return;loading=null;blocked=true;notify();});
        }else notify();
      }catch{blocked=true;notify();}
    }
    return Object.freeze({
      state,
      start(ac){started=true;resume(ac);notify();},
      resume,
      pause,
      setEnabled(value,ac){prefs.enabled=!!value;save();if(!prefs.enabled)pause();else{if(failed)source();resume(ac);}notify();},
      setVolume(value){prefs.volume=clamp(value);save();updateVolume();notify();},
      combat(on,ac){
        if(prefs.mode!=='mix'||!prefs.enabled)return;
        const target=on?0:2;if(index===target)return;
        pause();index=target;source();resume(ac);
      },
      select(mode,ac){
        if(mode!=='mix'&&!TRACKS.some(t=>t.id===mode))return;
        if(mode===prefs.mode)return;
        prefs.mode=mode;save();
        if(mode!=='mix')index=TRACKS.findIndex(t=>t.id===mode);
        if(audio){pause();source();}
        resume(ac);notify();
      },
      next(ac){
        index=(index+1)%TRACKS.length;
        if(prefs.mode!=='mix'){prefs.mode=TRACKS[index].id;save();}
        if(audio){pause();source();}
        resume(ac);notify();
      }
    });
  }
  return Object.freeze({TRACKS,createPlayer});
});
