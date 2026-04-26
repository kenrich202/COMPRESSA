// ============================================================
// compress.js — Delta + RLE + Huffman Compression Pipeline
// ============================================================

// STAGE 1: DELTA ENCODING
// Process audio as 16-bit signed samples (little-endian)
// Store difference between consecutive samples
// This reduces large values to small differences
async function deltaEncode(audioBytes) {
  const out = new Uint8Array(audioBytes.length)
  // First sample stored as-is
  out[0] = audioBytes[0]
  out[1] = audioBytes[1]

  let iters = 0
  for (let i = 2; i < audioBytes.length; i += 2) {
    if (++iters % 250000 === 0) await new Promise(r => setTimeout(r, 0))
    // Read current 16-bit sample (little-endian)
    const currRaw = audioBytes[i] | (audioBytes[i+1] << 8)
    const curr = currRaw > 32767 ? currRaw - 65536 : currRaw

    // Read previous 16-bit sample (little-endian)
    const prevRaw = audioBytes[i-2] | (audioBytes[i-1] << 8)
    const prev = prevRaw > 32767 ? prevRaw - 65536 : prevRaw

    // Compute delta, clamp to int16 range
    let delta = curr - prev
    if (delta > 32767) delta = 32767
    if (delta < -32768) delta = -32768

    // Store delta as unsigned 16-bit little-endian
    const udelta = delta < 0 ? delta + 65536 : delta
    out[i]   = udelta & 0xFF
    out[i+1] = (udelta >> 8) & 0xFF
  }

  if (audioBytes.length % 2 !== 0) {
    out[audioBytes.length - 1] = audioBytes[audioBytes.length - 1]
  }

  // Debug verification
  const origSample = (audioBytes[2] | (audioBytes[3]<<8))
  const deltaSample = (out[2] | (out[3]<<8))
  console.log('Delta check - original[1]:', origSample, 'delta[1]:', deltaSample)
  console.log('Delta encoding applied to', audioBytes.length, 'bytes')

  return out
}

// STAGE 2: RLE ENCODING
// Only encode runs of 3+ repeated bytes
// CRITICAL: Skip RLE entirely if output >= input size
// This prevents RLE from making the file bigger
async function rleEncode(data) {
  const result = []
  let i = 0
  let iters = 0

  while (i < data.length) {
    if (++iters % 150000 === 0) await new Promise(r => setTimeout(r, 0))
    const val = data[i]
    let count = 1

    while (
      i + count < data.length &&
      data[i + count] === val &&
      count < 254
    ) count++

    if (count >= 3) {
      result.push(0xFE, count, val)
    } else {
      for (let j = 0; j < count; j++) {
        if (val === 0xFE) {
          result.push(0xFE, 1, 0xFE)
        } else {
          result.push(val)
        }
      }
    }
    i += count
  }

  const rleOut = new Uint8Array(result)

  // STRICT: if RLE output >= input, skip it completely
  if (rleOut.length >= data.length) {
    console.log('RLE auto-skipped')
    return { data: new Uint8Array(data), skipped: true }
  }

  console.log('RLE applied:', data.length, '->', rleOut.length)
  return { data: rleOut, skipped: false }
}

// STAGE 3: HUFFMAN ENCODING
// Uses bit-level packing with Uint8Array (no strings for large files)
// Handles files of ANY size without memory issues
async function huffmanEncode(data) {
  // Build frequency table
  const freq = new Array(256).fill(0)
  for (let i = 0; i < data.length; i++) freq[data[i]]++

  // Build min-heap
  const heap = new MinHeap()
  for (let i = 0; i < 256; i++) {
    if (freq[i] > 0) {
      heap.insert({ sym: i, freq: freq[i], left: null, right: null })
    }
  }

  // Handle edge case: single unique symbol
  if (heap.size === 1) {
    const only = heap.extractMin()
    heap.insert(only)
    heap.insert({ sym: -1, freq: 1, left: only, right: null })
  }

  // Build Huffman tree
  while (heap.size > 1) {
    const left = heap.extractMin()
    const right = heap.extractMin()
    heap.insert({
      sym: -1,
      freq: left.freq + right.freq,
      left, right
    })
  }
  const root = heap.extractMin()

  // Generate codes using iteration (not recursion)
  // Avoids stack overflow on large trees
  const codes = new Array(256)
  const stack = [{ node: root, code: '' }]
  while (stack.length > 0) {
    const { node, code } = stack.pop()
    if (!node) continue
    if (node.sym !== -1) {
      codes[node.sym] = code || '0'
    } else {
      stack.push({ node: node.right, code: code + '1' })
      stack.push({ node: node.left,  code: code + '0' })
    }
  }

  // Serialize tree for storage
  const treeArr = []
  const serStack = [root]
  while (serStack.length > 0) {
    const n = serStack.pop()
    if (!n) continue
    if (n.sym !== -1) {
      treeArr.push(1, n.sym)
    } else {
      treeArr.push(0)
      serStack.push(n.right)  // push right first
      serStack.push(n.left)   // left processed first
    }
  }
  const treeBytes = new Uint8Array(treeArr)

  // Count total bits needed
  let totalBits = 0
  let iters = 0
  for (let i = 0; i < data.length; i++) {
    if (++iters % 250000 === 0) await new Promise(r => setTimeout(r, 0))
    totalBits += codes[data[i]].length
  }

  // Calculate padding
  const padding = (8 - (totalBits % 8)) % 8
  const numOutputBytes = Math.ceil(totalBits / 8)

  // Pack bits into bytes using Uint8Array
  // NO STRING CONCATENATION - works on files of any size
  const encoded = new Uint8Array(numOutputBytes)

  let bitPos = 0
  iters = 0
  for (let i = 0; i < data.length; i++) {
    if (++iters % 250000 === 0) await new Promise(r => setTimeout(r, 0))
    const code = codes[data[i]]
    for (let b = 0; b < code.length; b++) {
      if (code[b] === '1') {
        const byteIdx = Math.floor(bitPos / 8)
        const bitIdx  = 7 - (bitPos % 8)
        encoded[byteIdx] |= (1 << bitIdx)
      }
      bitPos++
    }
  }

  console.log('Huffman encoded:', data.length, '->', encoded.length, 'bytes')
  return { encoded, treeBytes, padding }
}

