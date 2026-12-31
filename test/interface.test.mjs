// Run the actual standalone script with a small deterministic DOM/media adapter.
// Browser recording capabilities are verified separately with the manual checklist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const page = readFileSync(new URL('../CoverTeaser.html',import.meta.url),'utf8');

function loadApp() {
  const handlers={}, revoked=[], elements={}, tasks=[];
  let urlIndex=0;
  let recorder;
  const element = () => ({
    classList:{toggle(){}},style:{},setAttribute(name,value){this[name]=value;},
    removeAttribute(key){delete this[key];},querySelector(){return {};},pause(){},load(){}
  });
  const canvas = () => ({
    ...element(), width:720,height:1280,
    getContext:()=>({fill(){},lineTo(){},moveTo(){},fillRect(){},arc(){},beginPath(){},drawImage(){},
      createLinearGradient:()=>({addColorStop(){}})}),
    toBlob(fn){fn(new Blob(['test'],{type:'image/png'}));},
    captureStream:()=>({getVideoTracks:()=>[{}],getTracks:()=>[]})
  });
  for (const [,id] of page.matchAll(/ id="([^"]+)"/g)) elements[id]=element();
  elements.art=canvas();
  elements.cover.parentElement=elements.pickCover;
  elements.audio.parentElement=elements.pickAudio;
  elements.format.value='auto';
  const labels=[...page.matchAll(/ data-i="([^"]+)"/g)].map(([,i])=>({dataset:{i}}));
  const document={
    documentElement:{},getElementById:id=>elements[id],querySelectorAll:()=>labels,
    addEventListener(key,handler){handlers[key]=handler;},
    createElement(tag){
      if(tag==='canvas') return canvas();
      return {...element(),currentTime:0,duration:2,
        set src(url){queueMicrotask(()=>this.onloadedmetadata?.());},
        async play(){tasks.push(()=>this.onended?.());}
      };
    }
  };
  const globals={
    document,navigator:{language:'ru-RU'},window:{addEventListener(key,h){handlers[key]=h;}},
    URL:{createObjectURL:()=> 'blob:test-'+(++urlIndex),revokeObjectURL:url=>revoked.push(url)},
    File,Blob,AbortController,Uint8Array,setTimeout,clearTimeout,queueMicrotask,
    requestAnimationFrame:()=>1,cancelAnimationFrame(){},
    MediaStream:class{},HTMLCanvasElement:class{captureStream(){}},
    Image:class{ naturalWidth=720;naturalHeight=720;removeAttribute(){} async decode(){}
      set src(url){queueMicrotask(()=>this.onload?.());}},
    AudioContext:class{
      createMediaElementSource(){return {connect(){}};}
      createAnalyser(){return {frequencyBinCount:128,getByteFrequencyData(){},connect(){}};}
      createMediaStreamDestination(){return {stream:{getAudioTracks:()=>[{}],getTracks:()=>[]}};}
      async resume(){} async close(){}
    },
    MediaRecorder:class{
      static isTypeSupported(mime){return mime.includes('webm');}
      constructor(s,opts){this.mimeType=opts.mimeType;recorder=this;}
      start(){this.state='recording';}
      stop(){this.state='inactive'; this.ondataavailable?.({data:new Blob(['demo'],{type:'video/webm'})}); this.onstop?.();}
    }
  };
  runInNewContext(page.match(/<script>([\s\S]+?)<\/script>/)[1],globals);
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  return {el:elements,handlers,document,revoked,settle,finish:()=>tasks.shift()(),recording:()=>recorder?.state};
}

test('standalone example, export, language switch and reset',async()=>{
  const {el,document,revoked,settle,finish}=loadApp();
  assert.equal(document.documentElement.lang,'ru');
  assert.equal(el.create.disabled,true);
  await el.sample.onclick();
  assert.equal(el.create.disabled,false);
  const job=el.create.onclick();await settle();
  assert.equal(el.busy.hidden,false);
  finish();await job;
  assert.equal(el.download.download,'cover-teaser.webm');
  const url=el.download.href;
  assert.equal(el.video.src,url);
  el.en.onclick();
  assert.equal(el.download.href,url);
  assert.equal(el.saveLabel.textContent,'Download WEBM');
  el.clear.onclick();
  assert.ok(revoked.includes(url));
  assert.equal(el.download.hidden,true);
  assert.equal(el.create.disabled,true);
});
test('hiding the tab cancels recording and subsequent attempts work',async()=>{
  const {el,handlers,document,settle,finish,recording}=loadApp();
  await el.sample.onclick();
  const task=el.create.onclick();await settle();
  assert.equal(recording(),'recording');
  document.hidden=true;handlers.visibilitychange();await task;
  assert.equal(el.download.hidden,true);assert.match(el.status.textContent,/прервана/);
  finish();document.hidden=false;
  const next=el.create.onclick();await settle();finish();await next;
  assert.ok(el.download.href);assert.equal(el.download.hidden,false);
});
test('selecting another format revokes an old result and reports unavailable codecs',async()=>{
  const {el,revoked,settle,finish}=loadApp();
  await el.sample.onclick();const job=el.create.onclick();await settle();finish();await job;
  const url=el.download.href;
  el.format.value='mp4';el.format.onchange();
  assert.ok(revoked.includes(url));assert.equal(el.create.disabled,true);assert.equal(el.video.hidden,true);
  el.format.value='auto';el.format.onchange();assert.equal(el.create.disabled,false);
});
