// MinHeap for Huffman tree building
class MinHeap {
  constructor() { this.heap = [] }

  insert(node) {
    this.heap.push(node)
    this._bubbleUp(this.heap.length - 1)
  }

  extractMin() {
    if (this.heap.length === 1) return this.heap.pop()
    const min = this.heap[0]
    this.heap[0] = this.heap.pop()
    this._sinkDown(0)
    return min
  }

  _bubbleUp(i) {
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2)
      if (this.heap[parent].freq <= this.heap[i].freq) break
      ;[this.heap[parent], this.heap[i]] = [this.heap[i], this.heap[parent]]
      i = parent
    }
  }

  _sinkDown(i) {
    const n = this.heap.length
    while (true) {
      let smallest = i
      const l = 2*i+1, r = 2*i+2
      if (l < n && this.heap[l].freq < this.heap[smallest].freq) smallest = l
      if (r < n && this.heap[r].freq < this.heap[smallest].freq) smallest = r
      if (smallest === i) break
      ;[this.heap[i], this.heap[smallest]] = [this.heap[smallest], this.heap[i]]
      i = smallest
    }
  }

  get size() { return this.heap.length }
}

function uint32ToBytes(val) {
  return [val & 0xFF, (val>>8)&0xFF, (val>>16)&0xFF, (val>>24)&0xFF]
}

function bytesToUint32(b, offset) {
  return (b[offset] | (b[offset+1]<<8) | (b[offset+2]<<16) | (b[offset+3]<<24)) >>> 0
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1048576) return (bytes/1024).toFixed(2) + ' KB'
  return (bytes/1048576).toFixed(2) + ' MB'
}

function calcReduction(before, after) {
  return ((1 - after/before)*100).toFixed(2) + '%'
}

function downloadFile(data, filename, mime) {
  const blob = new Blob([data], {type: mime})
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function validateWAV(bytes) {
  if (bytes.length < 44) return false
  const riff = String.fromCharCode(bytes[0],bytes[1],bytes[2],bytes[3])
  const wave = String.fromCharCode(bytes[8],bytes[9],bytes[10],bytes[11])
  return riff === 'RIFF' && wave === 'WAVE'
}
