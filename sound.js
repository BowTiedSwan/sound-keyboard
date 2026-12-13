const $ = selector => document.querySelector(selector)
const canvas = $('canvas'), ctx = canvas.getContext('2d')
const button = $('#capture'), trainButton = $('#train')
const state = $('#state'), hint = $('#hint')
const tokens = $('.tokens'), live = $('#live')
const actions = $('#actions'), trainer = $('#trainer')
const phrase = $('#phrase'), trainStatus = $('#train-status')
const trainWord = $('#train-word'), trainSamples = $('#train-samples')
const trainTyped = $('#train-typed')
const modelState = $('#model-state')
const levels = [], taps = []
let session, demo = true
for (let i=0;i<=10;i++) {
  const label = document.createElement('b')
  label.textContent = String(i).padStart(2,'0')+'s'
  $('.scale').append(label)
}

// Guess keys from each tap: duller taps sit farther right, brighter ones farther left.
const rows = [['qwertyuiop',0],['asdfghjkl',.28],['zxcvbnm',.72]]
const frequency = {e:1,t:.8,a:.72,o:.66,i:.62,n:.6,s:.56,h:.54,r:.53,d:.36,l:.34,u:.24,c:.25,m:.21,f:.19,w:.21,g:.17,y:.18,p:.17,b:.13,v:.09,k:.07,x:.015,j:.015,q:.008,z:.007}
const clamp = (v,min,max) => Math.min(max,Math.max(min,v))

function decode({centroid,bands}) {
  const hz = centroid > 0 ? centroid : 1200
  const x = clamp(.5-.36*Math.log2(hz/2400), 0, 1)
  const body = (bands?.[2]||0)+(bands?.[3]||0)
  const air = (bands?.[5]||0)+(bands?.[6]||0)
  const vertical = clamp((air/(body+air+1e-6)-.08)/.35, 0, 1)
  const row = (1-vertical)*2
  const keys = []
  rows.forEach(([chars,offset],r)=>[...chars].forEach((ch,i)=>{
    const distance = ((x-(i+offset+.5)/10.3)/.18)**2+((row-r)/1.5)**2
    keys.push({ch,score:Math.exp(-distance)*(.55+(frequency[ch]||0)*.9)})
  }))
  return keys.sort((a,b)=>b.score-a.score).slice(0,3).map(key=>key.ch)
}

// A tiny in-browser classifier: spectral fingerprints labelled during calibration.
const sentence = 'the quick brown fox jumps over the lazy dog'
const words = Array.from({length:3},()=>sentence.split(' ')).flat()
const modelKey = 'sound-keyboard-model-v2'
let model = loadModel()
updateModelBadge()

function loadModel() {
  try {
    const saved = JSON.parse(localStorage.getItem(modelKey))
    if (saved?.v === 2 && saved.samples?.length && saved.mean?.length === 9) return saved
  } catch {}
  return null
}
function updateModelBadge() {
  modelState.textContent = model ? 'Trained' : 'Heuristic'
  modelState.classList.toggle('trained', !!model)
  modelState.title = model ? `Trained on ${model.samples.length} taps` : 'Using the built-in heuristic'
}
function features({bands,centroid}) {
  const values = bands || [], out = []
  for (let i=0;i<8;i++) out.push(Math.log((values[i]||0)+1e-4))
  out.push(Math.log((centroid||0)+1))
  return out
}
function vote(z,samples,skip=-1) {
  const nearest = []
  for (let i=0;i<samples.length;i++) {
    if (i===skip) continue
    const sample = samples[i]
    let distance = 0
    for (let k=0;k<z.length;k++) { const diff=z[k]-sample.z[k]; distance+=diff*diff }
    nearest.push({y:sample.y,d:distance})
  }
  nearest.sort((a,b)=>a.d-b.d)
  const votes = {}
  for (const {y,d} of nearest.slice(0,3)) votes[y]=(votes[y]||0)+1/(d+.0001)
  const order = Object.keys(votes).sort((a,b)=>votes[b]-votes[a])
  for (const {y} of nearest) if (!order.includes(y)) order.push(y)
  return order
}
function classify(data) {
  if (!model) return decode(data)
  const x = features(data)
  const z = x.map((v,i)=>(v-model.mean[i])/(model.std[i]||1))
  const order = vote(z,model.samples)
  return order.length ? order.slice(0,3) : decode(data)
}
function train(samples) {
  if (samples.length < 12) return null
  const dim = 9
  const mean = Array(dim).fill(0)
  for (const sample of samples) for (let i=0;i<dim;i++) mean[i]+=sample.x[i]
  for (let i=0;i<dim;i++) mean[i]/=samples.length
  const std = Array(dim).fill(0)
  for (const sample of samples) for (let i=0;i<dim;i++) {
    const diff=sample.x[i]-mean[i]
    std[i]+=diff*diff
  }
  for (let i=0;i<dim;i++) std[i]=Math.sqrt(std[i]/samples.length)||1
  const z = samples.map(sample=>({y:sample.y,z:sample.x.map((v,i)=>(v-mean[i])/std[i])}))
  let correct = 0
  z.forEach((sample,i)=>{ if (vote(sample.z,z,i)[0]===sample.y) correct++ })
  const trained = {v:2,mean,std,samples:z}
  try { localStorage.setItem(modelKey,JSON.stringify(trained)) } catch {}
  model = trained
  updateModelBadge()
  return {count:z.length,accuracy:correct/z.length}
}

