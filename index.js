class Database {
  constructor () {
    this.worker = new Worker('sqlite.js', { type: 'module' })
    this.queue = []
    this.worker.onmessage = e => {
      if (e.data.errorMessage) {
        this.onError && this.onError(new Error(e.data.errorMessage))
        return
      }
      this.queue.shift()(e.data)
    }
    this.worker.onerror = err => {
      console.error(err.stack)
    }
  }
  close () {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ close: this.fileName })
    return p
  }

  async open (fileName, opts = {}) {
    const p = new Promise(resolve => this.queue.push(resolve))
    const { wasm = 'sqlite.wasm', prefetch = false } = opts
    if (prefetch) {
      const req = await fetch(fileName, { headers: new Headers([['Range', 'bytes=0-4095']]), cors: true })
      if (req.status === 200 || req.status === 206) {
        const buf = await req.arrayBuffer()
        const view = new DataView(buf)
        const u8 = new Uint8Array(buf)
        const pageSize = view.getUint16(16)
        const totalPages = view.getUint32(28)
        const dbSize = pageSize * totalPages
        const sb = new ArrayBuffer(dbSize)
        const sbytes = new Uint8Array(sb)
        sbytes.set(u8, 0)
        this.pageCache = sb
        this.worker.postMessage({ open: fileName, wasm, cache: this.pageCache, dbSize, pageSize, totalPages })
      } else {
        this.worker.postMessage({ open: fileName, wasm })
      }
    } else {
      this.worker.postMessage({ open: fileName, wasm })
    }
    this.fileName = fileName
    return p
  }
  exec (sql) {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ sql, db: this.fileName })
    return p
  }
  checkpoint (name = 'main', wal) {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ checkpoint: true, db: this.fileName, name, wal })
    return p
  }
  page (name = 'main', page_num = 0) {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ page: true, db: this.fileName, name, page_num })
    return p
  }
  serialize (name = 'main') {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ name, serialize: true, db: this.fileName })
    return p
  }
  deserialize (buf, name = 'main') {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ name, buf, deserialize: true, db: this.fileName })
    return p
  }
  status () {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ status: true, db: this.fileName })
    return p
  }
  info () {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ info: true, db: this.fileName })
    return p
  }
  memory () {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ memory: true, db: this.fileName })
    return p
  }
  pages () {
    const p = new Promise(resolve => this.queue.push(resolve))
    this.worker.postMessage({ pages: true, db: this.fileName })
    return p
  }
}


class VTable {
  constructor (table, head, body, container, keys, rows) {
    this.table = table
    this.head = head
    this.body = body
    this.container = container
    this.keys = keys
    this.rows = rows
    this.direction = 'asc'
    this.settings = {
      pvalues: false,
      zscores: false,
      exclude: 1,
      titles: {},
      display: 10000
    }
  }

  show () {
    const { container } = this
    if (container.children.length) container.removeChild(container.children[0])
    container.appendChild(this.table)
    return this
  }

  hide () {
    return this
  }

  update () {
    if (this.settings.pvalues) {
      this.pvalues()
      return this
    }
    if (this.settings.zscores) {
      this.zscores()
      return this
    }
    const keyLen = this.keys.length
    const rowLen = Math.min(this.rows.length, this.settings.display)
    const rows = this.body.children
    for (let i = 0; i < rowLen; i++) {
      for (let j = 0; j < keyLen; j++) {
        rows[i].cells[j + 1].innerText = this.rows[i][this.keys[j]]
      }
    } 
    return this
  }

  highlight () {
    const rowLen = Math.min(this.rows.length, this.settings.display)
    for (let i = 0; i < rowLen; i++) {
      if (this.rows[i].highlighted) {
        rows[i].highlight()
      }
    }
  }

  pvalues (exclude = this.settings.exclude) {
    const tRows = this.body.children
    const { rows, keys } = this
    for (let j = 0; j < keys.length; j++) {
      const key = keys[j]
      if (j < exclude) continue
      if (isNumeric(rows[0][key])) {
        const zscores = stats.zScores(rows.map(row => row[key]))
        const rowLen = Math.min(rows.length, this.settings.display)
        for (let i = 0; i < rowLen; i++) {
          const zscore = zscores[i]
          const pv = Math.floor((stats.pValue(zscore) * 10000)) / 100
          tRows[i].cells[j + 1].innerHTML = gaugeHtml(pv)
          tRows[i].cells[j + 1].title = `${pv.toFixed(0)}th percentile\n${this.settings.titles[key] || ''}`
        }
      }
    }
    return this
  }