// BUILD FINAL .huff FILE
// Exact byte layout:
// [0-3]    Magic "HUFF"
// [4-7]    Original audio byte count (little-endian uint32)
// [8-51]   WAV header (44 bytes)
// [52-55]  Tree size (little-endian uint32)
// [56]     RLE skip flag (0=skipped, 1=applied)
// [57]     Padding bits count
// [58 to 58+treeSize-1] Serialized Huffman tree
// [58+treeSize onwards] Huffman encoded data (first byte = padding)
function buildHuffFile(wavHeader, audioSize, treeBytes, rleSkipped, padding, encoded) {
  const totalSize = 4 + 4 + 44 + 4 + 1 + 1 + treeBytes.length + encoded.length
  const out = new Uint8Array(totalSize)
  let pos = 0

  // Magic bytes "HUFF"
  out[pos++] = 72; out[pos++] = 85; out[pos++] = 70; out[pos++] = 70

  // Original audio size (4 bytes little-endian)
  const sizeBytes = uint32ToBytes(audioSize)
  out[pos++] = sizeBytes[0]; out[pos++] = sizeBytes[1]
  out[pos++] = sizeBytes[2]; out[pos++] = sizeBytes[3]

  // WAV header (44 bytes exactly)
  out.set(wavHeader, pos); pos += 44

  // Tree size (4 bytes little-endian)
  const treeSizeBytes = uint32ToBytes(treeBytes.length)
  out[pos++] = treeSizeBytes[0]; out[pos++] = treeSizeBytes[1]
  out[pos++] = treeSizeBytes[2]; out[pos++] = treeSizeBytes[3]

  // RLE skip flag (1 byte): 0 = skipped, 1 = applied
  out[pos++] = rleSkipped ? 0 : 1

  // Padding bits (1 byte)
  out[pos++] = padding

  // Serialized Huffman tree
  out.set(treeBytes, pos); pos += treeBytes.length

  // Huffman encoded data (encoded[0] is also padding, rest is bit-packed data)
  out.set(encoded, pos)

  return out
}

// MAIN COMPRESS FUNCTION
async function compressWAV(file) {
  const startTime = performance.now()
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)

  // Validate WAV
  if (!validateWAV(bytes)) throw new Error('Invalid WAV file - missing RIFF/WAVE header')

  // Extract parts — origAudioSize is ALWAYS bytes.slice(44).length
  const wavHeader  = bytes.slice(0, 44)
  const audioBytes = bytes.slice(44)
  const origSize   = audioBytes.length

  console.log('=== COMPRESSION START ===')
  console.log('WAV header:', 44, 'bytes')
  console.log('Audio data:', origSize, 'bytes')

  // Stage 1: Delta encoding
  const deltaOut = deltaEncode(audioBytes)
  console.log('After delta:', deltaOut.length, 'bytes')

  // Stage 2: RLE (skips only if output >5% bigger than input)
  const rleResult = rleEncode(deltaOut)
  const rleData   = rleResult.data   // plain data — no flag byte wrapper
  const rleFlag   = rleResult.skipped
  console.log('After RLE:', rleData.length, 'bytes, skipped:', rleFlag)

  // Stage 3: Huffman encoding (bit-packs into Uint8Array, no strings)
  const { encoded, treeBytes, padding } = huffmanEncode(rleData)
  console.log('After Huffman:', encoded.length, 'bytes')

  // Build output .huff file
  const huffFile = buildHuffFile(
    wavHeader, origSize, treeBytes, rleFlag, padding, encoded
  )

  const elapsed = performance.now() - startTime
  console.log('=== COMPRESSION DONE in', elapsed.toFixed(1), 'ms ===')

  return {
    huffFile,
    stats: {
      original:     origSize,
      afterDelta:   deltaOut.length,                                   // same as original — entropy shifted, not size
      afterRLE:     rleFlag ? deltaOut.length : rleData.length,        // show deltaOut size when skipped
      afterHuffman: encoded.length,
      finalSize:    huffFile.length,
      rleSkipped:   rleFlag,
      timeTaken:    elapsed.toFixed(1)
    }
  }
}