function addKey(letters) {
  const item = document.createElement('li')
  item.title = `Tap ${taps.length}: ${letters.map(letter=>letter.toUpperCase()).join(', ')}`
  const best = document.createElement('b')
  best.textContent = letters[0].toUpperCase()
  item.append(best)
  if (letters.length > 1) {
    const alternatives = document.createElement('i')
    alternatives.textContent = letters.slice(1).join(' ')
    item.append(alternatives)
  }
  tokens.append(item)
  while (tokens.children.length > 120) tokens.firstElementChild.remove()
  tokens.scrollLeft = tokens.scrollWidth
  live.textContent = `Tap ${taps.length}: ${letters[0].toUpperCase()}`
    + (letters.length > 1 ? `, or ${letters.slice(1).join(', ')}` : '')
}

function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight, mid = h/2
  const ratio = Math.min(devicePixelRatio,2)
  canvas.width = w*ratio
  canvas.height = h*ratio
  ctx.scale(ratio,ratio)
  for (let i=0;i<=100;i++) {
    ctx.fillStyle = i%10 ? '#41443c' : '#85897b'
    ctx.fillRect(Math.min(w-1,w*i/100),h-4,1,i%10 ? -4 : -10)
    if (!(i%10)) {
      ctx.fillStyle='#ffffff0b'
      ctx.fillRect(w*i/100,18,1,h-42)
    }
  }
  ctx.fillStyle='#baff3860'
  ctx.fillRect(0,mid,w,1)
  if (!demo) {
    ctx.fillStyle='#bfff42'
    levels.forEach((v,i)=>{
      const size = mid*Math.min(.92,Math.sqrt(v*16))
      ctx.fillRect(i*w/500,mid-size,Math.max(1,w/500-.5),size*2+1)
    })
    taps.forEach(({frame})=>ctx.fillRect(frame*w/500,h-24,2,6))
    ctx.font='600 11px SFMono-Regular,Consolas,monospace'
    ctx.textAlign='center'
    ctx.fillStyle='#dcff8c'
    let lastX=-99
    taps.forEach(({frame,letters})=>{
      const x=(frame+.5)*w/500
      if (x-lastX<12) return
      ctx.fillText(letters[0].toUpperCase(),x,h-34)
      lastX=x
    })
    ctx.fillRect(levels.length*w/500,15,1,h-40)
    return
  }
  // Standby illustration: granular, mirrored bands of sound.
  let seed=981
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  const peaks=[[.11,.03,.13],[.21,.021,.34],[.27,.033,.2],[.365,.029,.61],
    [.42,.019,.24],[.5,.034,.95],[.543,.018,.3],[.62,.038,.49],
    [.719,.019,.36],[.767,.025,.22],[.87,.035,.15]]
  ctx.globalCompositeOperation='lighter'
  for(let x=0;x<w;x+=1.6){
    const u=x/w
    let a=.015+.047*Math.sin(Math.PI*u)**2
    for(const [center,width,gain] of peaks) a+=gain*Math.exp(-(((u-center)/width)**2))
    const size=mid*a*(.26+.73*random())
    ctx.fillStyle='#a8fb3230'
    ctx.fillRect(x,mid-size,1,size*2)
    ctx.fillStyle='#bfff44'
    for(let i=0;i<38+size*.7;i++){
      ctx.globalAlpha=.12+.8*random()
      ctx.fillRect(x+random()*2,mid+size*(random()-.5)*random()*2.2,1.15,1.15)
    }
    ctx.globalAlpha=.34
    for(let i=0;i<12;i++)
      ctx.fillRect(x+random()*6,mid+(random()-.5)*(mid*a*2+50)*random(),1,1)
  }
}
new ResizeObserver(draw).observe(canvas)

