// ============================================================
// app.js — Frontend UI Logic & Web Audio Pipeline
// ============================================================

// --- 1. PAGE SWITCHING ---
const pages = {
  selection:  document.getElementById('page-selection'),
  compress:   document.getElementById('page-compress'),
  decompress: document.getElementById('page-decompress')
}

function showPage(name) {
  Object.values(pages).forEach(p => {
    p.style.opacity = '0'
    p.style.pointerEvents = 'none'
    setTimeout(() => p.style.display = 'none', 400)
  })
  setTimeout(() => {
    pages[name].style.display = 'flex'
    setTimeout(() => {
      pages[name].style.opacity = '1'
      pages[name].style.pointerEvents = 'all'
    }, 50)
  }, 400)
}

// --- 2. 3D CARD HOVER EFFECTS ---
const selCards = [document.getElementById('goCompress'), document.getElementById('goDecompress')]

selCards.forEach(card => {
  if(!card) return
  card.addEventListener('mousemove', (e) => {
    const rect = card.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width - 0.5
    const y = (e.clientY - rect.top) / rect.height - 0.5
    
    card.style.transform = `
      perspective(1000px)
      rotateY(${x * 15}deg)
      rotateX(${-y * 15}deg)
      translateZ(20px)
      scale(1.02)
    `
    
    const highlight = card.querySelector('.card-highlight')
    highlight.style.background = `radial-gradient(
      circle at ${e.clientX - rect.left}px ${e.clientY - rect.top}px,
      rgba(139,92,246,0.2) 0%,
      transparent 60%
    )`
  })

  card.addEventListener('mouseleave', () => {
    card.style.transform = 'perspective(1000px) rotateY(0) rotateX(0) translateZ(0) scale(1)'
    card.querySelector('.card-highlight').style.background = 'none'
  })
})

document.getElementById('goCompress')?.addEventListener('click', () => showPage('compress'))
document.getElementById('goDecompress')?.addEventListener('click', () => showPage('decompress'))
document.getElementById('backFromC')?.addEventListener('click', () => { resetCompress(); showPage('selection') })
document.getElementById('backFromD')?.addEventListener('click', () => { resetDecompress(); showPage('selection') })

// --- 3. SPECTRUM BACKGROUND ANIMATION ---
const canvas = document.getElementById('spectrumCanvas')
const ctx = canvas.getContext('2d')
let audioCtx = null
let analyser = null
let source = null
const idleData = new Float32Array(128)
let liveData = null
let isLiveMode = false
let animTime = 0

function initAudioContext() {
  if (audioCtx) return
  audioCtx = new (window.AudioContext || window.webkitAudioContext)()
  analyser = audioCtx.createAnalyser()
  analyser.fftSize = 256
  liveData = new Uint8Array(analyser.frequencyBinCount)
  const audioElement = document.getElementById('nativeAudio')
  source = audioCtx.createMediaElementSource(audioElement)
  source.connect(analyser)
  analyser.connect(audioCtx.destination)
  
  audioElement.addEventListener('play', () => {
    if(audioCtx.state === 'suspended') audioCtx.resume()
    isLiveMode = true
  })
  audioElement.addEventListener('pause', () => isLiveMode = false)
  audioElement.addEventListener('ended', () => {
    isLiveMode = false
    document.getElementById('playIcon').innerHTML = '<polygon points="5 3 19 12 5 21 5 3"/>'
  })
}

function generateIdleSpectrum(time) {
  for (let i = 0; i < 128; i++) {
    idleData[i] = 
      0.3 * Math.sin(i * 0.15 + time * 1.2) +
      0.2 * Math.sin(i * 0.08 + time * 0.8) +
      0.15 * Math.sin(i * 0.25 + time * 2.1) +
      0.1 * Math.sin(i * 0.05 + time * 0.5) +
      0.1 * Math.random() * 0.05
    idleData[i] = Math.max(0, idleData[i])
  }
}

