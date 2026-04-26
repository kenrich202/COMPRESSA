// ============================================================
// decompress.js — Huffman + RLE + Delta Decompression Pipeline
// ============================================================

function parseHuffFile(bytes) {
  // Verify magic "HUFF"
  if (bytes[0]!==72||bytes[1]!==85||bytes[2]!==70||bytes[3]!==70)
    throw new Error('Not a valid .huff file - magic bytes missing')

  let pos = 4
  const origAudioSize = bytesToUint32(bytes, pos); pos += 4
  const wavHeader     = bytes.slice(pos, pos + 44); pos += 44
  const treeSize      = bytesToUint32(bytes, pos); pos += 4
  const rleFlag       = bytes[pos++]   // 0=skipped, 1=applied
  const padding       = bytes[pos++]
  const treeBytes     = bytes.slice(pos, pos + treeSize); pos += treeSize
  const compData      = bytes.slice(pos)

  console.log('Parsed .huff: origAudioSize=', origAudioSize,
    'treeSize=', treeSize, 'rleFlag=', rleFlag, 'padding=', padding,
    'compData=', compData.length, 'bytes')

  return { origAudioSize, wavHeader, treeBytes, rleFlag, padding, compData }
}

function deserializeTree(bytes) {
  let pos = 0
  function read() {
    const type = bytes[pos++]
    if (type === 1) {
      const sym = bytes[pos++]
      return { sym, left: null, right: null }
    }
    const left  = read()
    const right = read()
    return { sym: -1, left, right }
  }
  return read()
}

async function huffmanDecode(compData, root, padding, origSize) {
  // Allocate output generously — decoded size will be <= origSize
  const out = new Uint8Array(origSize * 3)
  let outPos = 0
  let node = root
  let iters = 0

  // Read bits from compData starting at index 0 (padding parameter is passed directly)
  for (let i = 0; i < compData.length; i++) {
    if (++iters % 100000 === 0) await new Promise(r => setTimeout(r, 0))
    const isLast     = (i === compData.length - 1)
    const bitsToRead = isLast ? (8 - padding) : 8

    for (let b = 7; b >= 8 - bitsToRead; b--) {
      const bit = (compData[i] >> b) & 1
      node = bit === 0 ? node.left : node.right

      if (!node) throw new Error('Huffman decode error: null node at output byte ' + outPos)

      if (node.sym !== -1) {
        out[outPos++] = node.sym
        node = root
      }
    }
  }

  console.log('Huffman decoded:', outPos, 'bytes, expected ~', origSize)
  return out.slice(0, outPos)
}

async function rleDecode(data, wasApplied) {
  if (!wasApplied) {
    console.log('RLE was skipped during compression, returning as-is')
    return data
  }

  const result = []
  let i = 0
  let iters = 0

  while (i < data.length) {
    if (++iters % 150000 === 0) await new Promise(r => setTimeout(r, 0))
    if (data[i] === 0xFE) {
      const count = data[i+1]
      const val   = data[i+2]
      for (let j = 0; j < count; j++) result.push(val)
      i += 3
    } else {
      result.push(data[i])
      i++
    }
  }

  console.log('RLE decoded:', data.length, '->', result.length, 'bytes')
  return new Uint8Array(result)
}

async function deltaDecode(data) {
  const out = new Uint8Array(data.length)

  // First sample as-is
  out[0] = data[0]
  out[1] = data[1]
  
  let iters = 0

  for (let i = 2; i < data.length; i += 2) {
    if (++iters % 250000 === 0) await new Promise(r => setTimeout(r, 0))
    // Read previous reconstructed sample
    const prevRaw = out[i-2] | (out[i-1] << 8)
    const prev    = prevRaw > 32767 ? prevRaw - 65536 : prevRaw

    // Read delta (signed 16-bit)
    const deltaRaw = data[i] | (data[i+1] << 8)
    const delta    = deltaRaw > 32767 ? deltaRaw - 65536 : deltaRaw

    // Reconstruct sample, clamp to int16 range
    let reconstructed = prev + delta
    if (reconstructed > 32767)  reconstructed = 32767
    if (reconstructed < -32768) reconstructed = -32768

    const unsigned = reconstructed < 0 ? reconstructed + 65536 : reconstructed
    out[i]   = unsigned & 0xFF
    out[i+1] = (unsigned >> 8) & 0xFF
  }

  console.log('Delta decoded:', data.length, 'bytes')
  return out
}

async function decompressHuff(file) {
  const startTime = performance.now()
  const buffer    = await file.arrayBuffer()
  const bytes     = new Uint8Array(buffer)

  console.log('=== DECOMPRESSION START ===')

  // Parse file structure
  const { origAudioSize, wavHeader, treeBytes, rleFlag, padding, compData } =
    parseHuffFile(bytes)

  console.log('Expected audio size:', origAudioSize)
  console.log('RLE was applied:', rleFlag === 1)
  console.log('Padding bits:', padding)

  // Rebuild Huffman tree
  const root = deserializeTree(treeBytes)

  // Decode Huffman → recovers the rleData fed into huffmanEncode
  const rleData = huffmanDecode(compData, root, padding, origAudioSize)

  // Decode RLE → recovers deltaOut
  const deltaData = rleDecode(rleData, rleFlag === 1)

  // Decode Delta → recovers original audioBytes
  const audioData = deltaDecode(deltaData)

  // Reconstruct WAV = original header + original audio
  const wavFile = new Uint8Array(44 + audioData.length)
  wavFile.set(wavHeader, 0)
  wavFile.set(audioData, 44)

  const elapsed = performance.now() - startTime

  // Integrity check: decoded audio byte count must match stored origAudioSize
  const passed = audioData.length === origAudioSize
  console.log('Integrity:', passed ? 'PASSED ✓' : 'FAILED ✗',
    '| got:', audioData.length, '| expected:', origAudioSize)
  console.log('=== DECOMPRESSION DONE in', elapsed.toFixed(1), 'ms ===')

  return {
    wavFile,
    stats: {
      compressedSize:  bytes.length,
      decompressedSize: wavFile.length,
      timeTaken:       elapsed.toFixed(1),
      integrityPassed: passed,
      declaredSize:    origAudioSize,
      actualSize:      audioData.length
    }
  }
}