function clock(ms) {
  const digits=String(Math.floor(ms/10)).padStart(4,'0')
  $('time').innerHTML=`00:${digits.slice(0,2)}<small>.${digits.slice(2)}</small>`
}
function finish(error) {
  const s=session
  if(!s) return
  session=null
  clearTimeout(s.timer)
  clearTimeout(s.train?.gap)
  clearTimeout(s.train?.endTimer)
  s.stream?.getTracks().forEach(t=>t.stop())
  s.audio?.close()
  navigator.mediaDevices?.removeEventListener('devicechange', changed)
  button.disabled=false
  trainButton.disabled=false
  if (s.mode==='train') {
    flushCurrent(s)
    finishTraining(s,error)
    return
  }
  $('strong').textContent=error ? 'Try again' : 'Capture again'
  state.textContent=error ? 'Paused' : 'Complete'
  const guess=taps.map(tap=>tap.letters[0]).join('').toUpperCase()
  hint.textContent = error || (taps.length
    ? `${taps.length} taps · ${(levels.length/50).toFixed(2)} seconds · top letters “${guess.slice(0,36)}${guess.length>36?'…':''}”`
    : `${(levels.length/50).toFixed(2)} seconds captured · no taps detected`)
  draw()
}
function changed(){finish('Audio devices changed. Check your built-in microphone and retry.')}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) finish(session?.mode==='train'
    ? 'Training interrupted. Keep this tab visible to try again.'
    : 'Capture interrupted. Keep this tab visible to try again.')
})
const internal = label => /built[- ]?in|internal|macbook|imac|mac studio|mac mini/i.test(label)
  && !/headset|headphone|buds|airpods|bluetooth|usb|external|virtual/i.test(label)