  zscores (exclude = this.settings.exclude) {
    const tRows = this.body.children
    const { rows, keys } = this
    for (let j = 0; j < keys.length; j++) {
      const key = keys[j]
      if (j < exclude) continue
      if (isNumeric(rows[0][key])) {
        const zscores = stats.zScores(rows.map(row => row[key]))
        const rowLen = Math.min(rows.length, this.settings.display)
        for (let i = 0; i < rowLen; i++) {
          const zscore = zscores[i]
          const pvalue = Math.floor((stats.pValue(zscore) * 10000)) / 100
          let pv = 0
          if (pvalue > 50) {
            pv = (50 - (pvalue - 50)) * 2
          } else {
            pv = (pvalue * 2)
          }
          tRows[i].cells[j + 1].innerHTML = gaugeHtml(zscore, pv, 'rgba(255, 210, 142, 1)')
          tRows[i].cells[j + 1].title = `${zscore.toFixed(0)}th zscore\n${this.settings.titles[key]}`
        }
      }
    }
    return this
  }

  sort (key) {
    const keyLen = this.keys.length
    const rowLen = Math.min(this.rows.length, this.settings.display)
    const rows = this.body.children
    for (let i = 0; i < rowLen; i++) {
      if (this.rows[i].highlighted) {
        rows[i].highlight()
        this.rows[i].highlighted = true
      }
    }
    if (this.direction === 'desc') {
      this.rows.sort((a, b) => {
        const [ av, bv ] = [a[key], b[key]]
        if (av > bv) return 1
        if (av < bv) return -1
        return 0
      })
      this.direction = 'asc'
    } else {
      this.rows.sort((a, b) => {
        const [ av, bv ] = [a[key], b[key]]
        if (av > bv) return -1
        if (av < bv) return 1
        return 0
      })
      this.direction = 'desc'
    }
    for (let i = 0; i < rowLen; i++) {
      for (let j = 0; j < keyLen; j++) {
        rows[i].cells[j + 1].innerText = this.rows[i][this.keys[j]]
      }
      if (this.rows[i].highlighted) {
        rows[i].highlight()
      }
    }
    return this
  }

  onRowClick (tRow, row) {
    tRow.highlight()
  }

  onHeaderClick (key) {
    this.sort(key)
    this.update()
  }
}

function gaugeHtml (value = 0, percent = value, color = `rgba(64, 255, 64, ${(percent / 100)})`, bgcolor = `#e0e0e0`) {
  return `<div style="min-width: 40px; color: black; background-color: ${bgcolor}">
  <div style="background-color: ${color}; text-align: left; width: ${Math.ceil(percent)}%">
  ${value.toFixed(2)}
  </div>
  </div>`
}

function showTable (keys, rows, container, settings = {}) {
  const table = document.createElement('table')
  const head = table.createTHead()
  const body = table.createTBody()
  const newRow = head.insertRow(-1)
  newRow.classList.add('header')
  const newCell = document.createElement('th')
  newCell.innerText = 'rank'
  newRow.appendChild(newCell)
  const vtable = new VTable(table, head, body, container, keys, rows)
  Object.assign(vtable.settings, settings)
  let j = 0
  for (const key of keys) {
    const newCell = document.createElement('th')
    newCell.style.cursor = 'pointer'
    newCell.innerText = key
    newRow.appendChild(newCell)
    newCell.title = settings.titles[key] || ''
    newCell.onclick = () => vtable.onHeaderClick.call(vtable, key)
  }
  let rank = 1
  let i = 0
  for (const row of rows) {
    if (i === vtable.settings.display) break
    const newRow = body.insertRow(-1)
    newRow.style.cursor = 'pointer'
    newRow.onclick = () => vtable.onRowClick.call(vtable, newRow, rows[newRow.index])
    newRow.index = i++
    row.tRow = newRow
    newRow.highlight = (color = '#f7f0f0') => {
      const row = rows[newRow.index]
      if (newRow.style.backgroundColor === 'white' || newRow.style.backgroundColor === '') {
        row.tRow = newRow
        newRow.style.backgroundColor = color
        newRow.style.opacity = 0.7
        row.highlighted = true
        localStorage.setItem("stats.selected", [newRow.cells[0].innerText, ...selected].flat())
      } else {
        newRow.style.backgroundColor = 'white'
        newRow.style.opacity = 1
        row.highlighted = false
        localStorage.setItem("stats.selected", selected.filter(rank => rank !== newRow.cells[0].innerText))
      }
    }
    const newCell = newRow.insertCell(-1)
    const newText = document.createTextNode(rank++)
    newCell.appendChild(newText)
    for (const key of keys) {
      const newCell = newRow.insertCell(-1)
      newCell.classList.add('stat')
      const newText = document.createTextNode(row[key])
      newCell.appendChild(newText)
    }
  }
  return vtable
}