function drawSpectrum() {
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const bars = 80
  const barWidth = canvas.width / bars
  const centerY = canvas.height * 0.75
  
  for (let i = 0; i < bars; i++) {
    const dataIndex = Math.floor(i / bars * (isLiveMode ? liveData.length : 128))
    const value = isLiveMode ? (liveData[dataIndex] / 255) : idleData[dataIndex]
    
    const barHeight = value * canvas.height * 0.55
    const x = i * barWidth
    
    const gradient = ctx.createLinearGradient(x, centerY - barHeight, x, centerY + barHeight)
    const hue = 200 + (i / bars) * 60 
    gradient.addColorStop(0,   `hsla(${hue}, 100%, 70%, 0)`)
    gradient.addColorStop(0.3, `hsla(${hue}, 100%, 65%, 0.6)`)
    gradient.addColorStop(0.5, `hsla(${hue+20}, 100%, 75%, 0.9)`)
    gradient.addColorStop(0.7, `hsla(${hue}, 100%, 65%, 0.6)`)
    gradient.addColorStop(1,   `hsla(${hue}, 100%, 70%, 0)`)
    
    ctx.fillStyle = gradient
    const bw = barWidth * 0.6
    const bx = x + barWidth * 0.2
    
    ctx.beginPath()
    if(ctx.roundRect) {
      ctx.roundRect(bx, centerY - barHeight, bw, barHeight, [3, 3, 0, 0])
    } else {
      ctx.rect(bx, centerY - barHeight, bw, barHeight)
    }
    ctx.fill()
    
    ctx.globalAlpha = 0.3
    ctx.beginPath()
    if(ctx.roundRect) {
      ctx.roundRect(bx, centerY, bw, barHeight * 0.4, [0, 0, 3, 3])
    } else {
      ctx.rect(bx, centerY, bw, barHeight * 0.4)
    }
    ctx.fill()
    ctx.globalAlpha = 1
    
    if (value > 0.6) {
      ctx.shadowBlur = 15
      ctx.shadowColor = `hsla(${hue+20}, 100%, 70%, 0.8)`
      ctx.fillRect(bx, centerY - barHeight, bw, 2)
      ctx.shadowBlur = 0
    }
  }
  
  const lineGrad = ctx.createLinearGradient(0, 0, canvas.width, 0)
  lineGrad.addColorStop(0, 'transparent')
  lineGrad.addColorStop(0.3, 'rgba(100, 120, 255, 0.3)')
  lineGrad.addColorStop(0.5, 'rgba(150, 100, 255, 0.5)')
  lineGrad.addColorStop(0.7, 'rgba(100, 120, 255, 0.3)')
  lineGrad.addColorStop(1, 'transparent')
  ctx.fillStyle = lineGrad
  ctx.fillRect(0, centerY - 1, canvas.width, 2)
}

function animate() {
  animTime += 0.016
  if (isLiveMode && analyser) {
    analyser.getByteFrequencyData(liveData)
  } else {
    generateIdleSpectrum(animTime)
  }
  drawSpectrum()
  requestAnimationFrame(animate)
}

window.addEventListener('resize', () => {
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
})
canvas.width = window.innerWidth
canvas.height = window.innerHeight
animate()

// --- 4. UTILITY ANIMATIONS & CONVERSIONS ---
function delay(ms) { return new Promise(r => setTimeout(r, ms)) }

function countUp(element, target, duration) {
  const start = performance.now()
  function update(now) {
    const progress = Math.min((now - start) / duration, 1)
    const eased = 1 - Math.pow(1 - progress, 3)
    element.textContent = (eased * target).toFixed(1) + '%'
    if (progress < 1) requestAnimationFrame(update)
  }
  requestAnimationFrame(update)
}