function showTrainer(show) {
  $('time').hidden=show
  $('figure').hidden=show
  $('#keys').hidden=show
  actions.hidden=show
  hint.hidden=show
  trainer.hidden=!show
  if (!show) {
    demo=true
    levels.length=0
    taps.length=0
    tokens.replaceChildren()
    live.textContent=''
    clock(0)
    $('strong').textContent='Start capture'
    draw()
  }
}
function renderPhrase(active, results, error=false) {
  phrase.replaceChildren()
  words.forEach((word,i)=>{
    if (i) phrase.append(' ')
    if (results[i]===true) {
      const el=document.createElement('s'); el.textContent=word; phrase.append(el)
    } else if (results[i]===false) {
      const el=document.createElement('i'); el.textContent=word; phrase.append(el)
    } else if (i===active) {
      const el=document.createElement('b')
      if (error) el.className='bad'
      el.textContent=word
      phrase.append(el)
    } else phrase.append(word)
    if (i%9===8 && i<words.length-1) phrase.append(document.createElement('br'))
  })
  const current=phrase.querySelector('b')
  if (current) {
    const box=phrase.getBoundingClientRect(), rect=current.getBoundingClientRect()
    const top=rect.top-box.top+phrase.scrollTop
    if (top<phrase.scrollTop || top+rect.height>phrase.scrollTop+phrase.clientHeight)
      phrase.scrollTop=Math.max(0,top-phrase.clientHeight/2)
  }
}
function updateTyped(s) {
  const t=s.train
  const word=words[t.word]||''
  const mark=t.error ? ' ✕' : (t.typed && t.typed===word ? ' ✓' : '')
  trainTyped.textContent=`Typed: ${t.typed || '—'}${mark}`
  trainTyped.classList.toggle('bad',!!t.error)
  renderPhrase(t.word,t.results,t.error)
}
function resetTrainer() {
  renderPhrase(0,[],false)
  trainWord.textContent=`Word 1 of ${words.length}`
  trainSamples.textContent='0 samples'
  trainTyped.textContent='Typed: —'
  trainTyped.classList.remove('bad')
  trainStatus.textContent='Waiting for the first word…'
  $('#finish-train').hidden=false
  $('#retry-word').hidden=false
  $('#skip-word').hidden=false
  $('#cancel-train').hidden=false
}
function resetCurrentWord(s,message) {
  const t=s.train
  if (!t) return
  clearTimeout(t.gap); clearTimeout(t.endTimer)
  t.gap=t.endTimer=null
  t.taps=[]
  t.typed=''
  t.error=false
  t.ending=false
  updateTyped(s)
  trainStatus.textContent=message || `Type “${words[t.word]}” again.`
}
function failCurrentWord(s,message) {
  const t=s.train
  if (!t) return
  clearTimeout(t.gap); clearTimeout(t.endTimer)
  t.gap=t.endTimer=null
  t.ending=false
  t.error=true
  updateTyped(s)
  trainStatus.textContent=message
}
function wordTaps(t,word) {
  if (t.typed!==word || t.error) return null
  if (t.taps.length===word.length) return t.taps
  if (t.taps.length===word.length+1) return t.taps.slice(0,word.length)
  return null
}
function acceptCurrentWord(s) {
  const t=s.train
  const word=words[t.word]
  if (!t || !word) return false
  const taps=wordTaps(t,word)
  if (!taps) return false
  taps.forEach((x,i)=>t.samples.push({x,y:word[i]}))
  return true
}
function advanceWord(s,ok) {
  const t=s.train
  t.results[t.word]=ok
  t.taps=[]
  t.typed=''
  t.error=false
  t.ending=false
  clearTimeout(t.gap); clearTimeout(t.endTimer)
  t.gap=t.endTimer=null
  t.word++
  trainSamples.textContent=`${t.samples.length} samples`
  trainWord.textContent=`Word ${Math.min(t.word+1,words.length)} of ${words.length}`
  if (t.word>=words.length) { finish(); return }
  updateTyped(s)
  trainStatus.textContent = ok
    ? `Good — next word “${words[t.word]}”.`
    : `Skipped — next word “${words[t.word]}”.`
}
function spacePressed(s) {
  const t=s.train
  const word=words[t.word]
  if (!t || !word || t.ending) return
  clearTimeout(t.gap); t.gap=null
  if (t.error || t.typed!==word) {
    failCurrentWord(s,`Typo — typed “${t.typed||'nothing'}”, expected “${word}”. Press Backspace or Retry word.`)
    return
  }
  if (!wordTaps(t,word)) {
    failCurrentWord(s,`Heard ${t.taps.length} of ${word.length} taps. Retry this word.`)
    return
  }
  t.ending=true
  trainStatus.textContent='Good — next word…'
  t.endTimer=setTimeout(()=>finalizeWord(s),300)
}
function finalizeWord(s) {
  const t=s.train
  const word=words[t.word]
  if (!t || !word || !t.ending) return
  t.ending=false
  clearTimeout(t.endTimer); t.endTimer=null
  if (acceptCurrentWord(s)) advanceWord(s,true)
  else failCurrentWord(s,`Heard ${t.taps.length} of ${word.length} taps. Retry this word.`)
}
function gapCheck(s) {
  const t=s.train
  const word=words[t.word]
  if (!t || !word || t.ending) return
  if (wordTaps(t,word)) {
    acceptCurrentWord(s)
    advanceWord(s,true)
  } else if (t.typed && t.typed!==word) {
    failCurrentWord(s,`Typo — typed “${t.typed}”, expected “${word}”. Press Backspace or Retry word.`)
  } else if (t.typed===word) {
    failCurrentWord(s,`Heard ${t.taps.length} of ${word.length} taps. Retry this word.`)
  }
}
function flushCurrent(s) {
  const t=s.train
  if (!t) return
  const word=words[t.word]
  if (word && wordTaps(t,word)) acceptCurrentWord(s)
  clearTimeout(t.gap); clearTimeout(t.endTimer)
  t.gap=t.endTimer=null
}
function trainingTap(s,data) {
  const t=s.train
  if (!t) return
  if (performance.now()-t.started<300) return
  const word=words[t.word]
  if (!word) return
  t.taps.push(features(data))
  if (t.ending) return
  clearTimeout(t.gap)
  t.gap=setTimeout(()=>gapCheck(s),1200)
  if (!t.error) trainStatus.textContent = t.typed
    ? `Typed “${t.typed}” — heard ${t.taps.length} of ${word.length} taps.`
    : `Heard ${t.taps.length} of ${word.length} taps.`
}
function letterTyped(s,ch) {
  const t=s.train
  const word=words[t.word]
  if (!t || !word || t.ending) return
  t.typed+=ch
  clearTimeout(t.gap); t.gap=null
  if (!word.startsWith(t.typed)) {
    t.error=true
    updateTyped(s)
    trainStatus.textContent=`Typo — expected “${word[t.typed.length-1] ?? '?'}”, got “${ch}”. Press Backspace or Retry word.`
  } else {
    updateTyped(s)
    trainStatus.textContent = t.typed===word
      ? `Typed “${t.typed}” — press space.`
      : `Typed “${t.typed}” of “${word}”.`
  }
}
function skipWord(s) {
  const t=s.train
  const word=words[t.word]
  if (!t || !word) return
  clearTimeout(t.gap); clearTimeout(t.endTimer)
  t.gap=t.endTimer=null
  t.taps=[]
  t.typed=''
  t.error=false
  t.ending=false
  advanceWord(s,false)
}
function finishTraining(s,error) {
  if (s.cancel) {
    showTrainer(false)
    state.textContent='Standby'
    hint.textContent='Training cancelled.'
    return
  }
  if (error) {
    showTrainer(false)
    state.textContent='Paused'
    hint.textContent=error
    return
  }
  const samples=s.train?.samples||[]
  if (samples.length<12) {
    showTrainer(false)
    state.textContent='Standby'
    hint.textContent=`Only ${samples.length} taps captured. Try again and press space after each word.`
    return
  }
  const result=train(samples)
  if (!result) {
    showTrainer(false)
    state.textContent='Standby'
    hint.textContent='Training failed. Try again with a few more words.'
    return
  }
  showTrainer(false)
  state.textContent='Standby'
  const accuracy=result.count>=30 ? ` · ${Math.round(result.accuracy*100)}% leave-one-out accuracy` : ''
  hint.textContent=`Keyboard trained on ${result.count} taps${accuracy}. Start a capture to try it.`
  live.textContent='Keyboard trained.'
}