function isNumeric (n) {
  return !isNaN(parseFloat(n)) && isFinite(n);
}

function setupStats () {
  const arr = {
    max: function (array) {
      return Math.max.apply(null, array)
    },
    min: function (array) {
      return Math.min.apply(null, array)
    },
    range: function (array) {
      return arr.max(array) - arr.min(array)
    },
    midrange: function (array) {
      return arr.range(array) / 2
    },
    sum: function (array) {
      let num = 0
      for (let i = 0, l = array.length; i < l; i++) num += array[i]
      return num
    },
    mean: function (array) {
      return arr.sum(array) / array.length
    },
    median: function (array) {
      array.sort(function (a, b) {
        return a - b
      })
      const mid = array.length / 2
      return mid % 1 ? array[mid - 0.5] : (array[mid - 1] + array[mid]) / 2
    },
    modes: function (array) {
      if (!array.length) return []
      const modeMap = {}
      let maxCount = 0
      let modes = []
      array.forEach(function (val) {
        if (!modeMap[val]) {
          modeMap[val] = 1
        } else {
          modeMap[val]++
        }
        if (modeMap[val] > maxCount) {
          modes = [val]
          maxCount = modeMap[val]
        } else if (modeMap[val] === maxCount) {
          modes.push(val)
          maxCount = modeMap[val]
        }
      })
      return modes
    },
    variance: function (array) {
      const mean = arr.mean(array)
      return arr.mean(array.map(function (num) {
        return Math.pow(num - mean, 2)
      }))
    },
    standardDeviation: function (array) {
      return Math.sqrt(arr.variance(array))
    },
    meanAbsoluteDeviation: function (array) {
      const mean = arr.mean(array)
      return arr.mean(array.map(function (num) {
        return Math.abs(num - mean)
      }))
    },
    zScores: function (array) {
      const mean = arr.mean(array)
      const standardDeviation = arr.standardDeviation(array)
      return array.map(function (num) {
        return (num - mean) / standardDeviation
      })
    }
  }

  function swap (data, i, j) {
    if (i === j) {
      return
    }
    const tmp = data[j]
    data[j] = data[i]
    data[i] = tmp
  }

  function partition (data, start, end) {
    let i
    let j
    for (i = start + 1, j = start; i < end; i++) {
      if (data[i] < data[start]) {
        swap(data, i, ++j)
      }
    }
    swap(data, start, j)
    return j
  }

  function findK (data, s, e, k) {
    let start = s
    let end = e
    while (start < end) {
      const pos = partition(data, start, end)
      if (pos === k) {
        return data[k]
      }
      if (pos > k) {
        end = pos
      } else {
        start = pos + 1
      }
    }
    return null
  }

  const percentile = (data, n) => {
    return findK(data.concat(), 0, data.length, Math.ceil((data.length * n) / 100) - 1)
  }


  function pValue (zscore) {
    if ( zscore < -6.5) return 0.0
    if( zscore > 6.5) return 1.0
    var factK = 1
    var sum = 0
    var term = 1
    var k = 0
    var loopStop = Math.exp(-23)
    while(Math.abs(term) > loopStop)  {
      term = .3989422804 * Math.pow(-1,k) * Math.pow(zscore,k) / (2 * k + 1) / Math.pow(2, k) * Math.pow(zscore, k+1) / factK
      sum += term
      k++
      factK *= k
    }
    sum += 0.5
    return sum
  }  

  arr.average = arr.mean
  arr.percentile = percentile
  arr.pValue = pValue
  return arr
}

