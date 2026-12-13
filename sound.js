const $ = selector => document.querySelector(selector)
const canvas = $('canvas'), ctx = canvas.getContext('2d')
const button = $('button'), state = $('#state'), hint = $('#hint')
const tokens = $('.tokens'), live = $('#live')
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
  s.stream?.getTracks().forEach(t=>t.stop())
  s.audio?.close()
  navigator.mediaDevices?.removeEventListener('devicechange', changed)
  button.disabled=false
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
  if(document.hidden) finish('Capture interrupted. Keep this tab visible to try again.')
})
const internal = label => /built[- ]?in|internal|macbook|imac|mac studio|mac mini/i.test(label)
  && !/headset|headphone|buds|airpods|bluetooth|usb|external|virtual/i.test(label)

button.onclick=async()=>{
  if(session) return finish()
  const s=session={}
  button.disabled=true
  state.textContent='Connecting'
  hint.textContent='Checking for a built-in microphone…'
  levels.length=taps.length=0
  tokens.replaceChildren()
  live.textContent=''
  demo=true
  clock(0)
  draw()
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
    $('output').textContent=track.label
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
        const tap={frame:i,letters:decode(data)}
        taps.push(tap)
        addKey(tap.letters)
        last=i
        armed=false
        tapped=true
      }
      levels.push(v)
      clock(levels.length*20)
      if(levels.length===500) finish()
      else if(i%2===0||tapped) draw()
    }
    const monitor=audio.createGain()
    monitor.gain.value=0
    audio.createMediaStreamSource(s.stream).connect(meter).connect(monitor).connect(audio.destination)
    demo=false
    state.textContent='Listening'
    hint.textContent='Type now. Each tap’s tone suggests nearby keys.'
    $('strong').textContent='Stop capture'
    button.disabled=false
    s.timer=setTimeout(()=>{if(session===s)finish('Microphone stalled. Please retry.')},11500)
  } catch(e) {
    if(session===s) finish(e.name==='NotAllowedError' ? 'Allow microphone access in your browser and retry.' : 'Microphone unavailable. Check your audio settings and retry.')
  }
}