async function start(mode) {
  if (session) return finish()
  const s = session = {mode}
  button.disabled = true
  trainButton.disabled = true
  const say = text => { if (mode==='train') trainStatus.textContent=text; else hint.textContent=text }
  levels.length = taps.length = 0
  if (mode==='train') {
    s.train={word:0,taps:[],typed:'',samples:[],results:[],gap:null,endTimer:null,ending:false,error:false,started:0}
    showTrainer(true)
    resetTrainer()
    state.textContent='Training'
    say('Checking for a built-in microphone…')
  } else {
    state.textContent='Connecting'
    hint.textContent='Checking for a built-in microphone…'
    tokens.replaceChildren()
    live.textContent=''
    demo=true
    clock(0)
    draw()
  }
  try {
    const media=navigator.mediaDevices
    if(!media?.getUserMedia) return finish('Open this site on localhost or HTTPS for microphone access.')
    const audio=s.audio=new AudioContext()
    const processing={echoCancellation:false,noiseSuppression:false,autoGainControl:false}
    await audio.resume()
    await audio.audioWorklet.addModule('level.js?v=3')
    if(session!==s) return
    const open=async constraints=>{
      const stream=await media.getUserMedia({audio:{...processing,...constraints}})
      if(session!==s){stream.getTracks().forEach(t=>t.stop());return}
      s.stream=stream
      return stream.getAudioTracks()[0]
    }
    let track=await open({})
    if(!track) return
    const devices=await media.enumerateDevices()
    if(session!==s) return
    const device=devices.find(d=>d.kind==='audioinput' && !['default','communications',''].includes(d.deviceId) && internal(d.label))
    if(!device) return finish('Couldn’t verify a built-in microphone. Check your system input settings.')
    if(track.getSettings().deviceId!==device.deviceId){
      track.stop()
      track=await open({deviceId:{exact:device.deviceId}})
      if(!track) return
    }
    if(!internal(track.label)) return finish('Unable to verify the selected microphone.')
    $('#device').textContent=track.label
    track.onended=changed
    media.addEventListener('devicechange',changed)
    const meter=new AudioWorkletNode(audio,'level')
    const recent=[], peaks=[]
    let last=-10, armed=true
    meter.port.onmessage=({data})=>{
      if(session!==s) return
      const v=data.level, p=data.peak||0, i=levels.length
      recent.push(v)
      peaks.push(p)
      if(recent.length>50){recent.shift();peaks.shift()}
      const sorted=[...recent].sort((a,b)=>a-b)
      const sortedPeaks=[...peaks].sort((a,b)=>a-b)
      const base=recent.length<10 ? sorted[0] : sorted[recent.length>>1]
      const peakBase=peaks.length<10 ? sortedPeaks[0] : sortedPeaks[peaks.length>>1]
      let tapped=false
      if(!armed && v<Math.max(base*1.25,.0003)) armed=true
      if(i>=10 && armed && i-last>=4 &&
        (v>base*1.5+.0003 || (p>peakBase*1.7+.002 && v>base*1.12))){
        if (s.mode==='train') trainingTap(s,data)
        else {
          const tap={frame:i,letters:classify(data)}
          taps.push(tap)
          addKey(tap.letters)
        }
        last=i
        armed=false
        tapped=true
      }
      levels.push(v)
      clock(levels.length*20)
      if (s.mode==='capture') {
        if(levels.length===500) finish()
        else if(i%2===0||tapped) draw()
      }
    }
    const monitor=audio.createGain()
    monitor.gain.value=0
    audio.createMediaStreamSource(s.stream).connect(meter).connect(monitor).connect(audio.destination)
    demo=false
    if (mode==='train') {
      s.train.started=performance.now()
      say(`Type “${words[0]}”, then press space.`)
      state.textContent='Training'
    } else {
      state.textContent='Listening'
      hint.textContent='Type now. Each tap’s tone suggests nearby keys.'
    }
    $('strong').textContent = mode==='train' ? 'Stop & train' : 'Stop capture'
    button.disabled=false
    trainButton.disabled=false
    s.timer=setTimeout(()=>{if(session===s)finish(mode==='train' ? null : 'Microphone stalled. Please retry.')}, mode==='train' ? 180000 : 11500)
  } catch(e) {
    if(session===s) finish(e.name==='NotAllowedError' ? 'Allow microphone access in your browser and retry.' : 'Microphone unavailable. Check your audio settings and retry.')
  }
}

button.onclick=()=>start('capture')
trainButton.onclick=()=>{ if(!session) start('train') }
$('#finish-train').onclick=()=>finish()
$('#cancel-train').onclick=()=>{ if(session) session.cancel=true; finish() }
$('#retry-word').onclick=()=>{ if(session?.mode==='train') resetCurrentWord(session,'Word reset — type it again.') }
$('#skip-word').onclick=()=>{ if(session?.mode==='train') skipWord(session) }
document.addEventListener('keydown',event=>{
  if(!session || session.mode!=='train') return
  const t=session.train
  if(!t || !t.started || t.ending) return
  if(event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
  if(event.key===' ') { event.preventDefault(); spacePressed(session); return }
  if(event.key==='Backspace') { event.preventDefault(); resetCurrentWord(session,'Word reset — type it again.'); return }
  if(event.key.length===1 && /[a-z]/i.test(event.key)) letterTyped(session,event.key.toLowerCase())
})
