import {MAX_TEXT, safeLink} from './model.js'

export const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
export const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’‘'´]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
const chordRE=/^(?:N\.?C\.?|[A-G][#b♯♭]?(?:(?:maj|min|dim|aug|sus|add|omit|no|alt|ma|mi|[mMΔø°º+0-9#♯♭b-])|\([a-zA-Z0-9+#♯♭°º,/-]{1,18}\)|\/[0-9#b♭♯+-]+)*(?:\/[A-G][#b♭♯]?)?)$/
export const chord=value=>value.length>0 && value.length<=48 && chordRE.test(value)
const marker=/^(?:\(?[×x]\d+\)?|\(?\d+[×x]\)?|\|+|%|\/|[-–—→]+|[():]+|\.{2,})$/i
const tabRE=/^\s*(?:(?:[A-Ga-g][b#♭♯]?|[1-7])\s*(?:-?\||:{1,2}|-)(?=[-\d|Xxhpb~().\\/\s]{2})|(?:\||[1-6]\))[-\dXx]{2}|--(?=[-0-9hxpb~^/\\|]{4}))/u
const directive=/^\s*\{\s*([^:}]+?)(?:\s*:\s*([^}]*))?\s*\}\s*$/
const sectionRE=/^(?:(?:\d+[aªº]?|primeir[ao]|segund[ao]|terceir[ao]|quart[ao]|quint[ao]|últim[ao])\s+)?(?:introdução|introducao|intro|início|estrofe|refr[aã]o|pré[- ]?refr[aã]o|ponte|verso|parte|coro|solo|instrumental|interlúdio|riff|saída|final|outro|chorus|verse|pre[- ]?chorus|bridge|interlude|break|coda|ending|refrain|tab|guitarra|guitar|base)(?:\s|$|\d)/i
const tags={
  title:'title',t:'title',titulo:'title',artist:'artist',artista:'artist',subtitle:'subtitle',st:'subtitle',
  capo:'capo',capotraste:'capo',capo_traste:'capo',key:'key',tom:'key',tempo:'bpm',bpm:'bpm',time:'time',
  tuning:'tuning',afinacao:'tuning',fonte:'source',source:'source',versao:'version',version:'version',
  impressao:'print',composicao:'writer','composicao de':'writer',composer:'writer',author:'writer',
  batidas:'rhythm','ritmo padrao':'rhythm','ritmo padrao sugerido':'rhythm',ritmo:'rhythm',
  arranjo:'arranger',album:'album',tonalidade:'key',link:'source',url:'source'
}
const headings={start_of_chorus:'Refrão',soc:'Refrão',start_of_verse:'Verso',sov:'Verso',
  start_of_bridge:'Ponte',sob:'Ponte',start_of_tab:'Tab',sot:'Tab',chorus:'Refrão',comment:'',c:'',ci:'',comment_italic:''}

export function cleanChart(raw) {
  if (typeof raw!=='string' || raw.length>MAX_TEXT || raw.includes('\0')) throw new Error('Texto inválido ou longo demais.')
  const text=raw.normalize('NFC').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ')
  let rows=text.split('\n')
  if (rows.length>10000 || rows.some(row=>row.length>4096)) throw new Error('Há linhas grandes demais. Confira o formato do texto.')
  if (/^(?:transpose\b|.*chords by\b|last update:|strumming pattern\s*$)/im.test(text)) {
    const start=rows.findIndex(s=>/^\s*\[(?:intro|verse|chorus|verso|refrão)\b/i.test(s))
    if (start>=0) {
      const end=rows.findIndex((s,i)=>i>start && /^\s*(?:Last update:|Rating$|Strumming pattern$|Related tabs$|\d+ comments$)/i.test(s))
      rows=rows.slice(start,end<0?undefined:end)
      if (rows.at(-1)?.trim()==='X') rows.pop()
    }
  }
  // trimStart() destruiria a posição da primeira troca.
  return rows.join('\n').replace(/^(?:[ \t]*\n)+/,'').trimEnd()
}
function expandTabs(line) {
  if (!line.includes('\t')) return line
  let text=''
  for (const letter of line) text+=letter==='\t'?' '.repeat(4-text.length%4):letter
  return text
}
function chordLine(line) {
  const marks=[]
  const references=[]
  line=line.replace(/,(?=[A-G]|\s|$)/g,' ').replace(/\(no chord\)/gi,(token,col)=>{
    references.push({col,chord:'N.C.',annotation:true})
    return ' '.repeat(token.length)
  })
  line=line.replace(/\[(?:riff|solo|tab)\s*[\dªº]*\]?|\((?:passagem|riff|solo|virada|pausa|intro|let ring|frase final)\s*[\dªº]*\)|\(\d+x\)(?=\s+[A-G]\S*)|\bh\.n\.|\briff\s+\d+\b/gi,(token,col)=>{
    references.push({col,chord:token.replace(/^[[(]|[\])]$/g,'').trim(),annotation:true})
    return ' '.repeat(token.length)
  })
  // Os índices são offsets da mesma string NFC que será fatiada na pintura.
  for (const token of line.matchAll(/\S+/g)) {
    const raw=token[0]
    if (marker.test(raw)) continue
    let value=raw.replace(/^[|(]+|\|+$/g,'')
    if (value.endsWith(')') && !chord(value)) value=value.slice(0,-1)
    if (!chord(value)) return null
    marks.push({col:token.index+raw.indexOf(value),chord:value})
  }
  return marks.length?marks.concat(references).sort((a,b)=>a.col-b.col):null
}
function inlineLine(line) {
  const marks=[]
  let text='',last=0
  for (const match of line.matchAll(/\[([^\]\n]{1,48})\]/g)) {
    const value=match[1].trim()
    if (!chord(value)) continue
    text+=line.slice(last,match.index)
    marks.push({col:text.length,chord:value})
    last=match.index+match[0].length
  }
  if (!marks.length) return null
  text+=line.slice(last)
  return text.trim()?{kind:'pair',text,marks}:{kind:'harmony',text:marks.map(m=>m.chord).join('  ')}
}
function metadata(line) {
  if (/^Versão (principal|simplificada|alternativa|acústica|para )/i.test(line)) return ['version',line]
  const tag=line.match(directive) || line.match(/^\s*([^:\n]{1,32}):\s*(.+)$/)
  if (!tag) return
  const key=tags[normalize(tag[1])]
  if (typeof key!=='string' || !tag[2]) return
  let value=tag[2].trim()
  if (key==='source'||key==='print') value=safeLink(value.split(/\s/)[0])
  if (key==='bpm') {
    value=Number(value.replace(',','.').match(/^\d+(?:\.\d+)?/)?.[0])
    if (!(value>=30&&value<=300)) return
  }
  if (value) return [key,value]
}
function classify(line) {
  const t=line.trim()
  if (!t) return {kind:'space',text:''}
  if (/^(?:se repite|el resto de la canci[oó]n|el resto de la cancion igual)$/i.test(t)) return {kind:'note',text:t}
  if (/^(?:\/*=\s*(?:slide to|vibrato)$|E\s+\((?:all triplet 8ths|8th note trips) until \*\)\s+d$|E\s+h\s+D\s+E\s+D$)/i.test(t)) return {kind:'note',text:line.trimEnd()}
  if (/^[ox]?\[[-\d]{3,}/i.test(t)) return {kind:'diagram',text:line.trimEnd()}
  if (/^(?:chords?\s*:\s*[(]|[([]?brass instrumental|ou$)/i.test(t)) return {kind:'note',text:t}
  const sustained=t.match(/^\.{2,}([A-G][b#m\d]*)\.{2,}$/)
  if (sustained && chord(sustained[1])) return {kind:'harmony',text:t}
  if (/^(?:[A-G][#b]?\|?-){1,}[A-G][#b]?(?:\||\b)/.test(t)) return {kind:'harmony',text:t}
  if (/^(?:\S{1,3}\s*=\s*[A-Za-z]|Date:|From:|Then:|Guitar \d\b)/i.test(t)) return {kind:'note',text:t}
  if (/^(?:[A-G]\s*\/\/|[(](?:starts? at|first measure|2nd measure|distorted|repeat|play |riff |solo |x\d))/i.test(t)) return {kind:'note',text:t}
  if (/^(?:P\.?M\b|[↓↑↘↗▲▼]+|h\.[na]\b|\d{1,3}$|[|)]+$|[\\/\s_.~]{3,}$|\|\s*\S+\s+(slide|pull|hammer|bend|vibrato))/i.test(t)) return {kind:'note',text:line.trimEnd()}
  if (tabRE.test(t) || (/^(?:\d|-)(?:[\dphxXbr~()^/\\.| -]){5,}$/.test(t) && t.includes('--'))) return {kind:'tab',text:line.trimEnd()}
  const tabTitle=t.match(/^(riff\s*\d+)\s+(--[-\dhxpb~^/\\|]{4,}.*)$/i)
  if (tabTitle) return {kind:'section',text:tabTitle[1],rest:tabTitle[2].padStart(line.trimEnd().length)}
  const annotation=t.match(directive)
  if (annotation) {
    const name=annotation[1].trim().toLowerCase()
    if (Object.hasOwn(headings,name)) return {kind:'section',text:annotation[2]||headings[name]}
    if (/^(?:end_of_|eoc$|eov$|eot$|eob$)/.test(name)) return {kind:'space',text:''}
    return {kind:'note',text:t}
  }
  const caption=t.match(/^=+\s*([^=]+?)\s*=+$/) || t.match(/^((?:guitarra \d|riff|refrão|solo|intro)\b[^(]*\([^)]{1,90}\))$/i)
  if (caption) return {kind:'section',text:caption[1]}
  const bracket=t.match(/^\[([^\]]+)\]\s*(.*)$/)
  if (bracket && /^riff\s*\d+\b/i.test(bracket[1]) && bracket[2]) {
    const riff=chordLine(line)
    if (riff) return {kind:'chords',text:line,marks:riff}
    if (bracket[2]===')') return {kind:'section',text:bracket[1]}
  }
  if (bracket && !chord(bracket[1])) return {kind:'section',text:bracket[1],rest:bracket[2]}
  const inline=inlineLine(line)
  if (inline) return inline
  const intro=t.match(/^(intro|final|riff|solo)\s*\(([^)]+)\)$/i)
  if (intro && chordLine(intro[2])) return {kind:'section',text:intro[1],rest:intro[2]}
  if (/^(?:Nota|Observação|Repete .{1,50})\s*:/i.test(t)) return {kind:'note',text:t}
  const withChords=t.match(/^(solo|intro|refrão|final)\s+(.+)$/i)
  if (withChords && chordLine(withChords[2])) return {kind:'section',text:withChords[1],rest:withChords[2]}
  const colon=t.indexOf(':')
  if (colon>=0 && colon<80 && sectionRE.test(t.slice(0,colon))) {
    return {kind:'section',text:t.slice(0,colon),rest:t.slice(colon+1).trim()}
  }
  const repeat=line.match(/(\s+\(([A-G][^()]+)\)\s*(?:\d+[x×]|[x×]\d+))\s*$/i)
  if (repeat && chordLine(repeat[2])) {
    const prefix=line.slice(0,repeat.index)
    const earlier=chordLine(prefix)
    if (earlier) return {kind:'chords',text:prefix.trimEnd(),marks:earlier,after:repeat[1].trim()}
  }
  const aside=line.match(/\s*(?:\*+|\((?:\d+(?:st|nd|rd|th) fret|\d+[ªºa]?\s*casa|played (?:once|twice)|let ring|distortion|brass|x\d+|\d+x)\))\s*$/i)
  if (aside) {
    const prefix=line.slice(0,aside.index)
    const notes=chordLine(prefix)
    if (notes) {
      const note=aside[0].trim()
      if (/(?:x\d+|\d+x)/i.test(note) && !/\S\s{4,}\S/.test(prefix)) return {kind:'harmony',text:t}
      return {kind:'chords',text:prefix,marks:notes,instruction:note}
    }
  }
  const marks=chordLine(line)
  if (marks) return {kind:'chords',text:line.trimEnd(),marks}
  if (/^\([\p{L}¿¡'’].+\)/u.test(t) && (t.match(/\p{L}{2,}/gu)||[]).length>=3 &&
      !/^\((?:tocar|toque|repete|repetir|intro|riff|coro|solo|abaf|palhet|repeat|play|guitarra|guitar|primeir|segund|terceir|base|fade|sem |volta|deix|x\d|passagem|ponte|instrumental)/i.test(t)) {
    return {kind:'line',text:line.trimEnd()}
  }
  if (/^(?:\(|\*|#|PM\b|P\.M\.|[0-9]+[ªº]?\s+(?:vez|parte)|\d+x$|(?:parte|part) \d+ (de|of) \d+|[A-G][\w#/+()-]*\s*[:=]\s*[x0-9])/i.test(t)) {
    return {kind:'note',text:t}
  }
  if (sectionRE.test(t) && !/^solo\s+(?!\d|de\b|final\b|guitarra\b|[–—-])/i.test(t) &&
      t.length<42 && !/[.,!?…]/.test(t) &&
      (t.split(/\s+/).length<=2 || /^(?:[1-9]|parte |part |tab |riff |solo |intro |guitarra |ponte )/i.test(t))) return {kind:'section',text:t}
  return {kind:'line',text:line.trimEnd()}
}
function classifyRows(text,meta,song) {
  const raw=text.split('\n').flatMap((line,i)=>i>20?[line]:
    line.split(/(?<=\S)(?=(?:Composição de|Afinação|Capotraste|Tom):\s)/i))
  const rows=[]
  let body=false,inTab=false
  for (let i=0;i<raw.length;i++) {
    const line=expandTabs(raw[i]),trim=line.trim()
    if (trim==='[' && /^(?:Intro|Refrão|Solo|Verse)\]$/i.test(raw[i+1]?.trim())) {
      rows.push({kind:'section',text:raw[++i].trim().slice(0,-1)})
      body=true
      continue
    }
    if (/^\{(?:sot|start_of_tab)(?:[:}])/i.test(trim)) inTab=true
    else if (/^\{(?:eot|end_of_tab)\}/i.test(trim)) inTab=false
    else if (inTab) { rows.push({kind:'tab',text:line});continue }
    const entry=metadata(trim) || (!body && /^ritmo\b.+\bbpm\b/i.test(trim)?['rhythm',trim]:null)
    if (entry && (!body || trim.startsWith('{') || ['source','version','print','writer'].includes(entry[0]))) {
      const [key,value]=entry
      const tempo=['rhythm','version'].includes(key) && value.match(/\b(\d{2,3}(?:[.,]\d+)?)\s*bpm\b/i)
      if (!meta.bpm && tempo) {
        const bpm=Number(tempo[1].replace(',','.'))
        if (bpm>=30 && bpm<=300) meta.bpm=bpm
      }
      if (body && meta[key]!==undefined && value!==meta[key]) rows.push({kind:'note',text:trim})
      else meta[key]=value
      continue
    }
    if (!body && trim && song) {
      const key=normalize(trim.replace(/\s*\((?:part\.?|feat\.?)\s+[^)]+\)$/i,''))
      if (song.id==='167' && key==='talkin blues') continue
      const subtitle=trim.match(/\(([^)]+)\)$/)?.[1]
      if (subtitle && normalize(subtitle)===normalize(song.t)) continue
      if ([song.a,song.a?.replace(/ & (?:The Wailers|David Bowie|Ben Harper)$/i,''),song.t,song.t?.replace('40oz.','40 Oz'),song.t?.replace(/\s*\(.+\)$/,''),song.t?.replace('Dez Mil','10 Mil'),song.a+' - '+song.t,song.t+' - '+song.a,
        song.t+song.a,song.a+song.t].some(v=>v&&normalize(v)===key)) continue
    }
    if (body && trim==='Tom' && meta.key && raw.length-i<15 &&
        raw.slice(i+1).join(' ').trim()===meta.key) break
    if (/^[↓↑↘↗▲▼ ]+$/.test(trim) && /^\s*1\s+2\s+3(?:\s+4)?\s*$/.test(raw[i+1])) {
      rows.push({kind:'diagram',text:line.trimEnd()+'\n'+expandTabs(raw[++i]).trimEnd()})
      continue
    }
    const row=classify(line)
    if (song?.id==='105' && !trim && rows.at(-1)?.text.trim().replace(/\s+/g,' ')==='Em Am7' &&
        /^London calling\b/i.test(raw[i+1]?.trim())) continue
    if (['section','chords','pair','tab','harmony'].includes(row.kind)) body=true
    rows.push(row)
    if (row.rest) {
      const tail=classify(row.rest)
      rows.push(tail.kind==='chords'?{kind:'harmony',text:tail.text}:tail)
    }
  }
  return rows
}
export function parseChart(input,song) {
  const text=cleanChart(input)
  const meta={},lines=[],warnings=[]
  const rows=classifyRows(text,meta,song)
  let pairs=0,tail=0,tabLines=0,changes=0
  for (let i=0;i<rows.length;i++) {
    let row=rows[i]
    const after=row.after
    const instruction=row.instruction
    const next=rows[i+1]
    if (row.kind==='space' && (!lines.length || lines.at(-1).kind==='space')) continue
    if (row.kind==='diagram' || (row.kind==='chords' && next?.kind==='diagram')) {
      const block=[row.text]
      while (rows[i+1]?.kind==='diagram') block.push(rows[++i].text)
      row={kind:'diagram',text:block.join('\n')}
    }
    if (row.kind==='tab') {
      const block=[row.text]
      if (/^E\s*\|/i.test(row.text.trim())) {
        // Algumas quebras de página cortam a mesma grade em três pedaços.
        // Só juntar as seis cordas rotuladas, nunca as de uma tab de baixo.
        const group=[row.text]
        let last=i
        while (group.length<6 && last<i+7 && rows[last+1]) {
          const part=rows[++last]
          if (part.kind==='space') continue
          if (part.kind!=='tab' || part.text.trim()[0]?.toUpperCase()!=='EBGDAE'[group.length]) break
          group.push(part.text)
        }
        if (group.length===6 && (group.every(t=>t.length===group[0].length) || group.every(t=>t.length<=12))) {
          block.push(...group.slice(1))
          i=last
        }
      }
      while (rows[i+1]?.kind==='tab') {
        if ((block.length===6 || block.length===5 && block.every(t=>!/\d/.test(t))) &&
          /^[Ee]\s*\|/.test(rows[i+1].text.trim()) &&
          (block.length===6 || /^B\s*\|/i.test(rows[i+2]?.text?.trim()||''))) break
        block.push(rows[++i].text)
      }
      // Alguns TXT de impressão separam apenas a última corda por uma
      // linha vazia. A ordem dos rótulos e dos ataques é sempre preservada.
      if (block.length===5 && rows[i+1]?.kind==='space' && rows[i+2]?.kind==='tab' && rows[i+3]?.kind!=='tab') {
        i+=2
        block.push(rows[i].text)
      }
      tabLines+=block.length
      row={kind:'tab',text:block.join('\n'),strings:block.length}
      if (block.length===6 && block.map(t=>t.trim()[0]?.toUpperCase()).join('')==='BGDAEE') {
        row.warning='A fonte repete a corda E nas duas últimas linhas. Confira a ordem antes de tocar.'
        if (!warnings.includes(row.warning)) warnings.push(row.warning)
      }
      if (block.length===6 && ['EAGDAE','EGBDAE'].includes(block.map(t=>t.trim()[0]?.toUpperCase()).join(''))) {
        row.warning='A ordem das cordas na fonte é incomum. Confira os rótulos antes de tocar.'
        if (!warnings.includes(row.warning)) warnings.push(row.warning)
      }
      if (block.length<6 && block.every(t=>/^\s*(?:[EeBb]\|)?[-| ]+$/.test(t))) row.silent=true
    }
    if (row.kind==='chords') {
      const hasCount=row.marks.some(m=>m.annotation && /\d+x/i.test(m.chord))
      const oneBar=row.marks.length===2 && /^\s*\S+\s+\|\s+\S+\s*$/.test(row.text)
      if (next?.kind==='line' && /\p{L}/u.test(next.text) && (oneBar || hasCount || !/[|×]|(?:\d+\s*x)/i.test(row.text))) {
        row={kind:'pair',text:next.text,marks:row.marks}
        i++
      } else row={kind:'harmony',text:row.text.trim()}
    }
    if (row.kind==='pair') {
      pairs++
      changes+=row.marks.filter(m=>!m.annotation).length
      tail+=row.marks.filter(v=>v.col>=row.text.length).length
    }
    lines.push(row)
    if (instruction) lines.push({kind:'note',text:instruction})
    if (after) lines.push({kind:'harmony',text:after})
  }
  if (lines.at(-1)?.kind==='space') lines.pop()
  if (!pairs) warnings.push(tabLines?'Tablatura sem letra alinhada.':'Não encontrei acordes alinhados à letra.')
  if (pairs>0 && pairs<3) warnings.push('Há poucas trocas cantadas. Pode ser um trecho.')
  if (/\[(?:[A-G][#b]?[\w()+/#-]*)\s*$/m.test(text)) warnings.push('Confira os colchetes incompletos.')
  return {text,meta,lines,pairs,changes,tail,tabLines,warnings}
}

export function tabSections(parsed) {
  const tabs=[]
  let section='',part=''
  for (const row of parsed.lines) {
    if (row.kind==='section') { section=row.text;part='' }
    if (row.kind==='note' && /(?:parte|part|riff|intro|solo)/i.test(row.text)) part=row.text
    const maybeBass=row.kind==='tab' && row.strings===4 &&
      row.text.split('\n').map(t=>t.trim()[0]?.toUpperCase()).join('')==='GDAE'
    if (row.kind==='tab' && !maybeBass && /[-|:]\s*[-\d\w]*\d/.test(row.text) &&
        !/\b(?:baixo|bass|ukulele|bateria|drums)\b/i.test(section)) {
      tabs.push({section,part,text:row.text,strings:row.strings,warning:row.warning})
    }
  }
  return tabs
}

// Uma sílaba nunca é deslocada para a palavra mais próxima. Em texto de duas
// linhas, colunas em branco pertencem à próxima sílaba. Uma troca depois da
// voz é um ataque independente. Quebras de tela ocorrem entre palavras.
export function pairHTML(row) {
  const marks=new Map()
  const tail=[]
  for (const mark of row.marks) {
    let at=mark.col
    while (at<row.text.length && /\s/.test(row.text[at])) at++
    if (at>=row.text.length) { tail.push(mark.chord);continue }
    marks.set(at,[...(marks.get(at)||[]),mark.chord])
  }
  const html=[]
  for (const word of row.text.matchAll(/\S+/g)) {
    const begin=word.index,end=begin+word[0].length
    let part=begin,syllables=''
    for (let j=begin+1;j<=end;j++) {
      if (j!==end && !marks.has(j)) continue
      const notes=marks.get(part)
      syllables+='<span class="syllable">'+(notes?'<b>'+esc(notes.join('  '))+'</b>':'')+esc(row.text.slice(part,j))+'</span>'
      part=j
    }
    html.push('<span class="lyricWord">'+syllables+'</span>')
  }
  if (tail.length) html.push('<span class="tail"><b>'+esc(tail.join('  '))+'</b></span>')
  return '<div class="paired" data-line>'+html.join(' ')+'</div>'
}

export function chartHTML(parsed) {
  return parsed.lines.map(row=>{
    const text=esc(row.text)
    switch (row.kind) {
      case 'pair':return pairHTML(row)
      case 'section':return '<h3 class="section">'+text+'</h3>'
      case 'space':return '<div class="break"></div>'
      case 'tab':return row.silent?'':(row.warning?'<p class="caution">'+esc(row.warning)+'</p>':'')+'<pre class="tab" data-line>'+text+'</pre>'
      case 'diagram':return '<pre class="diagram">'+text+'</pre>'
      case 'harmony':return '<div class="harmony" data-line>'+text.replace(/\S+/g,s=>chord(s)?'<b>'+s+'</b>':s)+'</div>'
      case 'note':return '<div class="notation">'+text+'</div>'
      default:return '<div class="line" data-line>'+text+'</div>'
    }
  }).join('')
}
export const alignedChart=text=>chartHTML(parseChart(text))
export const lyrics=alignedChart
function beginning(line,count=5) {
  const words=line.trim().replaceAll(':',',').split(/\s+/)
  return words.slice(0,count).join(' ')+(words.length>count?'…':'')
}
export function cuesFromChart(text) {
  return parseChart(text).lines.filter(row=>row.kind==='pair')
    .map(row=>beginning(row.text)+':'+row.marks.map(v=>v.chord).join(' ')).join('\n')
}
export function performanceCues(parsed) {
  const cues=[]
  let section='',instrumental=false
  for(const row of parsed.lines) {
    if (row.kind==='section') { section=row.text;instrumental=false;continue }
    if (row.kind==='tab' && !row.silent && !instrumental) {
      if (section) cues.push({label:section,notes:'Tab',kind:'tab'})
      instrumental=true
      section=''
    }
    if (row.kind!=='pair' && row.kind!=='harmony') continue
    const label=row.kind==='pair'?beginning(row.text,4):section||'Instrumental'
    const notes=row.kind==='pair'?row.marks.map(v=>v.chord).join(' '):row.text.trim().replace(/\s+/g,' ')
    const last=cues.at(-1)
    if (!section && last?.notes===notes && last.kind===row.kind) {
      last.repeat++
      last.lastLabel=label
    } else cues.push({label,notes,kind:row.kind,repeat:1,section:row.kind==='pair'?section:''})
    section=''
  }
  return cues.map(c=>[c.section,c.label].filter(Boolean).join(' · ').replaceAll(':',',')+':'+c.notes+(c.repeat>1?' ×'+c.repeat:'')).join('\n')
}

// Títulos públicos podem omitir participações ou subtítulos. Só aceite a
// variação do nome do arquivo com o ID e a fonte exata da mesma ficha.
function directoryLabel(song,label,source) {
  if (!song.directory || !source || source!==song.url) return false
  const words=value=>normalize(value).replace(/\bdez\b/g,'10').replace(/(\d)(?=[a-z])/g,'$1 ')
  const text=words(label)+' ',artist=words(song.a)+' '
  if (!text.startsWith(artist)) return false
  const subtitle=song.t.match(/\(([^()]+)\)\s*$/)
  const titles=subtitle?[song.t,song.t.slice(0,subtitle.index),subtitle[1]]:[song.t]
  const rest=' '+text.slice(artist.length)
  return titles.some(t=>words(t) && rest.includes(' '+words(t)+' '))
}

export function matchFile(name,raw,songs) {
  const stem=name.normalize('NFC').replace(/\.(?:txt|cho|chopro|chordpro|crd|pro|chord)$/i,'')
  const id=stem.match(/^0*(\d{1,3})(?:\s*[-_. ]|$)/)?.[1]
  const parsed=parseChart(raw)
  const label=normalize(stem.replace(/^0*\d{1,3}[-_. ]*/,''))
  const title=normalize(parsed.meta.title),artist=normalize(parsed.meta.artist)
  const matches=(s)=>[s.t,s.a+' '+s.t,s.t+' '+s.a].map(normalize).includes(label)
  const byName=songs.filter(matches)
  const byMeta=title?songs.filter(s=>normalize(s.t)===title && (!artist||normalize(s.a)===artist)):[]
  const byId=id?songs.find(s=>s.id===id):null
  const selected=byId || (byMeta.length===1?byMeta[0]:byName.length===1?byName[0]:null)
  const conflict=(id && !byId) || (selected && (
    (byName.length && !byName.includes(selected)) ||
    (title && !byMeta.includes(selected)) ||
    (artist && normalize(selected.a)!==artist) ||
    (byId && label && !matches(byId) && !directoryLabel(byId,label,parsed.meta.source) &&
      ![normalize(byId.t.replace(/\(.*$/,'')),normalize(byId.a+' '+byId.t.replace(/\(.*$/,''))].includes(label))
  ))
  return {song:conflict?null:selected,parsed:selected&&!conflict?parseChart(raw,selected):parsed,
    reason:conflict?'ID, título ou artista divergente.':!selected?'Identifique a música.':''}
}

// Evita que uma quebra horizontal separe as cordas de um mesmo ataque.
// Cada quebra usa uma coluna comum, entre células. Se o TXT não permite
// distinguir os rótulos das cordas, preserva a grade original.
export function wrapTab(text,columns) {
  const strings=text.split('\n')
  if (strings.length<2 || strings.length>7 || columns<15) return text
  const unnamed=strings.every(line=>/^\s*[\d-][-0-9^hxpb~\\/]{3,}/.test(line))
  const starts=strings.map(line=>unnamed?'':line.match(/^\s*(?:[A-Ga-g][b#♭♯]?|[1-7])?\s*(?:-?\||::?|\)|(?=-[-\d]))/u)?.[0])
  if (starts.some(s=>s==null || s.length!==starts[0].length)) return text
  const size=Math.floor(columns-starts[0].length)
  if (size<12) return text
  const bodies=strings.map((line,i)=>line.slice(starts[i].length))
  const width=Math.max(...bodies.map(s=>s.length))
  const chunks=[]
  let start=0
  while (start<width) {
    let end=Math.min(width,start+size)
    if (end<width) {
      const fits=(i,test)=>bodies.every(line=>line.length<=i || test(line.slice(i-1,i+1)))
      // Não separar números, ligados, slides ou bends. Em um trecho denso
      // sem quebra segura, permita só o excesso até a próxima coluna livre.
      let cut=end
      const safe=i=>fits(i,pair=>/[-. |]/.test(pair))
      while (cut>start && !safe(cut)) cut--
      if (cut===start) {
        cut=end+1
        while (cut<width && !safe(cut)) cut++
      } else {
        for (let j=cut;j>=Math.max(start+1,cut-5);j--) {
          if (fits(j,pair=>pair[0]==='|')) { cut=j;break }
        }
      }
      end=cut
    }
    chunks.push(bodies.map((line,i)=>starts[i]+line.slice(start,end)).join('\n'))
    start=end
  }
  return chunks.join('\n\n')
}