function triggerAudioBlast(btnId, callback) {
  const symbols = ['♪', '♫', '♬', '♩', '♭', '♮']
  const colors  = ['#4f7cff', '#8b5cf6', '#22d3ee', '#a78bfa', '#60a5fa', '#c026d3', '#10b981']
  const btn = document.getElementById(btnId)
  const rect = btn.getBoundingClientRect()
  
  for (let i = 0; i < 80; i++) {
    const particle = document.createElement('div')
    particle.textContent = symbols[Math.floor(Math.random()*symbols.length)]
    particle.style.cssText = `
      position: fixed; left: ${rect.left + rect.width/2}px; top:  ${rect.top + rect.height/2}px;
      color: ${colors[Math.floor(Math.random()*colors.length)]};
      font-size: ${30 + Math.random()*40}px; pointer-events: none; z-index: 9999;
      font-family: 'Space Mono', monospace; text-shadow: 0 0 15px currentColor;
    `
    document.body.appendChild(particle)
    const angle  = (Math.random() * Math.PI * 2)
    const speed  = 200 + Math.random() * 600
    const dx     = Math.cos(angle) * speed
    const dy     = Math.sin(angle) * speed - 150
    
    particle.animate([
      { transform: 'translate(0,0) scale(1) rotate(0deg)',   opacity: 1 },
      { transform: `translate(${dx}px,${dy}px) scale(0.5) rotate(${Math.random()*360}deg)`, opacity: 0 }
    ], {
      duration: 1200 + Math.random() * 800, easing: 'cubic-bezier(0, 0.9, 0.5, 1)',
    }).onfinish = () => particle.remove()
  }
  
  btn.style.transform = 'scale(0.95)'
  btn.style.boxShadow = '0 0 40px rgba(139,92,246,0.8)'
  setTimeout(() => {
    btn.style.transform = 'scale(1)'
    btn.style.boxShadow = ''
    if(callback) callback()
  }, 300)
}

async function convertToWAV(file) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)()
  const arrayBuffer = await file.arrayBuffer()
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer)
  
  const numOfChan = audioBuffer.numberOfChannels
  const length = audioBuffer.length * numOfChan * 2
  const buffer = new ArrayBuffer(44 + length)
  const view = new DataView(buffer)
  
  writeString(view, 0, 'RIFF')
  view.setUint32(4, 36 + length, true)
  writeString(view, 8, 'WAVE')
  writeString(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, numOfChan, true)
  view.setUint32(24, audioBuffer.sampleRate, true)
  view.setUint32(28, audioBuffer.sampleRate * 2 * numOfChan, true)
  view.setUint16(32, numOfChan * 2, true)
  view.setUint16(34, 16, true)
  writeString(view, 36, 'data')
  view.setUint32(40, length, true)
  
  let offset = 44
  const channels = []
  for (let i = 0; i < numOfChan; i++) channels.push(audioBuffer.getChannelData(i))
  
  for (let i = 0; i < audioBuffer.length; i++) {
    for (let channel = 0; channel < numOfChan; channel++) {
      let sample = Math.max(-1, Math.min(1, channels[channel][i]))
      sample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF
      view.setInt16(offset, sample, true)
      offset += 2
    }
  }
  return new File([buffer], file.name.replace(/\.[^/.]+$/, "") + ".wav", { type: 'audio/wav' })
}
function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i))
  }
}

// --- 5. COMPRESSION WORKFLOW ---
let cFile = null, cHuffData = null
const el_cDrop = document.getElementById('cDropZone')
const el_cInput = document.getElementById('cInput')
const el_cBtn = document.getElementById('btnDoC')
const el_cFih = document.getElementById('c-fih')

el_cDrop.addEventListener('click', () => el_cInput.click())
el_cDrop.addEventListener('dragover', e => { e.preventDefault(); el_cDrop.style.borderColor = 'var(--cyan)' })
el_cDrop.addEventListener('dragleave', () => el_cDrop.style.borderColor = '')
el_cDrop.addEventListener('drop', e => {
  e.preventDefault(); el_cDrop.style.borderColor = ''
  if(e.dataTransfer.files[0]) handleCFile(e.dataTransfer.files[0])
})
el_cInput.addEventListener('change', e => {
  if(e.target.files[0]) handleCFile(e.target.files[0])
})
document.getElementById('c-fclose').addEventListener('click', resetCompress)

