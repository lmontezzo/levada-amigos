export const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
export const displayBpm=n=>Number(n.toFixed(1)).toLocaleString('pt-BR',{maximumFractionDigits:1})

export function settings(song,record,mode,meta={}) {
  const printed=song.chartKind==='edition' && meta.source
  const electric=printed && song.id==='33' && meta.source.endsWith('/ultraje-a-rigor/inutil/')
  const source=meta.bpm||(electric?164:song.review?.bpm)||(song.id==='137'&&!song.directory?100:0)
  const note=meta.bpm?'Andamento informado na cifra escolhida.':
    electric?'Referência de estúdio de Nós Vamos Invadir Sua Praia. Também se conta em 82 BPM.':song.review?.bpmNote
  const bpm=record.bpm||source||0
  const measured=record.scrollMode==='px' || !bpm
  return {
    bpm,source,note,method:measured?'px':'bpm',speed:record.speed||10,
    countIn:record.countIn??0,rate:record.rate||100,
    beats:record.beats || ({cola:16,arranjo:16,cifra:8,guitarra:16}[mode]),
    marks:record.timings?.[mode]||[],
    intro:song.id==='137' && !song.directory && !record.bpm && (!source||source===100) &&
      !(printed && song.editionKey==='impresso') ? 94 : 0
  }
}

export function tapBpm(taps,now) {
  const latest=taps.at(-1)
  if (latest!=null && now-latest>2050) taps.length=0
  if (!taps.length || now-taps.at(-1)>=185) taps.push(now)
  if (taps.length>9) taps.shift()
  if (taps.length<2) return 0
  const intervals=taps.slice(1).map((n,i)=>n-taps[i]).sort((a,b)=>a-b)
  if (intervals.length>=5) { intervals.shift(); intervals.pop() }
  return clamp(Math.round(600000*intervals.length/intervals.reduce((x,y)=>x+y))/10,30,300)
}

export function beatsAt(line,beats,marks) {
  let left=[0,0]
  for (const right of marks) {
    if (right[0]===line) return right[1]
    if (right[0]>line) return left[1]+(line-left[0])*(right[1]-left[1])/(right[0]-left[0])
    left=right
  }
  return left[1]+(line-left[0])*beats
}

// A métrica é a linha musical, independente de zoom, orientação e do número
// de quebras visuais. Com marcações gravadas a interpolação usa as batidas.
export function timeline(rows,opts,max,height) {
  if (!rows.length) return []
  const marks=opts.marks.filter(([row])=>row<rows.length)
  let time=0
  const points=[]
  rows.forEach((row,i)=>{
    const bpm=row.intro && opts.intro?opts.intro:opts.bpm
    const beat=beatsAt(i,opts.beats,marks)
    const next=beatsAt(i+1,opts.beats,marks)
    const y=clamp(row.y-height*.22,0,max)
    points.push({time,y,beat,bpm,element:row.element})
    time+=(next-beat)*60000/Math.max(1,bpm)
  })
  points.push({time,y:max,beat:beatsAt(rows.length,opts.beats,marks),bpm:opts.bpm})
  return points
}
export function positionAt(points,time) {
  if (!points.length) return {index:-1,y:0,done:true}
  let lo=0,hi=points.length-1
  while(lo<hi) {
    const mid=Math.ceil((lo+hi)/2)
    if (points[mid].time<=time) lo=mid
    else hi=mid-1
  }
  const a=points[lo],b=points[lo+1]
  if (!b) return {index:lo-1,y:a.y,done:true,beat:a.beat}
  const fraction=clamp((time-a.time)/(b.time-a.time||1),0,1)
  return {index:lo,y:a.y+(b.y-a.y)*fraction,done:false,bpm:a.bpm,beat:a.beat+(b.beat-a.beat)*fraction}
}

