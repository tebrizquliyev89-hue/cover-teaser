// UI shared by the standalone file and the offline smoke test.
const byId = id => document.getElementById(id);
const words = {
  ru: {
    title:'Создай видеотизер', lead:'Выбери обложку и аудио. В ролик попадут первые 15 секунд или весь короткий файл.',
    format:'Формат видео', auto:'Авто', create:'Собрать ролик', cancel:'Отменить', sample:'Взять тестовые файлы', clear:'Сбросить',
    privacy:'Файлы остаются на устройстве. Используй материалы, на которые у тебя есть права.',
    coverName:'Обложка', audioName:'Аудио', coverHint:'JPG, PNG, WebP · до 12 МБ', audioHint:'MP3, WAV, M4A и другие · до 64 МБ',
    idle:'В режиме «Авто» браузер сначала пробует MP4, затем WebM.', preview:'Предпросмотр видео',
    running:'Идёт запись. Оставь вкладку открытой и не сворачивай браузер.', example:'Готов тест на 2 секунды с тихим шумом. Нажми «Собрать ролик».',
    ready:'Готово. Проверь видео и звук в плеере и сохрани файл.', save:'Скачать', export:'Экспорт', sec:'с',
    cover:'Выбери корректную обложку JPG, PNG или WebP до 12 МБ и 40 мегапикселей.',
    audio:'Не удалось прочитать аудио. Попробуй MP3 или WAV до 64 МБ.', cancelled:'Запись отменена. Можно начать заново.',
    unsupported:'Этот браузер не поддерживает запись в выбранном формате. Попробуй «Авто», Chrome или Edge на компьютере.',
    encode:'Не удалось записать видео. Попробуй другой формат или перезапусти браузер.', timeout:'Истекло время записи. Попробуй другой файл и оставь вкладку открытой.',
    interrupted:'Запись прервана, потому что вкладка скрыта. Запусти запись ещё раз и оставь вкладку открытой.',
    player:'Браузер не смог открыть результат. Попробуй проиграть скачанный файл или выбрать другой формат.'
  },
  en: {
    title:'Make a video teaser', lead:'Pair a cover with the first 15 seconds of your audio. Shorter files play to the end.',
    format:'Video format', auto:'Auto', create:'Create clip', cancel:'Cancel', sample:'Use test files', clear:'Reset',
    privacy:'Your files stay on this device. Use media you have permission to share.',
    coverName:'Cover image', audioName:'Audio track', coverHint:'JPG, PNG, WebP · up to 12 MB', audioHint:'MP3, WAV, M4A and more · up to 64 MB',
    idle:'Auto tries MP4 first, then WebM.', preview:'Video preview', running:'Recording in real time. Keep this tab visible.',
    example:'Two seconds of quiet test noise are ready. Select “Create clip”.', ready:'Done. Check the picture and sound in the player, then save the file.',
    save:'Download', export:'Export', sec:'s', cover:'Choose a valid JPG, PNG or WebP under 12 MB and up to 40 megapixels.',
    audio:'Cannot read this audio file. Try an MP3 or WAV up to 64 MB.', cancelled:'Recording cancelled. You can try again.',
    unsupported:'Recording is unavailable in this format. Try Auto or open the file in desktop Chrome or Edge.',
    encode:'Could not encode the video. Try another format or restart the browser.', timeout:'Recording timed out. Try another file and keep this tab visible.',
    interrupted:'The tab was hidden. Restart recording and keep this tab visible.',
    player:'The browser could not preview this file. Check the download in a media player or try another format.'
  }
};
let lang = /^ru/i.test(navigator.language) ? 'ru' : 'en';
let coverFile, audioFile, coverURL, resultURL, controller, resultFormat;
let samplePending = false;
let message = 'idle';
let interruption = false;
const art = byId('art'), video = byId('video'), format = byId('format');

