const $ = selector => document.querySelector(selector)
const canvas = $('canvas'), ctx = canvas.getContext('2d')
const button = $('button'), state = $('#state'), hint = $('p')
const levels = [], taps = []
let session, demo = true
for (let i=0;i<=10;i++) {
  const label = document.createElement('b')
  label.textContent = String(i).padStart(2,'0')+'s'
  $('.scale').append(label)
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
      const size = mid*Math.min(.92,Math.sqrt(v*4))
      ctx.fillRect(i*w/500,mid-size,Math.max(1,w/500-.5),size*2+1)
    })
    taps.forEach(i=>ctx.fillRect(i*w/500,h-24,2,6))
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
  hint.textContent=error || `${taps.length} possible taps · ${(levels.length/50).toFixed(2)} seconds`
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
  demo=true
  clock(0)
  draw()
  try {
    const media=navigator.mediaDevices
    if(!media?.getUserMedia) return finish('Open this site on localhost or HTTPS for microphone access.')
    const audio=s.audio=new AudioContext()
    await audio.resume()
    await audio.audioWorklet.addModule('level.js')
    if(session!==s) return
    const open=async audio=>{
      const stream=await media.getUserMedia({audio})
      if(session!==s){stream.getTracks().forEach(t=>t.stop());return}
      s.stream=stream
      return stream.getAudioTracks()[0]
    }
    let track=await open(true)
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
    let floor=.002, last=-10
    meter.port.onmessage=({data:v})=>{
      if(session!==s) return
      const i=levels.length
      if(i-last>=5 && v>Math.max(.003,floor*3,2*(levels[i-1]||0))){
        taps.push(i)
        last=i
      }
      floor=.92*floor+.08*v
      levels.push(v)
      clock(levels.length*20)
      if(levels.length===500) finish()
      else if(i%2===0) draw()
    }
    audio.createMediaStreamSource(s.stream).connect(meter).connect(audio.destination)
    demo=false
    state.textContent='Listening'
    hint.textContent='Type now. Each marker indicates a possible tap.'
    $('strong').textContent='Stop capture'
    button.disabled=false
    s.timer=setTimeout(()=>{if(session===s)finish('Microphone stalled. Please retry.')},11500)
  } catch(e) {
    if(session===s) finish(e.name==='NotAllowedError' ? 'Allow microphone access in your browser and retry.' : 'Microphone unavailable. Check your audio settings and retry.')
  }
}
