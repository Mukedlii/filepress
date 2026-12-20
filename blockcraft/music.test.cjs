'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {TRACKS,createPlayer}=require('./music.js');
function fixture(saved){
  const events={},writes=new Map();let hidden=false,played=0,paused=0,zero=0;
  let audio={paused:true,volume:1,loop:false,src:'',addEventListener(k,f){events[k]=f},
    play(){this.paused=false;played++;return Promise.resolve()},pause(){this.paused=true;paused++;events.pause?.()}};
  const storage={getItem:()=>saved,setItem:(k,v)=>writes.set(k,v)};
  const gain={gain:{value:1,setTargetAtTime(v){zero=v}},connect(){}};
  const ctx={state:'running',currentTime:0,destination:{},createGain:()=>gain,createMediaElementSource:()=>({connect(){}})};
  const player=createPlayer({storage,makeAudio:()=>audio,isHidden:()=>hidden});
  return {player,audio,ctx,writes,events,setHidden(v){hidden=v},getPlayed:()=>played,getPaused:()=>paused,getGain:()=>zero};
}
test('default music starts only on user activation, playlist rotates and volume is independent',async()=>{
 const f=fixture(),{player,audio,ctx}=f;
 assert.equal(f.getPlayed(),0);assert.equal(player.state().enabled,true);assert.equal(player.state().mode,'mix');
 player.resume(ctx);assert.equal(f.getPlayed(),0);
 player.start(ctx);await Promise.resolve();assert.equal(f.getPlayed(),1);assert.match(audio.src,/neon-quarry.mp3$/);
 player.setVolume(.6);assert.equal(f.getGain(),.6);
 f.events.ended();await Promise.resolve();assert.match(audio.src,/iron-pulse.mp3$/);assert.equal(f.getPlayed(),2);
 player.select('skyline-drift',ctx);await Promise.resolve();assert.match(audio.src,/skyline-drift.mp3$/);assert.equal(audio.loop,true);
 player.next(ctx);await Promise.resolve();assert.equal(player.state().mode,TRACKS[0].id);
});
test('hidden app pauses, preferences are persisted and mute survives reload',async()=>{
 const f=fixture(),{player,audio,ctx}=f;
 player.start(ctx);await Promise.resolve();
 f.setHidden(true);player.pause();player.resume(ctx);assert.equal(audio.paused,true);
 f.setHidden(false);player.resume(ctx);await Promise.resolve();assert.equal(audio.paused,false);
 player.setEnabled(false,ctx);assert.equal(audio.paused,true);
 player.resume(ctx);assert.equal(audio.paused,true);
 const restored=fixture(f.writes.get('blockcraft_audio_v1'));
 restored.player.start(restored.ctx);assert.equal(restored.getPlayed(),0);assert.equal(restored.player.state().enabled,false);
});
test('invalid saved preferences fall back and volume is clamped',()=>{
 const f=fixture(JSON.stringify({volume:10,mode:'not_a_track',enabled:'false'}));
 assert.equal(f.player.state().enabled,true);assert.equal(f.player.state().volume,1);
 assert.equal(f.player.state().mode,'mix');f.player.setVolume(-5);assert.equal(f.player.state().volume,0);
});
