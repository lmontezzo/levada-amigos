import {esc} from './charts.js'
import {displayBpm} from './tempo.js'

// Cada grupo é uma batida. O espaço separa tempos, o traço deixa a mão
// passar sem ataque. Fonte de cada contagem em notes/impressao.csv pelo ID.
// Apenas os movimentos, sem HTML, imagens ou recursos do site externo.
const patterns={
  7:[164,['Primeira parte','-u -u -u -u'],['Refrão · primeira metade','d- d- du du'],['Refrão · segunda metade','-u d- du du']],
  9:[74,'mU mU mU mU'],
  10:[71,'d--- d--u -ud- dudu'],
  13:[83,'d- du -u d-'],
  19:[70,'d--- d--u -ud- dudu'],
  20:[90,'d--- m-du -ud- mud-'],
  22:[173,'d- d- du du'],
  23:[112,'d- du -u du'],
  24:[93,'d- du -u du'],
  25:[178,'d- du -u du'],
  31:[137,'b- a- du du d- mu -u du'],
  34:[137,'d- du -u d-'],
  36:[64,'d-d- d--u -ud- dudu'],
  41:[141,'d--u mMd- --du d-mM'],
  50:[128,['Primeira parte','d- pp pp pp'],['Pré-refrão','d- du du du'],['Refrão','dd dd dd dd']],
  60:[65,'b-du mMdu b-du mMdu'],
  67:[74,'-d -d -d -d'],
  71:[120,'b- du b- d-'],
  90:[170,['Primeira parte','dd Dd dD dd'],['Segunda parte','d- d- du du -u d- du du']],
  93:[102,'d-d- dudu -ud- dudu'],
  104:[113,['Intro','-d dd dd dd d- -- -- --'],['Primeira parte','-d dd dd dd dM mM mM mM'],['Refrão','d-du -udu d-du -udu']],
  115:[120,['Base','du du -u du'],['Terceira parte','d- du -u du']],
  140:[61,'d-b- dubB d-b- dud-'],
  144:[90,'d--u mMmu -ud- dudu'],
  153:[68,'d--- d-du dud- dudu']
}
const strokes={
  d:['↓'],u:['↑'],'-':['·'],
  D:['↓','>','Acento'],U:['↑','>','Acento'],
  m:['↓','½','Meio abafada'],M:['↑','½','Meio abafada'],
  b:['↓','B','Bordões'],B:['↑','B','Bordões'],
  a:['↓','A','Cordas agudas'],p:['↓','PM','Abafar com a palma']
}
export function rhythmFor(id) {
  if (!Object.hasOwn(patterns,id)) return null
  const [bpm,...rows]=patterns[id]
  const sections=rows.map(entry=>{
    const [name,pattern]=Array.isArray(entry)?entry:['Base',entry]
    const beats=pattern.split(' ')
    const division=beats[0].length
    return {name,beats,division,steps:beats.join('')}
  })
  return {bpm,sections}
}

export function strokeIndex(part,elapsed,bpm) {
  return Math.floor(Math.max(0,elapsed)*bpm*part.division/60000)%part.steps.length
}

export function beatGrid(part) {
  const legend=new Map()
  const beats=part.beats.map((beat,i)=>{
    const counts=part.division===2?[i+1,'+']:[i+1,'e','+','a']
    return '<div class="beatGroup">'+[...beat].map((symbol,k)=>{
      const [direction,technique='',detail='']=strokes[symbol]
      if (technique) legend.set(technique,detail)
      const movement=direction==='↑'?'para cima':direction==='↓'?'para baixo':'sem ataque'
      const label='Tempo '+(i+1)+', posição '+(k+1)+', '+movement+(detail?', '+detail.toLowerCase():'')
      return `<span class="stroke" role="img" aria-label="${esc(label)}"><small>${counts[k]}</small>
        <b class="${direction==='↑'?'up':direction==='↓'?'down':'rest'}">${direction}</b><i>${esc(technique)}</i></span>`
    }).join('')+'</div>'
  })
  const extras=[...legend].map(([sign,title])=>'<span><b>'+esc(sign)+'</b> '+esc(title)+'</span>').join('')
  return '<div class="beatGrid '+(part.division===4?'fine':'')+'">'+beats.join('')+'</div>'+
    '<div class="beatKey"><span><b>↓</b> Para baixo</span><span><b>↑</b> Para cima</span>'+
    (part.steps.includes('-')?'<span><b>·</b> Sem ataque</span>':'')+extras+'</div>'
}

// O treino tem relógio próprio. Nunca muda o andamento salvo para a rolagem.
export function practice(modal,rhythm,customBpm,source) {
  const {bpm,sections}=rhythm
  const selectSection=sections.length===1?'':
    '<select aria-label="Parte da música" id="rhythmSection">'+sections.map((s,i)=>
      '<option value="'+i+'">'+esc(s.name)+'</option>').join('')+'</select>'
  const tempos=[[bpm,'Da cifra']]
  if (customBpm && customBpm!==bpm) tempos.unshift([customBpm,'Meu BPM'])
  tempos.push([bpm*.75,'75%'],[bpm/2,'50%'])
  const root=modal.querySelector('.practice')
  root.innerHTML=selectSection+'<div class="practiceTools"><button type="button" class="primary">Treinar</button>'+
    '<select aria-label="Andamento do treino">'+tempos.map(([value,name])=>
      '<option value="'+value+'">'+name+' · '+displayBpm(value)+' bpm</option>').join('')+
    '</select></div><div class="beatPanel"></div><p>Conte os números no pulso. Divida cada tempo em partes iguais e siga as setas.</p>'+
    '<small>Batida da edição de impressão · '+displayBpm(bpm)+' bpm</small>'+source
  const select=root.querySelector('#rhythmSection'),tempo=root.querySelector('.practiceTools select')
  const button=root.querySelector('button'),panel=root.querySelector('.beatPanel')
  let part,cells,started,frame,active
  const stop=()=>{
    cancelAnimationFrame(frame)
    frame=null
    active?.classList.remove('playing')
    active=null
    button.textContent='Treinar'
  }
  function choose() {
    stop()
    part=sections[Number(select?.value||0)]
    panel.innerHTML=beatGrid(part)
    cells=panel.querySelectorAll('.stroke')
  }
  function tick(now) {
    if (!modal.open || !root.isConnected || document.hidden) return stop()
    const cell=cells[strokeIndex(part,now-started,Number(tempo.value))]
    if (cell!==active) {
      active?.classList.remove('playing')
      cell.classList.add('playing')
      active=cell
    }
    frame=requestAnimationFrame(tick)
  }
  function play() {
    started=performance.now()
    button.textContent='Parar'
    tick(started)
  }
  button.onclick=()=>frame==null?play():stop()
  tempo.onchange=()=>{if (frame!=null) {stop();play()}}
  if (select) select.onchange=()=>{const running=frame!=null;choose();if(running)play()}
  const hide=()=>{if (document.hidden)stop()}
  document.addEventListener('visibilitychange',hide)
  window.addEventListener('pagehide',stop)
  modal.addEventListener('close',()=>{
    stop()
    document.removeEventListener('visibilitychange',hide)
    window.removeEventListener('pagehide',stop)
  },{once:true})
  choose()
}