export class Player {
  constructor(sheet,notify) {
    this.sheet=sheet
    this.notify=notify
    this.playing=false
    this.reset()
  }
  get max() {
    const limit=this.sheet.querySelector('[data-end]')
    const height=limit ? limit.getBoundingClientRect().top-this.sheet.getBoundingClientRect().top+this.sheet.scrollTop : this.sheet.scrollHeight
    return Math.max(0,Math.min(this.sheet.scrollHeight,height+10)-this.sheet.clientHeight)
  }
  measure() {
    const top=this.sheet.getBoundingClientRect().top-this.sheet.scrollTop
    let intro=false
    const rows=[]
    for(const el of this.sheet.querySelectorAll('.section,[data-line]')) {
      if (!el.getClientRects().length) continue
      if(el.classList.contains('section')) { intro=/intro/i.test(el.textContent);continue }
      const cue=el.querySelector('.cue')
      rows.push({y:el.getBoundingClientRect().top-top,element:el,intro:cue?/intro/i.test(cue.textContent):intro})
    }
    this.limit=this.max
    this.points=timeline(rows,this.opts,this.limit,this.sheet.clientHeight)
  }
  configure(opts,keep=false) {
    const last=this.points?.[this.index]
    const progress=last && this.points[this.index+1] ?
      (this.elapsed-last.time)/(this.points[this.index+1].time-last.time||1):0
    this.opts=opts
    this.measure()
    if (!keep) return this.reset()
    const point=this.points[this.index]
    if (point && this.points[this.index+1]) this.elapsed=point.time+(this.points[this.index+1].time-point.time)*progress
    this.y=this.sheet.scrollTop
    if (this.playing) this.paint()
  }
  reset() {
    this.stop()
    this.elapsed=0
    this.wait=0
    this.started=false
    this.ended=false
    this.index=0
    this.y=0
    this.sheet.scrollTop=0
    this.highlight(null)
    this.notify?.('reset',this)
  }
  highlight(el) {
    if (this.current===el) return
    this.current?.classList.remove('now')
    this.current=el
    el?.classList.add('now')
  }
  seek(y) {
    this.y=clamp(y,0,this.limit)
    this.sheet.scrollTop=this.y
    this.ended=false
    if (!this.points?.length) return
    let idx=0
    if (this.y>1) {
      for(let i=1;i<this.points.length-1;i++) if (this.points[i].y<=this.y+.1) idx=i
    }
    const left=this.points[idx],right=this.points[idx+1]
    this.index=idx
    this.elapsed=left.time+clamp((this.y-left.y)/(right.y-left.y||1),0,1)*(right.time-left.time)
    if (this.opts.method==='bpm' && this.started) this.highlight(left.element)
  }
  stop() {
    this.playing=false
    cancelAnimationFrame(this.raf)
    this.lock?.release().catch(()=>{})
    this.lock=null
    this.generation=(this.generation||0)+1
    this.notify?.('stop',this)
  }
  toggle() {
    if (this.playing) return this.stop()
    this.measure()
    const opts=this.opts
    if (!this.points.length || (opts.method==='px' && this.limit<=1)) return this.notify('fits',this)
    if (this.ended || (!this.started && this.limit>1 && this.sheet.scrollTop>=this.limit-1)) this.reset()
    if (Math.abs(this.sheet.scrollTop-this.y)>2) this.seek(this.sheet.scrollTop)
    if (!this.started && opts.method==='bpm') this.wait=opts.countIn*60000/opts.bpm
    this.started=true
    this.playing=true
    const generation=this.generation
    navigator.wakeLock?.request('screen').then(lock=>{
      if (this.playing && generation===this.generation) this.lock=lock
      else return lock.release()
    }).catch(()=>{})
    this.notify('start',this)
    let last=performance.now()
    const tick=now=>{
      if (!this.playing || generation!==this.generation) return
      if (Math.abs(this.sheet.scrollTop-this.y)>2) this.seek(this.sheet.scrollTop)
      const delta=Math.max(0,now-last)
      last=now
      this.advance(delta)
      if (this.playing) this.raf=requestAnimationFrame(tick)
    }
    this.raf=requestAnimationFrame(tick)
  }
  advance(delta) {
    const opts=this.opts
    if (this.wait>0) {
      this.wait-=delta
      if (this.wait>0) { this.notify('count',this);return }
      delta=-this.wait
      this.wait=0
      this.notify('go',this)
    }
    this.elapsed+=delta*opts.rate/100
    if (opts.method==='px') this.y+=delta*opts.speed/1000
    this.paint()
  }
  paint() {
    if (!this.points.length) return this.stop()
    if (this.opts.method==='bpm') {
      const pos=positionAt(this.points,this.elapsed)
      this.index=pos.index
      this.y=pos.y
      this.ended=pos.done
      this.beat=pos.beat
      this.highlight(this.points[this.index]?.element)
      if (this.beatNumber!==Math.floor(this.beat) || this.activeBpm!==pos.bpm) {
        this.beatNumber=Math.floor(this.beat)
        this.activeBpm=pos.bpm
        this.notify('beat',this)
      }
    } else this.ended=this.y>=this.limit
    this.y=clamp(this.y,0,this.limit)
    this.sheet.scrollTop=this.y
    if (this.ended) { this.stop();this.notify('end',this) }
  }
}
