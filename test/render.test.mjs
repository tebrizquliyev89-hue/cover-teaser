import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {
  WIDTH, HEIGHT, FPS, MAX_SECONDS, MAX_COVER_BYTES, MAX_AUDIO_BYTES, CoverTeaserError,
  canRecord, renderCoverTeaser, validateAudio, validateCover
} from '../dist/cover-teaser.mjs';

const file = (name, type, size = 10) => ({name, type, size});
const cover = file('art.png','image/png');
const audio = file('audio.wav','audio/wav');
const isCode = code => e => e instanceof CoverTeaserError && e.code === code;

test('portrait output and target length', () => {
  assert.deepEqual([WIDTH, HEIGHT, FPS, MAX_SECONDS], [720,1280,24,15]);
});
test('image type, extension fallback, empty and oversized files', () => {
  for (const f of [file('c.jpeg','image/jpeg',MAX_COVER_BYTES), file('A.WEBP',''),cover]) validateCover(f);
  for (const f of [null, file('c.svg','image/svg+xml'),file('a.png','text/plain'),file('e.png','image/png',0),
      file('a.png','image/png',MAX_COVER_BYTES+1)]) assert.throws(()=>validateCover(f),isCode('cover'));
});
test('audio MIME variations and non-audio rejection', () => {
  for (const f of [file('A.M4A','video/mp4'),file('audio.webm','video/webm'),file('f.mp3','',MAX_AUDIO_BYTES),audio]) validateAudio(f);
  for (const f of [file('a.mp4','video/mp4'),file('b.wav','image/png'),file('zero.wav','audio/wav',0),
      file('s.wav','audio/wav',MAX_AUDIO_BYTES+1)]) assert.throws(()=>validateAudio(f),isCode('audio'));
});
test('non-browser calls fail predictably', async () => {
  assert.equal(canRecord(),false);
  await assert.rejects(renderCoverTeaser({cover,audio}),isCode('unsupported'));
  await assert.rejects(renderCoverTeaser({cover,audio,signal:AbortSignal.abort()}),isCode('cancelled'));
});