function present() {
  const ui = words[lang];
  const locked = Boolean(controller || samplePending);
  const supported = canRecord(format.value);
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i]').forEach(node => { node.textContent = ui[node.dataset.i]; });
  for (const code of ['ru', 'en']) byId(code).setAttribute('aria-pressed', String(lang === code));
  for (const [field, file] of [['cover', coverFile], ['audio', audioFile]]) {
    const input = byId(field);
    input.setAttribute('aria-label', ui[field + 'Name']);
    input.disabled = locked;
    const label = input.parentElement;
    label.classList.toggle('locked', locked);
    label.classList.toggle('ready', Boolean(file));
    label.querySelector('.plus').textContent = file ? '✓' : '+';
    byId(field + 'Name').textContent = file ? file.name : ui[field + 'Name'];
    byId(field + 'Hint').textContent = file ? ui[field + 'Name'] + ' · ' + (file.size / 1048576).toFixed(2) + ' MB' : ui[field + 'Hint'];
  }
  byId('sample').disabled = format.disabled = locked;
  byId('clear').disabled = locked || !(coverFile || audioFile || resultURL);
  byId('create').disabled = locked || !supported || !(coverFile && audioFile);
  byId('create').hidden = Boolean(controller || resultURL);
  byId('busy').hidden = !controller;
  byId('download').hidden = !resultURL;
  video.hidden = !resultURL;
  art.hidden = Boolean(resultURL);
  byId('saveLabel').textContent = ui.save + ' ' + (resultFormat || '').toUpperCase();
  byId('duration').textContent = '≤ 15 ' + ui.sec;
  byId('stage').setAttribute('aria-label', ui.preview);
  video.setAttribute('aria-label', ui.preview);
  art.setAttribute('aria-label', ui.preview);
  byId('progress').setAttribute('aria-label', ui.export);
  const code = !supported && !controller && !resultURL ? 'unsupported' : message;
  byId('status').textContent = ui[code] || ui.encode;
  byId('status').classList.toggle('error', !['idle','example','ready','running','cancelled'].includes(code));
}

// A geometric test card. All pixels are drawn locally.
function testCard() {
  const c = document.createElement('canvas');
  c.width = c.height = 720;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0,0,0,720);
  sky.addColorStop(0,'#372681'); sky.addColorStop(.51,'#f49375'); sky.addColorStop(1,'#ffb777');
  g.fillStyle=sky; g.fillRect(0,0,720,720);
  g.fillStyle='#ffedb2'; g.beginPath(); g.arc(414,320,165,0,Math.PI*2); g.fill();
  for(let i=0;i<80;i++) {
    g.fillStyle='rgba(255,244,198,.65)';
    g.fillRect((i*179+17)%720, (i*i*31+21)%181, (i%3)+1,(i%3)+1);
  }
  for(let k=0;k<8;k++) {
    g.fillStyle=['#a35688','#83467e','#673477','#512a69','#3b285f','#2a2050','#1b173a','#121027'][k];
    g.beginPath(); g.moveTo(0,720);
    for(let x=0;x<=720;x+=3) {
      const y=390+k*48+45*Math.sin(x/118+k*.89)+13*Math.cos(x/53-k*.75)+4*Math.cos(x/17+k);
      g.lineTo(x,y);
    }
    g.lineTo(720,720); g.fill();
  }
  return c;
}
function preview(source) {
  const picture = source || testCard();
  const spectrum = {frequencyBinCount:128, getByteFrequencyData(a) {
    for(let i=0;i<a.length;i++) a[i]=36+Math.floor(160*Math.abs(Math.sin(Math.log(i+1)*4.3)*Math.cos(i*.48)));
  }};
  framePainter(art,picture,spectrum)(0);
}
function releaseResult() {
  if (!resultURL) return;
  const old = resultURL;
  resultURL = resultFormat = null;
  video.pause();
  video.removeAttribute('src'); video.load();
  byId('download').removeAttribute('href');
  URL.revokeObjectURL(old);
}
function showCover(file) {
  if (coverURL) URL.revokeObjectURL(coverURL);
  coverURL = null;
  preview();
  if (!file) return;
  const picture = new Image();
  const localURL = coverURL = URL.createObjectURL(file);
  picture.onload = () => {
    if (coverURL !== localURL) return;
    if (picture.naturalWidth * picture.naturalHeight > 40000000) picture.onerror();
    else preview(picture);
  };
  picture.onerror = () => {
    if (coverURL !== localURL) return;
    URL.revokeObjectURL(localURL); coverURL = null;
    coverFile = null; message = 'cover';
    present();
  };
  picture.src = localURL;
}
function choose(field) {
  const input = byId(field);
  const file = input.files[0];
  if (!file || controller || samplePending) return;
  input.value = '';
  try {
    if (field === 'cover') validateCover(file);
    else validateAudio(file);
  } catch (error) { message = error.code; present(); return; }
  releaseResult();
  message = 'idle';
  if (field === 'cover') { coverFile = file; showCover(file); }
  else audioFile = file;
  present();
}

