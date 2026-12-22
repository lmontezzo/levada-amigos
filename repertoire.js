import {chord,chartHTML,parseChart,performanceCues,tabSections,esc,normalize} from './charts.js'
import {safeLink,fields,own,userId} from './model.js'
import {chordGroups} from './diagrams.js'
import {rhythmFor} from './rhythm.js'

export const tabs={cola:'Cola',arranjo:'Arranjo',cifra:'Cifra',guitarra:'Guitarra'}
export const checks=['Cola e viradas','Letra com acordes','Tab de guitarra','Toquei esta versão']
export const fieldNames={a:'Artista',t:'Título',q:'Cola',chart:'Cifra',arr:'Arranjo',n:'Observações',guitar:'Tab',key:'Tom',tuning:'Afinação',edition:'Edição',
  shapes:'Desenhos',capo:'Capotraste',chartSource:'Fonte',fav:'Favorita',checked:'Aprovações',bpm:'BPM',countIn:'Contagem',
  beats:'Tempos por linha',rate:'Velocidade',scrollMode:'Rolagem',speed:'Velocidade',timings:'Marcações'}
const byTitle=(a,b)=>a.t.localeCompare(b.t,'pt-BR',{sensitivity:'base'})
export const alphabetical=(a,b)=>a.a.localeCompare(b.a,'pt-BR',{sensitivity:'base'})||byTitle(a,b)
const cc='https://www.cifraclub.com.br/'
const specials={'81':'sublime/40-oz-to-freedom/','84':'sublime/saw-red/','137':'david-bowie/starman/'}
export function printUrl(s) {
  const source=specials[s.id]?cc+specials[s.id]:s.url
  if (!source?.startsWith(cc) || !/^https:\/\/www\.cifraclub\.com\.br\/[^/?#]+\/[^/?#]+\/$/.test(source)) return ''
  return source+'imprimir.html'
}

export function buildCatalog(base,reviews) {
  const corrections=new Map(reviews.map(x=>[x.id,x]))
  return base.map(source=>{
    const review=corrections.get(source.id)
    const patch=review?.patch||{}
    const {g,tip,audit,q,l,...other}=patch
    const record={...source,...other,
      q:source.draft?(q??source.q):source.q,l:source.draft?(l??source.l):source.l,
      g:{...source.g,...g,...(tip?{tip}:{})},audit:{...source.audit,...audit},
      review,print:printUrl(source)}
    return record
  })
}
export function collection(catalog,data) {
  return catalog.concat(Object.entries(data.songs).filter(([id])=>userId(id)).map(([id,s])=>({
    id,a:s.a,t:s.t,draft:false,q:'',l:'',n:'',g:{},extra:true
  })))
}
export const personalized=(s,o={})=>!s.draft || fields.some(k=>own(o,k))
export function filtered(songs,data,{filter='artists',artist='',query=''}) {
  const term=normalize(query)
  return songs.filter(s=>(!term || normalize(s.t+' '+s.a).includes(term) || normalize(s.a+' '+s.t).includes(term)) &&
    (!artist || artist===s.a) && (filter!=='fav'||data.songs[s.id]?.fav) &&
    (filter!=='mine'||personalized(s,data.songs[s.id]))).sort(artist||term||filter==='songs'?byTitle:alphabetical)
}

const chartCache=new Map()
export function chartFor(s,raw) {
  if (!raw) return null
  const saved=chartCache.get(s.id)
  if (saved?.raw===raw) return saved.parsed
  const parsed=parseChart(raw,s)
  chartCache.set(s.id,{raw,parsed})
  return parsed
}
export function quickWithHints(song,edition) {
  if (!song.draft || !edition?.hints) return song.q
  return song.q.split('\n').map((row,i)=>{
    const name=edition.hints[i+1]
    const colon=row.indexOf(':')
    return name && colon>=0 ? name+row.slice(colon):row
  }).join('\n')
}
// Só as trocas já anotadas pelo músico. Sem inferir compassos nem repetições.
function chordMap(chart) {
  const parts=[]
  let section=''
  for (const row of chart.lines) {
    if (row.kind==='section') { section=row.text;continue }
    const line=row.kind==='harmony'?row.text.trim():row.kind==='pair'?
      row.marks.filter(m=>!m.annotation && chord(m.chord)).map(m=>m.chord).join(' '):''
    if (!line) continue
    if (section) parts.push('['+section+']')
    parts.push(line)
    section=''
  }
  return parts.join('\n')
}
export function viewSong(song,record={},edition,original=false) {
  const o=original && !song.extra?{}:record
  const choices=edition?.variants?.length?[{key:'principal',...edition},...edition.variants]:[]
  const selected=o.chart?null:choices.find(item=>item.key===o.edition) || choices[0] || edition
  const chart=chartFor(song,o.chart||selected?.text||song.clip||'')
  const tabEdition=chart && !chart.tabLines && !o.chart?choices.find(item=>item.key==='impresso'):null
  const otherChart=tabEdition?chartFor({id:song.id+'-tab',a:song.a,t:song.t},tabEdition.text):null
  const personalTab=!song.draft && /\|[-\d]/.test(song.l)?song.l:''
  const meta=chart?.meta||{}
  // Conserve as entradas geradas para quem importou uma cifra antes da atualização do Pages.
  const automatic=song.directory || (song.shared && o.chart)
  const autoCues=!!(automatic && chart?.pairs && !own(o,'q'))
  const autoMap=!!(automatic && chart && !own(o,'arr'))
  const printBpm=!o.chart && selected?.text && meta.source===song.url && rhythmFor(song.id)?.bpm
  return {
    ...song,print:song.print || printUrl({url:chart?.meta.source}) || printUrl({url:chart?.meta.print?.replace(/imprimir\.html$/,'')}),
    q:autoCues?performanceCues(chart):o.q??quickWithHints(song,edition),n:o.n??song.n,autoCues,autoMap,
    hasHints:!!(song.draft && !own(o,'q') && edition?.hints),
    chart,alternateTab:otherChart?.tabLines?otherChart:null,arr:autoMap?chordMap(chart):o.arr??(song.draft?song.l:''),
    guitar:o.guitar??personalTab,personalTab,
    source:o.chartSource||chart?.meta.source||song.url,
    chartKind:o.chart?'local':edition?.text?'edition':song.clip?'excerpt':'none',
    notice:selected?.notice,guide:selected?.guide,partial:!!selected?.partial,
    editionLabel:selected?.label,editionKey:selected?.key||'principal',choices,
    hold:song.hold && !o.q,
    edited:fields.some(k=>own(record,k)),
    original,record:o,meta:printBpm && !meta.bpm?{...meta,bpm:printBpm}:meta
  }
}
export function inventory(s,o={},edition) {
  const v=viewSong(s,o,edition)
  const chart=v.chart
  const excerpt=v.partial || v.chartKind==='excerpt' || (chart && chart.pairs>0 && chart.pairs<3)
  const hasCues=!v.hold && v.q.trim().length>0 && v.q.split(/\s|:/).some(chord)
  const hasChart=!!chart?.pairs && !excerpt
  const localTabs=!!v.guitar?.split('\n').some(line=>/^\s*(?:[a-gA-G]\s*)?\|[-\dx]/.test(line)) || !!(chart && tabSections(v.alternateTab||chart).length)
  const hasGuitarLink=!!(s.review?.guitar || s.g.tab || s.g.inline || s.g.other || s.g.extra || s.g.variant || s.g.lesson || s.g.solo)
  const ready=[hasCues,hasChart,localTabs,true]
  const gaps=[]
  if (!hasCues) gaps.push('Cola')
  if (!hasChart) gaps.push(excerpt?'Cifra parcial':'Cifra alinhada')
  if (!localTabs) gaps.push('Tab local')
  if (!hasGuitarLink) gaps.push('Fonte de guitarra')
  if (!(o.bpm||chart?.meta.bpm||s.review?.bpm)) gaps.push('Andamento')
  if (s.hold || s.review?.level!=='comparada') gaps.push('Revisão musical')
  return {
    id:s.id,hasCues,hasChart,localTabs,hasGuitarLink,ready,gaps,
    chart:hasChart?'Alinhada':excerpt?'Parcial':chart?'Sem alinhamento':'Ausente',
    source:!!safeLink(v.source),level:s.review?.level||'sem revisão',
    compared:s.review?.level==='comparada',notes:s.review?.gaps||[],
    approvals:ready.map((yes,i)=>yes&&o.checked?.[i]===true),
    pairs:chart?.pairs||0,changes:chart?.changes||0,
    tabLines:v.alternateTab?.tabLines||chart?.tabLines||0
  }
}

export function link(url,label,css='') {
  const safe=safeLink(url)
  return safe?`<a class="${css}" href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:''
}
export function action(name,label,css='') {
  return `<button type="button" class="${css}" data-act="${esc(name)}">${esc(label)}</button>`
}
export function references(s) {
  const site=s.source?.includes('ultimate-guitar.com')?'Ultimate Guitar':
    s.shared && s.chartKind==='edition' && s.source?.startsWith(cc)?'Cifra Club':'Abrir cifra'
  return '<div class="references">'+[
    link(s.source,site),
    s.guide && s.guide!==s.source?link(s.guide,'Guia de acordes'):'',
    s.url!==s.source?link(s.url,'Outra versão'):'',
    s.g.ly!==s.source?link(s.g.ly,'Ver letra'):'',
    s.chart && !s.chart.pairs && s.g.second?link(s.g.second[1],'Cifra com voz'):'',
    link(s.print,'Imprimir no Cifra Club','print')
  ].join('')+'</div>'
}

export function quickHTML(q) {
  return q.split(/\r?\n/).filter(row=>row.trim()).map(row=>{
    const i=row.indexOf(':')
    const label=i>=0?row.slice(0,i).trim():''
    const notes=row.slice(i+1).trim().split(/\s+/)
    const items=notes.map(t=>chord(t)?'<b>'+esc(t)+'</b>':
      /^[×/|→]|^\d+x$/.test(t)?'<i>'+esc(t)+'</i>':'<span>'+esc(t)+'</span>')
    return '<div class="part" data-line>'+(label?'<span class="cue">'+esc(label)+'</span>':'')+
      '<div class="chords">'+items.join(' ')+'</div></div>'
  }).join('')
}
function chartSetup(v) {
  const {key,capo,tuning}=v.meta
  const entries=[key?'Tom '+key:'',capo?'Capo '+capo:'',tuning].filter(Boolean)
  const beats=rhythmFor(v.id)?action('rhythm','Batida','plain beatLink'):''
  return entries.length||beats?'<div class="gear">'+entries.map(x=>'<span>'+esc(x)+'</span>').join('')+beats+'</div>':''
}
export function setupHTML(song) {
  const values={...song.review,...song.record}
  const entries=[['key','Tom da gravação'],['shapes','Desenhos'],['capo','Capotraste'],['tuning','Afinação']]
    .filter(([field])=>values[field])
  return entries.length?'<dl class="setup">'+entries.map(([field,label])=>'<div><dt>'+label+'</dt><dd>'+esc(values[field])+'</dd></div>').join('')+'</dl>':''
}
function guitarHTML(s) {
  const g=s.g
  const pieces=s.chart?tabSections(s.alternateTab||s.chart):[]
  const seen=new Set()
  const card=(name,pair)=>{
    const url=safeLink(pair?.[1])
    if (!url || seen.has(url)) return ''
    seen.add(url)
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><b>${esc(name)}</b><small>${esc(pair[0])}</small></a>`
  }
  const refs=[
    card('Acompanhamento',s.review?.guitar?.slice().reverse()),card(g.kind||'Guitarra',g.extra),
    card('Tab interativa',g.tab),card('Outra pista',g.alt),card('Tab adicional',g.other),
    card('Outra versão',g.variant),g.inline?card('Cifra com tab',[s.t,s.url]):'',
    card('Solo',g.solo),card('Aula ou demonstração',g.lesson),
    card(g.live?'Gravação ao vivo ou acústica':'Gravação',g.rec),
    card('Outra cifra',g.second),g.book?card('Livro de tablaturas',['Edição paga',g.book]):''
  ].join('')
  const showTab=s.guitar?'<h3 class="section">'+(s.record.guitar?'Minha tab':'Tab da minha ficha')+'</h3><pre class="tab" data-line>'+esc(s.guitar)+'</pre>':''
  let previous=''
  const content=pieces.map(p=>{
    const section=p.section||'Trecho da cifra'
    const head=previous===section?'':'<h3 class="section">'+esc(section)+'</h3>'
    previous=section
    return head+(p.part?'<div class="notation">'+esc(p.part)+'</div>':'')+
      (p.warning?'<p class="caution">'+esc(p.warning)+'</p>':'')+'<pre class="tab" data-line>'+esc(p.text)+'</pre>'
  }).join('')
  const lead=g.tip||s.review?.note
  const shapes=chordGroups(s).some(group=>group.length)?action('diagrams','Desenhos dos acordes','plain diagrams'):''
  const rhythm=rhythmFor(s.id)?action('rhythm','Batida','plain beatLink'):''
  return '<section class="guitar">'+(shapes||rhythm?'<div class="guitarTools">'+shapes+rhythm+'</div>':'')+
    (lead?'<p class="tip">'+esc(lead)+'</p>':'')+
    (showTab||content?'':'<p class="hint">Ainda não há tablatura local nesta versão.</p>')+
    showTab+(s.alternateTab?'<h3 class="section">Tab da versão recebida</h3><p class="caution">A cifra escolhida usa outro arranjo.</p>'+chartSetup(s.alternateTab):'')+
    content+'<div data-end class="supplement">'+action('mytab',s.guitar?'Editar minha tab':'Minha tab','soft')+
    (refs?'<h3>Referências de guitarra e gravação</h3><div class="sourceList">'+refs+'</div>':'')+
    references(s)+'</div></section>'
}
function sharedChart(s) {
  const print=s.print?link(s.print,'Imprimir no Cifra Club','print'):''
  const site={'www.cifraclub.com.br':'Cifra Club','www.cifraclub.com':'Cifra Club','tabs.ultimate-guitar.com':'Ultimate Guitar',
    'guitartuna.com':'GuitarTuna','www.gitagram.com':'Gitagram','www.songsterr.com':'Songsterr'}
  const label=site[new URL(s.source).hostname]
  const online='<div class="actions left">'+link(s.source,label?'Ver no '+label:'Abrir cifra','primary')+print+'</div>'
  return '<div class="empty sharedChart"><h2>Letra com acordes</h2>'+online+
    '<div class="deviceChart"><h3>Ler no Levada</h3>'+
    '<p>Abra um TXT ou ChordPro para acompanhar as trocas e rolar no ritmo. Sua cifra fica só neste navegador.</p>'+
    '<div class="actions left">'+action('importChart','Colar ou abrir cifra','soft')+action('batch','Importar várias','plain')+'</div></div>'+
    (rhythmFor(s.id)?action('rhythm','Treinar batida','plain beatLink'):'')+
    (s.g.ly!==s.source?link(s.g.ly,'Ver letra'):'')+'</div>'
}
export function sheetHTML(s,mode,{fromChart=false,raw=false,localOnly=false}={}) {
  const withheld=s.hold && (mode==='cola'||mode==='arranjo')
  if (withheld) return '<div class="empty"><h2>Arranjo em revisão</h2><p>'+esc(s.audit?.note)+'</p>'+references(s)+'</div>'
  const refs='<div class="supplement" data-end>'+references(s)+'</div>'
  if (s.directory && ((mode==='cola' && !s.q) || (mode==='arranjo' && !s.arr && !s.q))) {
    const quick=mode==='cola'
    return '<div class="empty sharedChart"><h2>'+(quick?'Cola de acordes':'Arranjo para tocar')+'</h2>'+
      '<p>'+(quick?'Abra uma cifra para ver os acordes em cada entrada ou anote suas próprias viradas.':
        'Anote a ordem das partes, as repetições e o final. Você pode consultar a cifra na página de impressão.')+'</p>'+
      (s.chart && tabSections(s.chart).length?action('guitarra','Ver tablatura do arquivo','soft'):'')+
      '<div class="actions left">'+(quick?action('importChart','Colar ou abrir cifra','primary'):'')+
      action('edit',quick?'Escrever cola':'Criar arranjo',quick?'soft':'primary')+'</div>'+references(s)+'</div>'
  }
  if (mode==='guitarra') return guitarHTML(s)
  if (mode==='cifra') {
    const chart=s.chart
    if (!chart && localOnly && !s.extra) return sharedChart(s)
    if (!chart) return '<div class="empty"><h2>Letra com acordes</h2><p>Esta ficha ainda não tem uma cifra salva. Cole o texto ou abra um arquivo TXT ou ChordPro.</p>'+
      action('importChart','Colar cifra','primary')+references(s)+(s.arr?action('arranjo','Tocar pelo arranjo','soft'):'')+'</div>'
    const fragments=localOnly && s.chartKind==='edition' && !chart.pairs && chart.tabLines
    const status=fragments?'Tab com trechos de voz':s.partial?'Cifra parcial':s.chartKind==='excerpt'?'Trecho da sua ficha':
      chart.pairs?(s.chartKind==='local'?'Minha cifra':'Cifra do acervo'):'Texto sem letra alinhada'
    const versions=s.choices.length && s.chartKind!=='local'?'<div class="chooseEdition">'+
      action('chooseEdition',s.editionLabel||'Escolher cifra','plain')+'</div>':''
    return '<div class="chartHead"><span>'+status+'</span>'+link(s.print,'Impressão','print')+action('raw',raw?'Alinhar cifra':'Ver texto')+
      action('importChart','Colar cifra')+'</div>'+versions+
      (s.partial && s.notice?'<p class="caution">'+esc(s.notice)+'</p>':'')+
      (fragments?'<div class="chartHead">'+action('cola','Ver cola')+link(s.g.second?.[1],'Cifra com voz')+link(s.g.ly,'Letra')+'</div>':'')+
      chartSetup(s)+
      (raw?'<pre class="unformatted" data-line>'+esc(chart.text)+'</pre>':chartHTML(chart))+
      '<div data-end class="supplement">'+(s.notice && !s.partial?'<p>'+esc(s.notice)+'</p>':'')+
      (s.meta.writer?'<p>Composição de '+esc(s.meta.writer)+'</p>':'')+
      (s.meta.version?'<small>'+esc(s.meta.version)+'</small>':'')+
      references(s)+'</div>'
  }
  if (mode==='arranjo') {
    const label=s.record.arr?'Meu arranjo':s.autoMap && s.arr?'Acordes na ordem da cifra':s.summary?'Guia de trechos · principais trocas e viradas':s.short?'Versão reduzida para violão com final sugerido':
      s.draft?'Guia de acompanhamento · confirme a versão e o final':'Acompanhamento da minha cola'
    return '<div class="typeLabel">'+label+'</div>'+(s.autoMap?chartSetup(s):setupHTML(s))+
      (s.arr?chartHTML(parseChart(s.arr)):s.q?quickHTML(s.q):action('edit','Criar arranjo','primary'))+
      (s.review?.note?'<p class="tip">'+esc(s.review.note)+'</p>':'')+refs
  }
  const q=fromChart && s.chart?.pairs?performanceCues(s.chart):s.q
  return (s.autoCues?'<div class="chartHead cueSwitch"><span>Entradas da cifra</span>'+action('edit','Editar cola')+'</div>':
    s.chart?.pairs?'<div class="chartHead cueSwitch"><span>'+(fromChart?'Entradas da cifra':s.record.q||!s.draft?'Minha cola':s.hasHints?'Cola com entradas':'Guia de acordes')+
    '</span>'+action('cues',fromChart?'Voltar à cola':'Entradas da cifra')+'</div>':'')+
    (fromChart || s.autoCues?chartSetup(s):'')+
    (q.trim()?'<div class="progression">'+quickHTML(q)+'</div>':action('edit','Criar cola','primary'))+
    (s.n?'<p class="personalNote">'+esc(s.n)+'</p>':'')+
    (!fromChart && s.personalTab?action('guitarra','Ver riff da minha ficha','soft'):'')+refs
}