function handleCFile(file) {
  cFile = file
  document.getElementById('c-fname').textContent = file.name
  document.getElementById('c-fsize').textContent = (file.size / 1024 / 1024).toFixed(2) + ' MB'
  el_cDrop.style.display = 'none'
  el_cFih.style.display = 'flex'
  el_cBtn.style.display = 'block'
}

function resetCompress() {
  cFile = null; cHuffData = null; el_cInput.value = ''
  el_cDrop.style.display = 'block'
  el_cFih.style.display = 'none'
  el_cBtn.style.display = 'none'
  document.getElementById('cPipeline').style.display = 'none'
  document.getElementById('cResults').style.display = 'none'
  el_cBtn.classList.remove('processing')
  el_cBtn.textContent = 'Start Compression'
  document.querySelectorAll('#cPipeline .stage').forEach(s => { s.classList.remove('active','complete'); s.querySelector('.stage-fill').style.width = '0%' })
  document.querySelectorAll('#cPipeline .stage-status').forEach(s => s.textContent = '')
}

el_cBtn.addEventListener('click', async () => {
  if (!cFile) return
  el_cBtn.classList.add('processing')
  el_cBtn.textContent = 'Processing...'
  document.getElementById('cPipeline').style.display = 'flex'
  
  try {
    let targetFile = cFile
    if (!cFile.name.toLowerCase().endsWith('.wav')) {
      document.getElementById('c-stage-delta').querySelector('.stage-status').textContent = 'Converting to WAV...'
      targetFile = await convertToWAV(cFile)
    }

    const startTime = performance.now()
    const buffer = await targetFile.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    if (!validateWAV(bytes)) throw new Error('Invalid WAV file - missing RIFF/WAVE header')
    
    const wavHeader  = bytes.slice(0, 44)
    const audioBytes = bytes.slice(44)
    const origSize   = audioBytes.length
    
    // Stage 1: Delta
    c_activateStage('c-stage-delta')
    await delay(50)
    const deltaOut = await deltaEncode(audioBytes)
    c_completeStage('c-stage-delta', '→ Transformed')
    
    // Stage 2: RLE
    c_activateStage('c-stage-rle')
    await delay(50)
    const rleResult = await rleEncode(deltaOut)
    const rleData   = rleResult.data
    const rleFlag   = rleResult.skipped
    c_completeStage('c-stage-rle', rleFlag ? '→ Skipped' : '→ Applied')
    
    // Stage 3: Huffman
    c_activateStage('c-stage-huffman')
    await delay(50)
    const { encoded, treeBytes, padding } = await huffmanEncode(rleData)
    
    cHuffData = buildHuffFile(wavHeader, origSize, treeBytes, rleFlag, padding, encoded)
    
    const elapsed = performance.now() - startTime
    const ratio = ((1 - cHuffData.length/origSize)*100).toFixed(1)
    c_completeStage('c-stage-huffman', `→ ${ratio}% Saved`)
    
    await delay(50)
    
    // Show Results
    el_cBtn.style.display = 'none'
    document.getElementById('cPipeline').style.display = 'none'
    document.getElementById('cResults').style.display = 'block'
    
    document.getElementById('cResOrig').textContent = (origSize/1024/1024).toFixed(2) + ' MB'
    document.getElementById('cResComp').textContent = (cHuffData.length/1024/1024).toFixed(2) + ' MB'
    document.getElementById('cResRle').textContent = rleFlag ? '→ Skipped' : '→ Applied'
    document.getElementById('cResHuff').textContent = `→ ${ratio}% Saved`
    document.getElementById('cResTime').textContent = `→ ${elapsed.toFixed(1)} ms`
    
    countUp(document.getElementById('cBigSave'), parseFloat(ratio), 1500)
    
  } catch(e) {
    alert(e.message)
    resetCompress()
  }
})