// Quiet, deterministic noise exercises the audio path without bundling any music.
function testSound() {
  const rate=44100, samples=rate*2;
  const raw=new ArrayBuffer(44+samples*2);
  const v=new DataView(raw);
  function put(offset,text) { for(let i=0;i<text.length;i++) v.setUint8(offset+i,text.charCodeAt(i)); }
  put(0,'RIFF'); v.setUint32(4,36+samples*2,true); put(8,'WAVEfmt ');
  v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
  v.setUint32(24,rate,true); v.setUint32(28,rate*2,true);
  v.setUint16(32,2,true); v.setUint16(34,16,true); put(36,'data'); v.setUint32(40,samples*2,true);
  let seed=9034, smooth=0;
  for(let i=0;i<samples;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    smooth=.7*smooth+.3*(seed/2147483648-1);
    v.setInt16(44+i*2,smooth*3900*Math.sin(Math.PI*i/samples),true);
  }
  return new File([raw],'test-noise.wav',{type:'audio/wav'});
}
async function example() {
  if (controller || samplePending) return;
  samplePending=true; present();
  try {
    const png=await new Promise(resolve => testCard().toBlob(resolve, 'image/png'));
    if(!png) throw Error();
    const c=new File([png],'test-cover.png',{type:'image/png'}), a=testSound();
    releaseResult(); coverFile=c; audioFile=a; showCover(c); message='example';
  } catch { message='encode'; }
  finally { samplePending=false; present(); }
}
function setProgress(fraction) {
  byId('progress').value=fraction;
  byId('percent').textContent=Math.floor(100*fraction)+'%';
}
async function create() {
  if (controller || samplePending || !coverFile || !audioFile) return;
  releaseResult(); interruption=false;
  const job=controller=new AbortController();
  setProgress(0); message='running'; present();
  try {
    const {blob,extension}=await renderCoverTeaser({
      cover:coverFile, audio:audioFile, format:format.value, signal:job.signal, onProgress:setProgress
    });
    if (job.signal.aborted) throw new CoverTeaserError('cancelled');
    resultURL=URL.createObjectURL(blob);
    resultFormat=extension;
    video.src=resultURL;
    const save=byId('download');
    save.href=resultURL;
    save.download='cover-teaser.'+extension;
    message='ready';
  } catch(error) {
    message=interruption ? 'interrupted' : error instanceof CoverTeaserError ? error.code : 'encode';
  } finally { controller=null; present(); }
}
byId('en').onclick=() => {lang='en';present();};
byId('ru').onclick=() => {lang='ru';present();};
byId('cover').onchange=()=>choose('cover');
byId('audio').onchange=()=>choose('audio');
format.onchange=()=>{releaseResult();message='idle';present();};
byId('create').onclick=create;
byId('sample').onclick=example;
byId('cancel').onclick=()=>controller?.abort();
byId('clear').onclick=()=>{
  releaseResult(); coverFile=audioFile=null; showCover(null);
  format.value='auto'; message='idle'; present();
};
video.onerror=()=>{ if (resultURL) {message='player';present();} };
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && controller) { interruption=true;controller.abort(); }
});
window.addEventListener('pagehide',event=>{
  if (event.persisted) return;
  controller?.abort(); releaseResult();
  if (coverURL) URL.revokeObjectURL(coverURL);
});
preview();
present();
