import {esc,performanceCues,wrapTab} from './charts.js'
import {editRecord,same} from './model.js'
import {Library,Synchronizer,localOnly} from './storage.js'
import {buildCatalog,collection,viewSong,filtered,sheetHTML,tabs,action,alphabetical} from './repertoire.js'
import {Player,settings,clamp,displayBpm} from './tempo.js'
import {createDialogs} from './dialogs.js'
import {symbolsFrom} from './diagrams.js'
import {voicing} from './voicings.js'

const paths={backup:'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',new:'M5 12h14M12 5v14',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',heart:'M12 21 4 13C-3 5 7 0 12 7c5-7 15-2 8 6Z',edit:'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4',focus:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',back:'M15 5 8 12l7 7',more:'M9 5l7 7-7 7',note:'M9 17V5l11-2v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',grid:'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',lines:'M3 5h18M3 12h14M3 19h18',copy:'M9 8h12v13H9zM15 5V3H3v12h3',play:'M6 4l13 8-13 8z',pause:'M8 5v14m8-14v14',reset:'M3 10a9 9 0 1 1 1 7M3 4v6h6',check:'M4 12l5 5L20 6'}

Object.assign(paths,{
  share:'M12 15V2m-5 5 5-5 5 5M7 10H4v11h16V10h-3',
  inventory:'M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10',
  exit:'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6',
  settings:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4v6h4V4zM13 14v6h4v-6z',
  options:'M5 12h.1m6.9 0h.1m6.9 0h.1',
  minus:'M5 12h14',sync:'M7 18a5 5 0 1 1 0-10 6 6 0 0 1 11 2 4 4 0 1 1 0 8m-9-4 2 2 4-5',
  close:'m6 6 12 12M18 6 6 18',previous:'M15 5 8 12l7 7M4 5v14',next:'M9 5l7 7-7 7m11-14v14'
})
const $=selector=>document.querySelector(selector)
const icon=(name,fill=false)=>`<svg width="21" height="21" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="${name==='options'?4:1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
const button=(act,label,html=icon(act),css='',attrs='')=>
  `<button type="button" data-act="${esc(act)}" class="${css}" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${html}</button>`
const sheet=$('#sheet'),body=document.body,query=$('#query'),modal=$('dialog'),footer=$('footer')
const catalog=localOnly?base.map(s=>({...s,shared:true})):buildCatalog(base,[...review001,...review056,...review111])
const lib=new Library(base)
const filters={artists:'Artistas',songs:'Músicas',mine:'Minhas',fav:'Favoritas'}
let artist='',filter='artists',mode='cola',id='1',original=false,fromChart=false,raw=false
let editions={},sourceError='',timer,resizeFrame,stale=false,loadingEditions=false
let focus=false
function toast(message) {
  const el=modal.open?$('#dialogStatus'):$('#toast')
  if (!el) return
  el.hidden=false
  el.textContent=message
  clearTimeout(timer)
  timer=setTimeout(()=>{el.hidden=true},4200)
}
function problem(error) {
  console.error(error.name || 'Erro do aplicativo')
  const message=error.name==='QuotaExceededError'?'Sem espaço para salvar. Exporte seus ajustes.':
    error.message||'Não foi possível concluir a operação.'
  toast(message)
}
function songs() { return collection(catalog,lib.data) }
function current() { return songs().find(s=>s.id===id)||catalog[0] }
function record() { return lib.data.songs[id]||{} }
function currentView() { return viewSong(current(),record(),editions[id],original) }
function selected() { return filtered(songs(),lib.data,{artist,filter,query:query.value}) }
function syncStatus() {
  const offline=localOnly && $('#syncStatus').dataset.offline==='ready'?'Disponível offline · ':''
  const message=lib.warning || (!localOnly && lib.state.paused?'Sincronização pausada':offline+sync.status)
  $('#syncStatus').innerHTML=icon(sync.status==='Sincronizado'?'sync':'backup')+'<span>'+esc(message)+'</span>'
  $('#syncStatus').classList.toggle('attention',!!sync.pending || !!lib.warning)
  const label=$('#syncLabel')
  if (label) label.textContent=message
  const conflicts=$('[data-act=conflicts]')
  if (conflicts) conflicts.hidden=!sync.pending
  $('#notice').hidden=!lib.warning && !sync.pending && !sourceError
  $('#notice').textContent=lib.warning || (sync.pending?'Há edições divergentes. Abra Backup para combinar.':sourceError)
}
const sync=localOnly?{status:'Ajustes neste navegador'}:new Synchronizer(lib,syncStatus)
const colors=['#e6815c','#8cd0b5','#e8bf62','#b2aae4','#94c4e7','#eb99a7']
function list() {
  const items=selected(),artistMap=new Map()
  for(const s of items) {
    if (!artistMap.has(s.a)) artistMap.set(s.a,[])
    artistMap.get(s.a).push(s)
  }
  const byArtist=!artist && filter==='artists' && !query.value.trim()
  const active=current()
  const count=items.length+' música'+(items.length===1?'':'s')
  $('#resume').innerHTML=button('song-'+active.id,'Retomar '+active.t,
    '<span><small>Continuar tocando</small><b>'+esc(active.t)+'</b><span>'+esc(active.a)+'</span></span>'+icon('play',true),'cover')
  $('#filters').innerHTML=Object.entries(filters).map(([key,name])=>button('filter-'+key,name,name,
    key===filter?'on':'',`aria-pressed="${key===filter}"`)).join('')
  const heading=artist?button('filter-artists','Todos os artistas',icon('back')+esc(artist),'artistTitle'):
    '<div class="total">'+(byArtist?artistMap.size+' artistas · ':'')+count+'</div>'
  const html=byArtist?[...artistMap.entries()].map(([name,tracks],index)=>
    button('artist-'+tracks[0].id,name,`<i aria-hidden="true" class="disc" style="--color:${colors[index%colors.length]}"></i><span>${esc(name)}</span><small>${tracks.length}</small>`+icon('more'),
      'row'+(active.a===name?' selected':''))).join(''):
    items.map(s=>button('song-'+s.id,s.t,'<span>'+esc(s.t)+(artist?'':'<small>'+esc(s.a)+'</small>')+'</span>'+
      (lib.data.songs[s.id]?.fav?icon('heart',true):'')+icon('more'),'row'+(s.id===id?' selected':''))).join('')
  $('#list').innerHTML=heading+(html||'<p class="hint">'+(filter==='fav'?'Toque no coração de uma música para guardá-la aqui.':'Nenhuma música encontrada.')+'</p>')
  syncStatus()
}
function clearSearch() {
  query.value=''
  artist=''
  filter='artists'
}
function filteredList() {
  list()
  $('#list').scrollTop=0
}
query.oninput=()=>{artist='';filter='artists';filteredList()}

function playbackNotice(event,p) {
  const main=$('[data-act=play]')
  if (!main) return
  if (event==='fits') return toast('A música inteira já cabe na tela.')
  const label=p.playing?'Pausar':'Rolar'
  if (event!=='beat') {
    const count=event==='count'?Math.ceil(p.wait*p.opts.bpm/60000):null
    main.innerHTML=icon(p.playing?'pause':'play',!p.playing)+'<span>'+(count || label)+'</span>'
    main.setAttribute('aria-label',label)
    main.title=label
    body.classList.toggle('playing',p.playing)
  }
  if (event==='beat' || event==='reset' || event==='stop' || event==='end') {
    const counter=$('#beat')
    if (counter) counter.style.transform='scaleX('+(p.playing?(p.index+1)/Math.max(1,p.points.length-1):0)+')'
    const value=$('#tempoValue')
    if (value && p.opts?.method==='bpm') value.textContent=displayBpm(p.playing && p.activeBpm || p.opts.bpm)+' bpm'
  }
}
const player=new Player(sheet,playbackNotice)
function playOptions() {
  const v=currentView()
  const fromEdition=mode==='cifra' || fromChart || (mode==='guitarra' && !v.guitar && v.chart?.tabLines)
  const opts=settings(v,record(),mode,fromEdition?v.meta:{})
  if (fromChart) opts.marks=[]
  if (raw) return {...opts,method:'px',marks:[]}
  return opts
}
function drawFooter() {
  const opts=playOptions()
  const hasContent=!!sheet.querySelector('[data-line]')
  const bpm=opts.method==='bpm'
  footer.innerHTML='<i id="beat" aria-hidden="true"></i>'+
    button('prev','Música anterior',icon('previous'))+
    (hasContent?button('play',player.playing?'Pausar':'Rolar',icon(player.playing?'pause':'play',!player.playing)+
      '<span>'+(player.playing?'Pausar':'Rolar')+'</span>','primary')+button('reset','Voltar ao início',icon('reset')):'')+
    '<div class="tempoGroup">'+button('slower',bpm?'Diminuir BPM':'Mais devagar',icon('minus'))+
    button('tempo','Configurar andamento e rolagem','<b id="tempoValue">'+(bpm?displayBpm(opts.bpm)+' bpm':opts.speed+' px/s')+'</b>'+icon('settings'))+
    button('faster',bpm?'Aumentar BPM':'Mais rápido',icon('new'))+'</div>'+
    button('next','Próxima música',icon('next'))
}
function render({preserve=false}={}) {
  if (!preserve) player.stop()
  const song=currentView(),o=record(),fav=!!o.fav
  const previousTop=sheet.scrollTop
  const isDense=mode==='cola' && (fromChart || song.q.split('\n').length>=6)
  body.classList.toggle('dense',isDense)
  body.classList.toggle('focus',focus)
  body.dataset.mode=mode
  $('#top').innerHTML=button('back','Repertório',icon('back'))+
    '<div id="nowPlaying"><strong>'+esc(song.t)+'</strong><small>'+esc(song.a)+'</small></div>'+
    (localOnly && !song.extra?button('shareSong','Compartilhar link da música',icon('share')):button('review','Revisão da música',icon('check')))+
    button('fav',fav?'Remover das favoritas':'Favoritar',icon('heart',fav),fav?'gold':'',`aria-pressed="${fav}"`)+
    button('edit','Editar',icon('edit'))+
    button('options','Mais opções',icon('options'))+
    button('focus',focus?'Sair do foco':'Foco',icon(focus?'exit':'focus'))
  $('#hero').innerHTML='<strong>'+esc(song.a)+'</strong><h1>'+esc(song.t)+'</h1>'
  $('#bar').innerHTML='<nav aria-label="Partes da música">'+Object.entries(tabs).map(([tab,title])=>
    button(tab,title,title,mode===tab?'on':'',`aria-pressed="${mode===tab}"`)).join('')+'</nav>'+
    '<div class="tools">'+button('sm','Diminuir texto','A−')+button('lg','Aumentar texto','A+')+'</div>'
  sheet.dataset.song=id
  sheet.innerHTML=(song.edited && !song.extra && !song.directory?'<div class="versions">'+
    action('version',original?'Ver minha versão':'Ver referência','plain')+
    '<span>'+(original?'Referência':'Minha versão')+'</span></div>':'')+
    sheetHTML(song,mode,{fromChart,raw,localOnly})
  const seen=new Set()
  for (const el of sheet.querySelectorAll('.chords b,.paired b,.harmony b')) {
    const name=symbolsFrom(el.textContent).join(' ')
    if (!name || !name.split(' ').some(voicing)) continue
    el.dataset.diagram=name
    el.setAttribute('role','button')
    el.setAttribute('aria-label','Ver posição de '+name)
    el.tabIndex=seen.has(name)?-1:0
    seen.add(name)
  }
  sheet.scrollTop=preserve?previousTop:0
  drawFooter()
  fit()
  player.configure(playOptions(),preserve)
  document.title=song.t+' · '+song.a+' | Levada'
  syncStatus()
  stale=false
}
function fit() {
  if (!sheet.clientWidth) return
  const mobile=sheet.clientWidth<520
  const quick=mode==='cola'
  const size=record()[quick?'size':'font']
  const start=size || (quick?mobile?32:40:mobile?20:23)
  let z=clamp(start,14,66)
  sheet.style.fontSize=z+'px'
  sheet.classList.remove('columns','packed')
  if (quick && !size && !fromChart) {
    const end=sheet.querySelector('[data-end]')
    if (end) {
      const height=()=>end.getBoundingClientRect().top-sheet.getBoundingClientRect().top+sheet.scrollTop
      const largestThatFits=()=>{
        let low=mobile?17:19,high=z
        while (low<high) {
          const candidate=Math.ceil((low+high)/2)
          sheet.style.fontSize=candidate+'px'
          if (height()<=sheet.clientHeight-2) low=candidate
          else high=candidate-1
        }
        sheet.style.fontSize=low+'px'
        return height()<=sheet.clientHeight-2
      }
      const single=largestThatFits()
      if (!single && sheet.clientWidth>600 && sheet.clientHeight<440) {
        // Duas colunas só quando a última linha fica visível. A ordem de
        // execução continua de cima para baixo em cada coluna, sem saltos.
        sheet.classList.add('columns')
        if (!largestThatFits()) sheet.classList.remove('columns')
      }
      if (!single && !sheet.classList.contains('columns') && !fromChart) {
        const before=height()
        sheet.classList.add('packed')
        if (!largestThatFits() && height()>=before) sheet.classList.remove('packed')
      }
    }
  }
  for (const pre of sheet.querySelectorAll('pre.tab')) {
    pre.originalTab??=pre.textContent
    pre.textContent=pre.originalTab
    pre.style.fontSize=''
    pre.style.letterSpacing=''
    const max=pre.clientWidth
    if (pre.scrollWidth>max && !record().font) {
      const ratio=(max-6)/pre.scrollWidth
      pre.style.fontSize=Math.max(14,Math.floor(parseFloat(getComputedStyle(pre).fontSize)*ratio))+'px'
    }
    if (pre.scrollWidth>max) {
      const probe=document.createElement('span')
      probe.textContent='0000000000'
      pre.append(probe)
      const columns=Math.floor((max-2)*10/probe.getBoundingClientRect().width)
      probe.remove()
      pre.textContent=wrapTab(pre.originalTab,columns)
      if (pre.scrollWidth>max && pre.scrollWidth<max*1.10) {
        const count=Math.max(...pre.textContent.split('\n').map(s=>s.length))
        pre.style.letterSpacing=-(pre.scrollWidth-max+1)/count+'px'
      }
    }
    if (pre.scrollWidth>max) {
      pre.tabIndex=0
      pre.setAttribute('aria-label','Tablatura com rolagem horizontal')
    } else {
      pre.removeAttribute('tabindex')
      pre.removeAttribute('aria-label')
    }
  }
}
function layout() {
  cancelAnimationFrame(resizeFrame)
  resizeFrame=requestAnimationFrame(()=>{
    fit()
    if (sheet.clientWidth && player.opts) player.configure(playOptions(),true)
  })
}
function updateAddress(push=false) {
  const url=new URL(location.href)
  url.hash=''
  url.search=''
  url.searchParams.set('musica',id)
  url.searchParams.set('aba',mode)
  history[push?'pushState':'replaceState']({playing:true},'',url)
}
async function openSong(next,tab,remember=true) {
  const song=songs().find(s=>s.id===next)
  if (!song) return toast('Música indisponível.')
  const push=!body.classList.contains('play')
  player.stop()
  id=next
  mode=Object.hasOwn(tabs,tab)?tab:defaultMode(song)
  raw=fromChart=original=false
  body.classList.add('play')
  if (remember) updateAddress(push)
  query.blur()
  list()
  render()
  if (lib.writable && lib.data.last!==next) await lib.commit(s=>{s.data.last=next},{kind:'device'})
}
function defaultMode(song) {
  return song.directory && !lib.data.songs[song.id]?.q?'cifra':'cola'
}
function back() {
  player.stop()
  focus=false
  body.classList.remove('focus','play')
  list()
  document.title='Levada • Meu repertório'
  layout()
}
function choosePage(tab) {
  player.stop()
  mode=tab
  if (tab!=='cifra') raw=false
  if (tab!=='cola') fromChart=false
  if (body.classList.contains('play')) updateAddress()
  render()
}
function step(n) {
  let choices=selected()
  if (!choices.some(s=>s.id===id)) choices=songs().sort(alphabetical)
  if (choices.length<2) return toast('Só há uma música nesta seleção.')
  const index=choices.findIndex(s=>s.id===id)
  return openSong(choices[(index+choices.length+n)%choices.length].id)
}
function refreshAfterChange() {
  if (!songs().some(s=>s.id===id)) {
    id=lib.data.last
    if (body.classList.contains('play')) updateAddress()
  }
  list()
  if (!player.playing && !modal.open) render({preserve:true})
  else stale=true
}
async function refreshEditions() {
  if (localOnly || loadingEditions) return
  loadingEditions=true
  try {
    const next=await lib.fetchEditions()
    sourceError=''
    if (next) {
      editions=next
      refreshAfterChange()
    }
  } catch {
    if (!Object.keys(editions).length) sourceError='Acervo privado indisponível. Tente atualizar em Backup.'
  } finally { loadingEditions=false;syncStatus() }
}
async function saveRecord(patch,{content=false,expected,replace=false,device=false}={}) {
  const target=id
  await lib.commit(state=>{
    const prior=state.data.songs[target]||{}
    if (expected && Object.keys(patch).some(k=>!same(prior[k],expected[k]) && !same(prior[k],patch[k]))) {
      throw new Error('Outra aba alterou esta versão. Copie a edição e reabra a ficha antes de salvar.')
    }
    const updated=replace?patch:content?editRecord(prior,patch):{...prior,...patch}
    for(const k of Object.keys(updated)) if (updated[k]===undefined) delete updated[k]
    state.data.songs[target]=updated
  },{kind:device?'device':'local'})
}
async function adjustTempo(delta) {
  const opts=playOptions()
  const change=opts.method==='bpm'?{bpm:clamp(Math.round(opts.bpm+delta),30,300)}:{speed:clamp(opts.speed+delta,1,100)}
  await saveRecord(change)
  player.configure(playOptions(),true)
  drawFooter()
}
const dialogs=createDialogs({
  lib,sync,base,modal,player,toast,problem,songs,current,currentView,record,saveRecord,playOptions,openSong,render,localOnly,
  list,refreshEditions,syncStatus,clearSearch,choosePage,
  editions:()=>editions,artist:()=>artist,mode:()=>mode,raw:()=>raw,fromChart:()=>fromChart,
  resetView:()=>{original=fromChart=raw=false},
  afterRestore:()=>{
    original=fromChart=raw=false
    id=lib.data.last
    if (body.classList.contains('play')) updateAddress()
    list()
    render()
  }
})
async function share(songOnly) {
  if (!localOnly) return
  const source=songOnly?catalog.find(s=>s.id===id):null
  if (songOnly && !source) return toast('Esta música só existe neste navegador.')
  // Construa o link do zero, sem favoritos, campos editados ou parâmetros recebidos.
  const url=new URL('./',location.href)
  if (source) {
    url.searchParams.set('musica',source.id)
    url.searchParams.set('aba',mode)
  }
  const title=source?source.t+' · '+source.a+' | Levada':'Levada · Repertório'
  if (navigator.share) {
    try { await navigator.share({title,url:url.href});modal.close();return }
    catch (error) { if (error.name==='AbortError') return }
  }
  try {
    await navigator.clipboard.writeText(url.href)
    modal.close()
    toast(source?'Link da música copiado. Seus ajustes ficam aqui.':'Link do Levada copiado.')
  } catch { dialogs.copy(url.href,'Compartilhar link') }
}
async function handle(act) {
  if (act.startsWith('filter-')) { clearSearch();filter=act.slice(7);return filteredList() }
  if (act.startsWith('artist-')) { artist=songs().find(s=>s.id===act.slice(7)).a;return filteredList() }
  if (act.startsWith('song-')) return openSong(act.slice(5))
  if (Object.hasOwn(tabs,act)) return choosePage(act)
  switch(act) {
    case 'share':return share(false)
    case 'shareSong':return share(true)
    case 'back':
      if (body.classList.contains('play') && history.state?.playing) history.back()
      else { back();clearSearch();filteredList();query.focus() }
      return
    case 'focus':
      focus=!focus
      body.classList.toggle('focus',focus)
      if (focus && !body.classList.contains('play')) { body.classList.add('play');updateAddress(true) }
      $('[data-act=focus]').outerHTML=button('focus',focus?'Sair do foco':'Foco',icon(focus?'exit':'focus'))
      return layout()
    case 'fav':
      await saveRecord({fav:!record().fav})
      list()
      return render({preserve:true})
    case 'prev':return step(-1)
    case 'next':return step(1)
    case 'play':return player.toggle()
    case 'reset':return player.reset()
    case 'slower':return adjustTempo(-1)
    case 'faster':return adjustTempo(1)
    case 'raw':raw=!raw;return render()
    case 'cues':fromChart=!fromChart;return render()
    case 'version':original=!original;raw=fromChart=false;return render()
    case 'sm':case 'lg':case 'autoSize':{
      const key=mode==='cola'?'size':'font'
      const next=act==='autoSize'?undefined:clamp(parseFloat(sheet.style.fontSize)+(act==='sm'?-2:2),14,66)
      await saveRecord({[key]:next},{device:true})
      modal.close()
      return layout()
    }
    case 'copy':{
      const v=currentView(),opts=playOptions()
      const content=[v.a+' — '+v.t,v.hold?'':fromChart&&v.chart?performanceCues(v.chart):v.q,
        v.hold?'':v.arr,v.chart?.text,v.guitar,v.n,v.source,opts.method==='bpm'?displayBpm(opts.bpm)+' bpm':opts.speed+' px/s'].filter(Boolean).join('\n\n')
      try { await navigator.clipboard.writeText(content);modal.close();toast('Versão copiada.') }
      catch { dialogs.copy(content) }
      return
    }
    default:return dialogs.handle(act)
  }
}
document.addEventListener('click',ev=>{
  const symbol=ev.target.closest('[data-diagram]')
  if (symbol) return dialogs.showDiagrams(symbol.dataset.diagram)
  const target=ev.target.closest('[data-act]')
  if (target && !target.disabled) handle(target.dataset.act).catch(problem)
})
document.addEventListener('keydown',ev=>{
  if (modal.open || ev.altKey || ev.ctrlKey || ev.metaKey || ev.target.matches('input,textarea,select,[contenteditable]')) return
  if (ev.target.dataset.diagram && (ev.key==='Enter' || ev.key===' ')) {
    ev.preventDefault()
    return dialogs.showDiagrams(ev.target.dataset.diagram)
  }
  if (ev.key==='/' && !focus && getComputedStyle(query.closest('aside')).display!=='none') {
    ev.preventDefault();query.focus();return
  }
  if (!sheet.clientWidth) return
  if (ev.key===' ' && ev.target.matches('button,a') && !ev.target.matches('[data-act=play]')) return
  const act={' ':'play',ArrowRight:'next',ArrowLeft:'prev',f:'focus',Home:'reset',Escape:focus?'focus':'back'}[ev.key]
  if (act) { ev.preventDefault();handle(act).catch(problem) }
  if (['PageDown','PageUp'].includes(ev.key)) {
    ev.preventDefault()
    player.seek(sheet.scrollTop+(ev.key==='PageDown'?1:-1)*sheet.clientHeight*.75)
  }
})
modal.addEventListener('close',()=>{if (stale && !modal.open) refreshAfterChange()})
window.addEventListener('resize',layout)
window.addEventListener('popstate',()=>{
  const params=new URLSearchParams(location.search)
  if (params.get('musica')) openSong(params.get('musica'),params.get('aba'),false).catch(problem)
  else back()
})
function reconnect() {
  lib.refresh().then(()=>{if (!localOnly) sync.queue(100)}).catch(problem)
  refreshEditions()
}
window.addEventListener('online',reconnect)
window.addEventListener('pagehide',()=>player.stop())
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) player.stop()
  else reconnect()
})

async function start() {
  for (const el of document.querySelectorAll('header [data-act]')) el.innerHTML=icon(el.dataset.act)
  $('.search span').innerHTML=icon('search')
  await lib.open()
  lib.changed=kind=>{
    if (kind==='local' && !localOnly) { sync.setStatus('Salvo neste aparelho');sync.queue() }
    if (kind==='external' || kind==='download') refreshAfterChange()
  }
  try { editions=await lib.editions() }
  catch {
    sourceError=localOnly?'As cifras não carregaram. Reabra a página com internet.':'Atualizando a cópia do acervo.'
  }
  id=lib.data.last
  mode=defaultMode(current())
  const params=new URLSearchParams(location.search)
  const requested=params.get('musica')
  if (requested && songs().some(s=>s.id===requested)) {
    history.replaceState({},'',location.pathname)
    await openSong(requested,params.get('aba'))
  } else {
    if (requested || location.hash) history.replaceState({},'',location.pathname)
    list()
    render()
  }
  body.dataset.ready='true'
  if (localOnly) return
  sync.run()
  refreshEditions()
  setInterval(()=>{ if (!document.hidden && !modal.open && !player.playing) sync.run() },60000)
}
start().catch(problem)