function c_activateStage(id) {
  const stage = document.getElementById(id)
  stage.classList.add('active')
  stage.querySelector('.stage-fill').style.width = '100%'
}
function c_completeStage(id, text) {
  const stage = document.getElementById(id)
  stage.classList.remove('active')
  stage.classList.add('complete')
  stage.querySelector('.stage-status').textContent = text
}

document.getElementById('btnDlC').addEventListener('click', () => {
  if(!cHuffData) return
  triggerAudioBlast('btnDlC', () => {
    downloadFile(cHuffData, cFile.name.replace(/\.[^/.]+$/, "") + ".huff", "application/octet-stream")
  })
})


// --- 6. DECOMPRESSION WORKFLOW ---
let dFile = null, dWavData = null, objectUrl = null
const el_dDrop = document.getElementById('dDropZone')
const el_dInput = document.getElementById('dInput')
const el_dBtn = document.getElementById('btnDoD')
const el_dFih = document.getElementById('d-fih')

el_dDrop.addEventListener('click', () => el_dInput.click())
el_dDrop.addEventListener('dragover', e => { e.preventDefault(); el_dDrop.style.borderColor = 'var(--purple)' })
el_dDrop.addEventListener('dragleave', () => el_dDrop.style.borderColor = '')
el_dDrop.addEventListener('drop', e => {
  e.preventDefault(); el_dDrop.style.borderColor = ''
  if(e.dataTransfer.files[0]) handleDFile(e.dataTransfer.files[0])
})
el_dInput.addEventListener('change', e => {
  if(e.target.files[0]) handleDFile(e.target.files[0])
})
document.getElementById('d-fclose').addEventListener('click', resetDecompress)

function handleDFile(file) {
  if(!file.name.endsWith('.huff')) { alert("Only .huff files supported"); return }
  dFile = file
  document.getElementById('d-fname').textContent = file.name
  document.getElementById('d-fsize').textContent = (file.size / 1024 / 1024).toFixed(2) + ' MB'
  el_dDrop.style.display = 'none'
  el_dFih.style.display = 'flex'
  el_dBtn.style.display = 'block'
}

function resetDecompress() {
  dFile = null; dWavData = null; el_dInput.value = ''
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null }
  document.getElementById('nativeAudio').pause()
  
  el_dDrop.style.display = 'block'
  el_dFih.style.display = 'none'
  el_dBtn.style.display = 'none'
  document.getElementById('dPipeline').style.display = 'none'
  document.getElementById('dResults').style.display = 'none'
  el_dBtn.classList.remove('processing')
  el_dBtn.textContent = 'Start Decompression'
  document.querySelectorAll('#dPipeline .stage').forEach(s => { s.classList.remove('active','complete'); s.querySelector('.stage-fill').style.width = '0%' })
  document.querySelectorAll('#dPipeline .stage-status').forEach(s => s.textContent = '')
  document.querySelector('.check-circle').style.animation = 'none'
  document.querySelector('.check-mark').style.animation = 'none'
}