function fileName (path) {
  return path.slice(path.lastIndexOf('/') + 1)
}

async function onKeyDown (event) {
  if (event.key === 'l' && event.ctrlKey) {
    event.preventDefault()
    window.table.settings.pvalues = window.settings.pvalues = true
    window.table.settings.zscores = window.settings.zscores = false
    window.table.update()
    return
  }
  if (event.key === 'k' && event.ctrlKey) {
    event.preventDefault()
    window.table.settings.pvalues = window.settings.pvalues = false
    window.table.settings.zscores = window.settings.zscores = true
    window.table.update()
    return
  }
  if (event.key === 'r' && event.ctrlKey) {
    event.preventDefault()
    window.table.settings.pvalues = window.settings.pvalues = false
    window.table.settings.zscores = window.settings.zscores = false
    window.table.update()
    return
  }
  if (event.key === 'd' && event.ctrlKey) {
    event.preventDefault()
    const result = await db.serialize()
    const version = (await db.exec('pragma user_version')).rows[0].user_version
    localStorage.setItem('plstatzversion', version)
    const link = document.createElement('a')
    const blob = new Blob([result.db], { type: 'application.octet-stream' } )
    const objectURL = URL.createObjectURL(blob)
    link.href = objectURL
    link.href = URL.createObjectURL(blob)
    link.download = fileName(db.fileName)
    link.click()
    return
  }
}

function handleCommand (command) {
  const parts = command.split(' ')
  if (parts[0] === 'pvalues') {
    window.settings.pvalues = (parseInt(parts[1], 10) === 1)
    return
  }
  if (parts[0] === 'zscores') {
    window.settings.zscores = (parseInt(parts[1], 10) === 1)
    return
  }
  if (parts[0] === 'freeze') {
    window.settings.freeze = parseInt(parts[1], 10)
    return
  }
  if (parts[0] === 'display') {
    window.settings.display = parseInt(parts[1], 10)
    return
  }
}

async function executeSQLMulti (text) {
  const { db } = window
  const queries = text.split(';').map(sql => sql.trim()).filter(v => v)
  let showResults = false
  for (const sql of queries) {
    const comments = sql.split('\n').filter(line => line.match(/--.+/))
    for (const comment of comments) {
      handleCommand(comment.replace('-- ', ''))
    }
    console.log(sql)
    const { rows } = await db.exec(sql)
    if (!rows.length) continue
    showResults = true
    if (rows[0].constructor.name === 'String') {
      throw new Error(rows[0])
    }
    const keys = Object.keys(rows[0])
    window.table = showTable(keys, rows, results, window.settings || {})
    window.table.settings.zscores = window.settings.zscores || false
    window.table.settings.pvalues = window.settings.pvalues || false
    window.table.settings.exclude = window.settings.freeze || 1
    window.table.settings.display = window.settings.display || 10000
    window.table.show()
    window.table.update()
  }
  return showResults
}

function errorHandler (err) {
  console.log(err)
}

async function main () {
  window.settings = { zscores: false, pvalues: false, freeze: 1, titles: {}, display: 1000 }
  const db = new Database()
  window.db = db
  db.onError = errorHandler
  const url = new URL(window.location.href)
  let season = 2026
  if (url.hash) {
    season = parseInt(url.hash.slice(1), 10)
  }
  db.open(`db/summary.${season}.db`, { wasm: 'sqlite.wasm', prefetch: true })
    .then(() => {
      window.sql = q => {
        return executeSQLMulti(`-- freeze 8\n-- pvalues 1\n\n${q}`)
          .catch(errorHandler)
      }
      window.sql('select * from summary where mins >= 450').then(result => {
        window.selected = localStorage.getItem("stats.selected") ? localStorage.getItem("stats.selected").split(',') : []
        Array.from(window.table.table.tBodies[0].rows).forEach(r => selected.includes(r.cells[0].innerText) ? r.highlight() : null)
      })
    })
  document.body.addEventListener('keydown', onKeyDown)
}

window.onload = () => main().catch(errorHandler)
const stats = setupStats()