// Exercise the renderer against deterministic media doubles. Real codecs need a browser.
function install(t, options = {}) {
  const events = {urls:[], revokes:[], attempts:[], stops:0, closed:0, drawn:0, pauses:0, times:[]};
  const globals = {
    requestAnimationFrame:fn => {events.paint=fn; return 1;},
    cancelAnimationFrame:() => {events.paint=null;},
    Image:class {
      naturalWidth=options.width || 700; naturalHeight=800;
      async decode() { if (options.badImage) throw Error(); }
      removeAttribute() {}
    },
    MediaStream:class {constructor(tracks){this.tracks=tracks;}},
    MediaRecorder:class {
      static isTypeSupported(type) { return !options.webmOnly || type.startsWith('video/webm'); }
      constructor(stream,{mimeType}) { this.mimeType=mimeType;this.state='inactive'; }
      start(){
        events.attempts.push(this.mimeType);
        if(options.failMp4 && this.mimeType.includes('mp4')) throw Error();
        this.state='recording';
      }
      stop(){
        this.state='inactive';
        queueMicrotask(()=>{
          if(!options.empty) this.ondataavailable?.({data:new Blob(['demo'],{type:options.reportType||this.mimeType})});
          this.onstop?.();
        });
      }
    },
    AudioContext:class {
      createMediaElementSource(){return {connect(){}};}
      createAnalyser(){return {frequencyBinCount:128,connect(){},getByteFrequencyData(a){a.fill(50);}};}
      createMediaStreamDestination(){return {stream:track('Audio')};}
      async resume() {}
      async close() {events.closed++;}
    },
    HTMLCanvasElement:class {
      captureStream(){return track('Video');}
      getContext(){return {
        createLinearGradient:()=>({addColorStop(){}}),fillRect(){},drawImage(){events.drawn++;}
      };}
    },
    document: {createElement: kind => {
      if(kind==='canvas') return new globals.HTMLCanvasElement();
      const p={
        duration: options.duration ?? 1, currentTime:0,
        set src(value){ if(!options.hang) queueMicrotask(()=>this.onloadedmetadata?.()); },
        async play(){
          if(options.playError) throw Error('decode failed');
          if(options.stall) return;
          p.currentTime=0.4;
          events.paint(100);
          if(options.long) {p.currentTime=15;t.mock.timers.tick(15001);}
          else p.onended();
        },
        pause(){events.pauses++;}, removeAttribute(){},load(){}
      };
      return p;
    }}
  };
  function track(kind){
    const tr={stop:()=>events.stops++};
    return {getTracks:()=>[tr],['get'+kind+'Tracks']:()=>[tr]};
  }
  for(const [key,value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(old) Object.defineProperty(globalThis,key,old); else delete globalThis[key];});
  }
  t.mock.method(URL,'createObjectURL',f=>{events.urls.push(f.name);return 'blob:'+f.name;});
  t.mock.method(URL,'revokeObjectURL',url=>events.revokes.push(url));
  return events;
}
function clean(e,count=2) {
  assert.deepEqual(e.revokes,e.urls.map(x=>'blob:'+x));
  assert.equal(e.closed,1);
  assert.equal(e.stops,count);
  assert.ok(e.pauses>=1);
  assert.ok(!e.paint);
}
test('records an MP4 and releases tracks, URLs and audio context',async t=>{
  const e=install(t);
  const out=await renderCoverTeaser({cover,audio,onProgress:v=>e.times.push(v)});
  assert.equal(out.extension,'mp4');assert.equal(out.blob.type,'video/mp4');
  assert.equal(out.blob.size,4);assert.deepEqual(e.times,[0.4,1]);assert.ok(e.drawn>=3);
  clean(e);
});
test('Auto falls back on a synchronous MP4 startup failure',async t=>{
  const e=install(t,{failMp4:true});
  assert.equal((await renderCoverTeaser({cover,audio})).extension,'webm');
  assert.equal(e.attempts.length,3);clean(e);
});
test('explicit WebM stays WebM',async t=>{
  const e=install(t);
  assert.equal((await renderCoverTeaser({cover,audio,format:'webm'})).extension,'webm');
  assert.ok(e.attempts.every(x=>x.startsWith('video/webm')));clean(e);
});
test('unavailable explicit MP4 fails before opening files',async t=>{
  const e=install(t,{webmOnly:true});
  await assert.rejects(renderCoverTeaser({cover,audio,format:'mp4'}),isCode('unsupported'));
  assert.equal(e.urls.length,0);
});
test('never mislabels an unexpected container',async t=>{
  const e=install(t,{reportType:'video/webm'});
  await assert.rejects(renderCoverTeaser({cover,audio,format:'mp4'}),isCode('encode'));
  clean(e);
});
test('long audio stops at 15 seconds of the audio clock',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const e=install(t,{duration:120,long:true});
  await renderCoverTeaser({cover,audio,onProgress:v=>e.times.push(v)});
  assert.equal(e.times.at(-1),1);assert.equal(e.times[0],.4/15);clean(e);
});
for (const [label,opts,code,tracks] of [
  ['empty recorded output',{empty:true},'encode',2],
  ['failed audio playback',{playError:true},'audio',2],
  ['oversized decoded image',{width:60000},'cover',1],
  ['undecodable image',{badImage:true},'cover',1],
  ['empty audio duration',{duration:0},'audio',1]
]) test(label,async t=>{
  const e=install(t,opts);
  await assert.rejects(renderCoverTeaser({cover,audio}),isCode(code));clean(e,tracks);
});
test('abort during metadata loading cleans up the audio stream',async t=>{
  const e=install(t,{hang:true}), job=new AbortController();
  const task=renderCoverTeaser({cover,audio,signal:job.signal}); job.abort();
  await assert.rejects(task,isCode('cancelled'));clean(e,1);
});
test('cancel active recording without a late result',async t=>{
  const e=install(t,{stall:true}), job=new AbortController();
  const task=renderCoverTeaser({cover,audio,signal:job.signal});
  await new Promise(resolve=>setImmediate(resolve));job.abort();
  await assert.rejects(task,isCode('cancelled'));clean(e);
});
test('timeout stops a stalled decoder',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const e=install(t,{hang:true});
  const task=renderCoverTeaser({cover,audio});
  t.mock.timers.tick(66000);
  await assert.rejects(task,isCode('timeout'));clean(e,1);
});
test('demo compiles as one script without network references',()=>{
  const html=readFileSync(new URL('../CoverTeaser.html',import.meta.url),'utf8');
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/<script[^>]+src=|\b(?:fetch|WebSocket|XMLHttpRequest|sendBeacon)\b|https?:\/\//i);
  const code=html.match(/<script>([\s\S]+?)<\/script>/)[1];
  assert.doesNotThrow(()=>new Function(code));
  const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const [,id] of code.matchAll(/byId\('([\w-]+)'\)/g)) assert.ok(ids.includes(id),id);
});
test('the local sample is exactly two seconds of non-silent PCM',async()=>{
  const source=readFileSync(new URL('../demo/main.js',import.meta.url),'utf8');
  const sound=runInNewContext(source.slice(source.indexOf('function testSound()'),source.indexOf('async function example()'))+'testSound()',{File});
  const buf=Buffer.from(await sound.arrayBuffer());
  assert.equal(buf.toString('ascii',0,4),'RIFF');
  assert.equal(buf.readUInt32LE(40),44100*2*2);
  assert.ok(buf.subarray(44).some(b=>b!==0));
});