el_dBtn.addEventListener('click', async () => {
  if (!dFile) return
  el_dBtn.classList.add('processing')
  el_dBtn.textContent = 'Restoring Audio...'
  document.getElementById('dPipeline').style.display = 'flex'
  
  try {
    const startTime = performance.now()
    const buffer    = await dFile.arrayBuffer()
    const bytes     = new Uint8Array(buffer)

    const { origAudioSize, wavHeader, treeBytes, rleFlag, padding, compData } = parseHuffFile(bytes)
    const root = deserializeTree(treeBytes)

    // Stage 1: Huffman
    c_activateStage('d-stage-huffman')
    await delay(50)
    const rleData = await huffmanDecode(compData, root, padding, origAudioSize)
    c_completeStage('d-stage-huffman', '→ Decoded')

    // Stage 2: RLE
    c_activateStage('d-stage-rle')
    await delay(50)
    const deltaData = await rleDecode(rleData, rleFlag === 1)
    c_completeStage('d-stage-rle', '→ Expanded')

    // Stage 3: Delta
    c_activateStage('d-stage-delta')
    await delay(50)
    const audioData = await deltaDecode(deltaData)
    
    const wavFile = new Uint8Array(44 + audioData.length)
    wavFile.set(wavHeader, 0)
    wavFile.set(audioData, 44)
    dWavData = wavFile

    c_completeStage('d-stage-delta', '→ Restored')
    await delay(50)
    
    const elapsed = performance.now() - startTime

    // Show Results
    el_dBtn.style.display = 'none'
    document.getElementById('dPipeline').style.display = 'none'
    document.getElementById('dResults').style.display = 'block'
    
    document.getElementById('dResComp').textContent = (bytes.length/1024/1024).toFixed(2) + ' MB'
    document.getElementById('dResOrig').textContent = (wavFile.length/1024/1024).toFixed(2) + ' MB'
    
    // Trigger SVG checkmark animation
    document.querySelector('.check-circle').style.animation = ''
    document.querySelector('.check-mark').style.animation = ''
    void document.querySelector('.check-circle').offsetWidth // trigger reflow
    document.querySelector('.check-circle').style.animation = 'drawCircle 0.6s ease forwards'
    document.querySelector('.check-mark').style.animation = 'drawCheck 0.4s 0.6s ease forwards'
    
    // Load audio for custom player
    initAudioContext()
    const blob = new Blob([wavFile], { type: 'audio/wav' })
    objectUrl = URL.createObjectURL(blob)
    const audioEl = document.getElementById('nativeAudio')
    audioEl.src = objectUrl
    audioEl.load()
    
  } catch(e) {
    alert(e.message)
    resetDecompress()
  }
})

document.getElementById('btnDlD').addEventListener('click', () => {
  if(!dWavData) return
  triggerAudioBlast('btnDlD', () => {
    downloadFile(dWavData, dFile.name.replace(/\.[^/.]+$/, "") + "_restored.wav", "audio/wav")
  })
})

// --- 7. CUSTOM AUDIO PLAYER LOGIC ---
const audioEl = document.getElementById('nativeAudio')
const playBtn = document.getElementById('playBtn')
const playIcon = document.getElementById('playIcon')
const pTrack = document.getElementById('progressTrack')
const pFill = document.getElementById('progressFill')
const timeDisp = document.getElementById('timeDisplay')
const volSlider = document.getElementById('volSlider')

function fmtTime(sec) {
  if (isNaN(sec)) return "0:00"
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

playBtn.addEventListener('click', () => {
  if(audioCtx && audioCtx.state === 'suspended') audioCtx.resume()
  if (audioEl.paused) {
    audioEl.play()
    playIcon.innerHTML = '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
  } else {
    audioEl.pause()
    playIcon.innerHTML = '<polygon points="5 3 19 12 5 21 5 3"/>'
  }
})

audioEl.addEventListener('timeupdate', () => {
  const pct = (audioEl.currentTime / audioEl.duration) * 100
  pFill.style.width = `${pct}%`
  timeDisp.textContent = `${fmtTime(audioEl.currentTime)} / ${fmtTime(audioEl.duration)}`
})

audioEl.addEventListener('loadedmetadata', () => {
  timeDisp.textContent = `0:00 / ${fmtTime(audioEl.duration)}`
})

pTrack.addEventListener('click', (e) => {
  const rect = pTrack.getBoundingClientRect()
  const clickX = e.clientX - rect.left
  const pct = clickX / rect.width
  audioEl.currentTime = pct * audioEl.duration
})

volSlider.addEventListener('input', (e) => {
  audioEl.volume = e.target.value
})
