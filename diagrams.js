import {chord,esc} from './charts.js'
import {voicing} from './voicings.js'

export function symbolsFrom(text) {
  const symbols=String(text||'').split(/\s+/).map(s=>{
    const word=s.replace(/^[|(]+|\|+$/g,'')
    return chord(word)?word:word.replace(/\)$/,'')
  })
  return symbols.filter(s=>chord(s) && !s.startsWith('N'))
}

export function chordGroups(song) {
  const quick=song.q.split('\n').flatMap(row=>symbolsFrom(row.slice(row.indexOf(':')+1)))
  const chart=(song.chart?.lines||[]).flatMap(row=>{
    if (row.kind==='harmony') return symbolsFrom(row.text)
    if (row.kind!=='pair') return []
    return row.marks.filter(m=>!m.annotation && !m.chord.startsWith('N')).map(m=>m.chord)
  })
  return [quick,chart].map(list=>[...new Set(list)])
}

export function diagram(name) {
  const frets=voicing(name)
  if (!frets) return ''
  const top=Math.max(...frets)
  const first=top>4?Math.min(...frets.filter(f=>f>0)):1
  const line=(x,y,w,h,weight=1)=>`<path stroke-width="${weight}" d="M${x} ${y}l${w} ${h}"/>`
  let grid='',markers=''
  for (let f=0;f<5;f++) grid+=line(24,21+f*19,80,0,f===0 && first===1?3:1)
  frets.forEach((f,i)=>{
    const x=24+i*16
    grid+=line(x,21,0,76)
    if (f===null) markers+=line(x-3,7,6,6,1.7)+line(x-3,13,6,-6,1.7)
    else if (f===0) markers+=`<circle cx="${x}" cy="10" r="3.8" stroke-width="1.5"/>`
    else markers+=`<circle cx="${x}" cy="${30.5+(f-first)*19}" r="5.6" stroke="none" fill="var(--gold)"/>`
  })
  const fingerings=frets.map(f=>f??'×').join(' ')
  return `<figure class="diagramCard"><figcaption>${esc(name)}</figcaption>
    <svg viewBox="0 0 122 105" fill="none" aria-hidden="true">
      <g stroke="var(--muted)" opacity=".73">${grid}</g>
      ${first===1?'':'<text x="16" y="35" text-anchor="end" font-size="13" fill="var(--mint)">'+first+'</text>'}
      <g stroke="var(--ink)">${markers}</g>
    </svg><code aria-label="Casas da sexta à primeira corda, ${fingerings.replaceAll('×','abafada')}">${fingerings}</code></figure>`
}

function group(names) {
  const rendered=names.map(diagram)
  const missing=names.filter((_,i)=>!rendered[i])
  return (rendered.some(Boolean)?'<div class="diagramGrid">'+rendered.join('')+'</div>':'')+
    (missing.length?'<p>Sem posição confirmada para '+esc(missing.join(', '))+'.</p>':'')
}
export function diagrams(song,selected=[],preferChart=false) {
  const [quick,chart]=chordGroups(song)
  const intro='<p>Posições sugeridas em <b>Mi Lá Ré Sol Si Mi</b>, da 6ª à 1ª corda. Leia as casas a partir do capotraste, se estiver usando um.</p>'
  const legend='<p class="symbolKey"><b>×</b> Abafada <b>○</b> Solta <b>●</b> Pressionada</p>'
  const setup=[song.meta.tuning,song.meta.capo?'Capo '+song.meta.capo:''].filter(Boolean).map(esc).join(' · ')
  const cueGroup=quick.length?'<h3>Cola</h3>'+group(quick):''
  const chartGroup=chart.length?'<h3>Cifra</h3>'+(setup?'<p>'+setup+'</p>':'')+group(chart):''
  const content=preferChart?chartGroup+cueGroup:cueGroup+chartGroup
  return (selected.length?group(selected):'')+legend+intro+(selected.length?
    '<details><summary>Acordes da música</summary>'+content+'</details>':content)
}
