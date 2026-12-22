import {esc,cleanChart,parseChart,chartHTML,matchFile,performanceCues,tabSections} from './charts.js'
import {MAX_TEXT,MAX_BACKUP,backup,readBackup,toLegacy,same,fields,mergeSongs,validateData,editRecord} from './model.js'
import {action,link,inventory,checks,fieldNames,setupHTML,references,tabs,alphabetical} from './repertoire.js'
import {tapBpm,displayBpm} from './tempo.js'
import {diagrams,chordGroups,symbolsFrom} from './diagrams.js'
import {practice,rhythmFor} from './rhythm.js'

const input=(name,title,value='',attrs='')=>`<label>${title}<input name="${name}" value="${esc(value)}" ${attrs}></label>`
const area=(name,title,value='',placeholder='',attrs='')=>`<label>${title}<textarea name="${name}" maxlength="${MAX_TEXT}" autocapitalize="off" spellcheck="false" placeholder="${esc(placeholder)}" ${attrs}>${esc(value)}</textarea></label>`
const rowButtons=(label,extra='')=>'<div class="actions">'+extra+action('close','Cancelar')+'<button type="submit" class="primary">'+label+'</button></div>'
const accepts='.txt,.cho,.chopro,.chordpro,.crd,.pro,text/plain'
const localDate=ts=>new Date(ts).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})
const levelNames={comparada:'Trechos comparados',parcial:'Comparação parcial',bloqueada:'Sem confirmação musical'}
const describeError='Não foi possível ler o arquivo de texto.'
const total=(n,singular,plural)=>n+' '+(n===1?singular:plural)
const checked=on=>on?'checked':''
const options=values=>values.map(([k,v])=>`<option value="${esc(k)}">${esc(v)}</option>`).join('')
function download(value,name) {
  const blob=value instanceof Blob?value:new Blob([typeof value==='string'?value:JSON.stringify(value)],{type:'application/json'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function fileText(file) {
  if (!file || file.size>450000) throw new Error('Escolha um TXT ou ChordPro de até 450 KB.')
  try { return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()) }
  catch { throw new Error(describeError+' Use UTF-8.') }
}
function nonempty(value) { return value.trim() || undefined }

export function createDialogs(ctx) {
  const {modal,lib,player,sync,toast,problem,current,record,currentView,saveRecord,render,choosePage,localOnly}=ctx
  const backupTitle=localOnly?'Backup neste navegador':'Backup e sincronização'
  const $=key=>modal.querySelector(key)
  const bind=fn=>async ev=>{
    try { await fn(ev) } catch(e) { problem(e) }
  }
  function open(title,content,wide=false) {
    player.stop()
    modal.classList.toggle('wide',wide)
    modal.innerHTML=`<div class="dialogTop"><h2 id="dialogTitle">${esc(title)}</h2><button type="button" class="exit" data-act="close" aria-label="Fechar">×</button></div>
      <div id="dialogStatus" role="status" hidden></div><div class="dialogBody">${content}</div>`
    if (!modal.open) modal.showModal()
    modal.scrollTop=0
  }
  function submit(fn) {
    const form=$('form')
    form.onsubmit=bind(async ev=>{
      ev.preventDefault()
      const button=form.querySelector('[type=submit]')
      if (button.disabled) return
      button.disabled=true
      try { await fn(Object.fromEntries(new FormData(form)),form) }
      finally { button.disabled=false }
    })
  }
  function done(message,tab=ctx.mode()) {
    modal.close()
    ctx.resetView()
    ctx.list()
    choosePage(tab)
    if (message) toast(message)
  }
  function edit(fresh=false) {
    const s=current(),mine=record(),v=currentView()
    const original=fresh?{a:ctx.artist(),t:'',q:'',n:'',arr:'',chart:''}:
      {q:v.q,arr:v.arr,n:v.n,chart:v.chart?.text||''}
    const fieldsHTML=fresh?input('a','Artista',original.a,'required maxlength="300"')+input('t','Música','','required maxlength="300"'):
      '<p>'+esc(s.a)+' · Salvar cria uma versão pessoal e preserva a referência.</p>'
    open(fresh?'Nova música':s.t,`<form>${fieldsHTML}
      ${area('q','Cola · uma parte por linha',original.q,'Entrada: G D Em C\nVirada: C D G ×2','rows="5"')}
      ${area('chart','Cifra',original.chart,'Acordes acima da letra ou [G]na [D]sílaba','rows="6"')}
      ${area('arr','Arranjo',original.arr,'Ordem, repetições e exceções','rows="4"')}
      ${area('n','Observações',original.n,'Lembretes para tocar','rows="2"')}
      <details><summary>Tom e instrumento</summary>
      ${['key','shapes','capo','tuning'].map(k=>input(k,fieldNames[k],fresh?'':mine[k]||'','maxlength="120"')).join('')}</details>
      ${rowButtons('Salvar',!fresh&&mine.previous?action('undo','Desfazer edição','soft'):'')}</form>`,true)
    submit(async values=>{
      const patch={}
      for (const k of ['q','chart','arr','n','key','shapes','capo','tuning']) {
        const start=original[k]??(fresh?'':mine[k]||'')
        if (values[k]===start) continue
        if (k==='chart') {
          patch.chart=nonempty(values[k])?cleanChart(values[k]):undefined
          patch.chartSource=patch.chart?parseChart(patch.chart).meta.source:undefined
        } else if (['q','arr','n'].includes(k)) patch[k]=values[k].trimEnd()
        else patch[k]=nonempty(values[k])
      }
      if (fresh) {
        const a=values.a.trim(),t=values.t.trim()
        if (!a||!t) throw new Error('Informe o artista e o título.')
        const id='u'+Date.now()+crypto.getRandomValues(new Uint32Array(1))[0]
        const personal={a,t,...patch}
        for(const k of Object.keys(personal)) if (personal[k]===undefined) delete personal[k]
        await lib.edit(data=>{data.songs[id]=personal;data.last=id})
        ctx.clearSearch()
        modal.close()
        ctx.resetView()
        return ctx.openSong(id,patch.q?'cola':patch.chart?'cifra':patch.arr?'arranjo':'cola')
      }
      if (!Object.keys(patch).length) return done('')
      await saveRecord(patch,{content:true,expected:mine})
      done('Versão salva.')
    })
  }
  async function undo() {
    const mine=record()
    if (!mine.previous) return
    const patch=Object.fromEntries(fields.map(k=>[k,mine.previous[k]]))
    await saveRecord(patch,{content:true,expected:mine})
    done('Edição desfeita.')
  }
  function mytab() {
    const s=currentView(),mine=record()
    open('Minha tab','<form><p>'+esc(s.t)+' · '+esc(s.a)+'</p>'+
      area('guitar','Introdução, base, riffs, solos e final',mine.guitar??s.personalTab,'[Intro]\ne|---------\nB|---------','rows="12"')+
      rowButtons('Salvar')+'</form>',true)
    submit(async values=>{
      await saveRecord({guitar:values.guitar.trimEnd()||undefined},{content:true,expected:mine})
      done('Tab salva.','guitarra')
    })
  }
  function importChart() {
    const s=current(),mine=record()
    open('Colar cifra',`<form><p>${esc(s.t)} · ${esc(s.a)}</p>
      ${area('chart','Texto ou ChordPro',mine.chart||'','Cole a cifra mantendo os espaços entre acordes','required rows="7"')}
      <label>Importar TXT ou ChordPro<input type="file" accept="${accepts}"></label>
      <label class="check"><input type="checkbox" name="generate">Criar cola com o início de cada frase</label>
      <div id="previewStatus" role="status"></div><div class="preview" hidden></div>
      ${rowButtons('Salvar cifra',action('batch','Vários arquivos','soft'))}</form>`,true)
    const box=$('textarea'),generate=$('[name=generate]'),preview=$('.preview')
    function update() {
      try {
        const chart=parseChart(box.value,s)
        const cues=performanceCues(chart)
        $('#previewStatus').textContent=chart.text?[
          total(chart.pairs,'linha cantada','linhas cantadas'),total(chart.changes,'troca','trocas'),
          chart.tail?'Após a voz · '+chart.tail:'',...chart.warnings].filter(Boolean).join(' · '):''
        preview.hidden=!chart.text
        preview.innerHTML=generate.checked?'<pre class="sample">'+esc(cues||'Sem entradas identificadas.')+'</pre>':
          chartHTML({lines:chart.lines.slice(0,22)})
      } catch(error) {
        preview.hidden=true
        $('#previewStatus').textContent=error.message
      }
    }
    $('[type=file]').onchange=bind(async ev=>{
      const file=ev.target.files[0]
      if (!file) return
      const text=await fileText(file)
      box.value=text
      update()
    })
    box.oninput=generate.onchange=update
    update()
    submit(async values=>{
      const chart=parseChart(values.chart,s)
      if (!chart.text.trim()) throw new Error('Cole o texto primeiro.')
      const patch={chart:chart.text,chartSource:chart.meta.source}
      if (values.generate) {
        if (!chart.pairs) throw new Error('Sem trocas cantadas. Desmarque a opção para preservar sua cola.')
        patch.q=performanceCues(chart)
      }
      if (chart.meta.bpm && !mine.bpm) patch.bpm=chart.meta.bpm
      await saveRecord(patch,{content:true,expected:mine})
      done(chart.pairs?'Cifra salva.':'Texto salvo sem letra alinhada.','cifra')
    })
  }
  function batch() {
    open('Importar cifras',`<form>
      <p>Selecione TXT ou ChordPro. O Levada cruza o número da música, o artista e o título antes de salvar.</p>
      <label>Arquivos <input type="file" multiple accept="${accepts}"></label>
      <div id="batchSummary" role="status"></div><div id="batchRows"></div>
      <label class="check"><input type="checkbox" name="generate">Criar colas nas músicas sem cola pessoal</label>
      ${rowButtons('Importar seleção')}</form>`,true)
    const submitButton=$('[type=submit]')
    const all=ctx.songs().sort(alphabetical)
    const data=lib.data
    let items=[]
    submitButton.disabled=true
    function update() {
      const selected=items.filter(item=>item.selected)
      const duplicates=selected.filter((item,i)=>selected.findIndex(x=>x.id===item.id)!==i)
      const tabs=selected.filter(item=>item.tabOnly).length
      $('#batchSummary').textContent=selected.length+' de '+items.length+' selecionados. '+
        (tabs?total(tabs,'arquivo com tab sem letra alinhada. ','arquivos com tab sem letra alinhada. '):'')+
        (duplicates.length?'Escolha uma versão por música.':'Uma cópia de recuperação será criada antes da importação.')
      submitButton.disabled=!selected.length || !!duplicates.length || selected.some(x=>!x.id)
    }
    const fileInput=$('[type=file]')
    fileInput.onchange=bind(async()=>{
      const files=[...fileInput.files]
      if (!files.length) return
      if (files.length>500 || files.reduce((sum,f)=>sum+f.size,0)>MAX_BACKUP) throw new Error('Divida em lotes menores que 20 MB e 500 arquivos.')
      submitButton.disabled=true
      fileInput.disabled=true
      items=[]
      $('#batchSummary').textContent='Conferindo arquivos…'
      try {
        for (const f of files) {
          try {
            const {song,parsed,reason}=matchFile(f.name,await fileText(f),all)
            const id=song?.id||''
            const protectedChart=!!(id && data.songs[id]?.chart)
            const tabOnly=!!(song?.directory && !parsed.pairs && tabSections(parsed).length)
            const matchedTab=tabOnly && parsed.meta.source===song.url
            const selected=!!id && !protectedChart && (parsed.pairs>0 || matchedTab) && !items.some(x=>x.id===id)
            items.push({name:f.name,id,parsed,reason,selected,protectedChart,tabOnly})
          } catch(error) { items.push({name:f.name,reason:error.message}) }
        }
      } finally { fileInput.disabled=false }
      if (!fileInput.isConnected) return
      $('#batchRows').innerHTML=items.map((item,i)=>{
        const status=item.protectedChart?'Já tem uma cifra pessoal. Marque para substituir.':
          item.tabOnly?'Tab de guitarra sem letra alinhada.':item.reason||''
        return `<div class="batchRow" data-row="${i}"><label class="check">
          <input type="checkbox" ${checked(item.selected)} ${item.parsed?'':'disabled'}>
          <span>${esc(item.name)}<small>${esc(status)} ${item.parsed?item.parsed.pairs+' linhas com acordes. '+esc(item.parsed.warnings.join(' ')):''}</small></span>
          </label>${item.parsed?`<select aria-label="Destino de ${esc(item.name)}"><option value="">Escolher música</option>${options(all.map(x=>[x.id,x.a+' · '+x.t]))}</select>`:''}</div>`
      }).join('')
      for (const row of modal.querySelectorAll('.batchRow')) {
        const item=items[row.dataset.row],selector=row.querySelector('select'),box=row.querySelector('input')
        if (!selector) continue
        selector.value=item.id
        selector.onchange=()=>{
          item.id=selector.value
          item.selected=box.checked=false
          row.querySelector('small').textContent=data.songs[item.id]?.chart?'Atenção, já existe uma cifra pessoal.':'Marque para importar neste destino.'
          update()
        }
        box.onchange=()=>{item.selected=box.checked;update()}
      }
      update()
    })
    submit(async values=>{
      const chosen=items.filter(x=>x.selected)
      if (!chosen.length || new Set(chosen.map(x=>x.id)).size!==chosen.length) return
      await lib.edit(db=>{
        for (const item of chosen) {
          if (!item.id || !item.parsed?.text) throw new Error('Confira a seleção e as músicas de destino.')
          const prior=db.songs[item.id]||{},s=all.find(t=>t.id===item.id)
          if (!same(prior.chart,data.songs[item.id]?.chart)) throw new Error('A cifra de '+s.t+' mudou. Reabra a importação.')
          const chart=parseChart(item.parsed.text,s)
          const patch={chart:chart.text,chartSource:chart.meta.source}
          if (values.generate && s.draft && !prior.q && chart.pairs) patch.q=performanceCues(chart)
          if (chart.meta.bpm && !prior.bpm) patch.bpm=chart.meta.bpm
          db.songs[item.id]=editRecord(prior,patch)
        }
      },'Antes da importação em lote')
      done(total(chosen.length,'arquivo importado.','arquivos importados.'))
    })
  }


  const domain=url=>{
    try { return new URL(url).hostname.replace(/^www\./,'') } catch { return '' }
  }
  function review() {
    const s=current(),mine=record(),v=currentView(),r=s.review
    const status=inventory(s,mine,ctx.editions()[s.id])
    const links=[...new Set([...(r?.sources||[]),s.audit?.url,r?.bpmSource].filter(Boolean))]
    const checkedFor=mine.checked||{}
    const personal=checks.map((name,i)=>`<label class="check"><input name="ok${i}" type="checkbox" ${checked(status.approvals[i])} ${status.ready[i]?'':'disabled'}>${name}${status.ready[i]?'':' · incompleto'}</label>`).join('')
    open('Revisão da música',`<h3>${esc(s.t)}</h3><p>${esc(s.a)}</p>
      <dl class="setup">
        <div><dt>Cifra</dt><dd>${status.chart}${status.pairs?' · '+total(status.pairs,'linha','linhas')+' com '+total(status.changes,'troca','trocas'):''}</dd></div>
        <div><dt>Guitarra</dt><dd>${status.localTabs?'Tab no Levada':status.hasGuitarLink?'Referência externa':'Sem tab ou referência'}</dd></div>
        <div><dt>Revisão</dt><dd>${levelNames[status.level]||'Versão pessoal'}</dd></div>
      </dl>
      ${r?.note?'<p>'+esc(r.note)+'</p>':''}
      ${setupHTML(v)}
      ${r?.bpm?'<p>'+link(r.bpmSource,displayBpm(r.bpm)+' BPM')+' '+esc(r.bpmNote)+'</p>':''}
      ${[...new Set([...(r?.gaps||[]),...(v.chart?.warnings||[]),v.notice].filter(Boolean))].map(x=>'<p class="caution">'+esc(x)+'</p>').join('')}
      ${references(v)}
      ${links.length?'<details><summary>Fontes consultadas</summary>'+(s.audit?.note?'<p>'+esc(s.audit.note)+'</p>':'')+
        '<div class="sourceList">'+links.map((x,i)=>link(x,(i+1)+'. '+domain(x))).join('')+'</div></details>':''}
      <form><fieldset><legend>Minha conferência · opcional</legend>${personal}</fieldset>
        ${rowButtons('Salvar',action('inventory','Inventário','soft'))}</form>`)
    submit(async values=>{
      const next={...checkedFor}
      for(let i=0;i<checks.length;i++) {
        if (!status.ready[i]) continue
        if (values['ok'+i]) next[i]=true
        else delete next[i]
      }
      if (!same(next,checkedFor)) await saveRecord({checked:next},{expected:mine})
      modal.close()
      toast('Conferência salva.')
    })
  }
  function inventoryView() {
    const rows=ctx.songs().sort(alphabetical).map(s=>({s,...inventory(s,lib.data.songs[s.id],ctx.editions()[s.id])}))
    const groups=[
      ['Todas',()=>true],['Sem cola com acordes',r=>!r.hasCues],
      ['Cifra ausente ou parcial',r=>!r.hasChart],['Sem tab no Levada',r=>!r.localTabs],
      ['Sem referência de guitarra',r=>!r.hasGuitarLink],['Sem andamento',r=>r.gaps.includes('Andamento')],
      ['Sem comparação',r=>!r.compared],['Com ressalvas',r=>r.notes.length>0 || !!ctx.editions()[r.id]?.notice],
      ['Minhas conferências',r=>r.approvals.some(Boolean)]
    ]
    const summary=[['com cola','hasCues'],['com cifra alinhada','hasChart'],['com tab local','localTabs'],['com trechos comparados','compared']]
    const description=localOnly?'Guias públicos e arquivos deste navegador':rows.filter(x=>ctx.editions()[x.s.id]).length+' referências no repertório'
    open('Inventário',`<p>${rows.length} músicas · ${description}</p>
      <div class="totals">${summary.map(([label,key])=>'<div><strong>'+rows.filter(r=>r[key]).length+'</strong> '+label+'</div>').join('')}</div>
      <p>Os números indicam o que está disponível. Uma cifra pode ter trechos incompletos. Toque em uma música para ver as fontes e as ressalvas.</p>
      <label>Filtrar por<select name="filter">${options(groups.map(([name,test],i)=>[i,name+' · '+rows.filter(test).length]))}</select></label>
      <div id="auditList"></div>`,true)
    const filter=$('select')
    function update() {
      const visible=rows.filter(groups[filter.value][1])
      $('#auditList').innerHTML=visible.map(({s,gaps,notes,approvals})=>
        `<button type="button" class="auditRow" data-id="${esc(s.id)}"><strong>${esc(s.t)}</strong><span>${esc(s.a)} · ${esc(gaps.length?'Falta conferir '+gaps.join(', ').toLowerCase():'Cola, cifra e tab disponíveis')}</span>${notes.length?'<small>'+esc(notes[0])+'</small>':''}${approvals.some(Boolean)?'<small>Minha conferência · '+approvals.filter(Boolean).length+'/4</small>':''}</button>`
      ).join('')||'<p>Nenhuma música nesse grupo.</p>'
    }
    filter.onchange=update
    $('#auditList').onclick=bind(async ev=>{
      const item=ev.target.closest('[data-id]')
      if (!item) return
      await ctx.openSong(item.dataset.id)
      review()
    })
    update()
  }
  function tempo() {
    const opts=ctx.playOptions(),mine=record(),song=currentView(),tab=ctx.mode()
    const rows=ctx.raw()||ctx.fromChart()?[]:(player.points||[]).slice(0,-1)
    const marks=opts.marks.map(([i,beat])=>(i+1)+' '+beat).join('\n')
    const source=opts.source?displayBpm(opts.source)+' BPM':'Sem BPM de referência'
    const taps=[]
    open('Andamento e rolagem',`<form>
      <p>${esc(song.t)} · ${esc(tabs[tab])}</p>
      <label>Rolar por<select name="scrollMode">${ctx.raw()?'':'<option value="bpm">Batidas por minuto</option>'}<option value="px">Velocidade fixa</option></select></label>
      ${ctx.raw()?'<small>No texto original, a velocidade é fixa. Volte a Alinhar cifra para usar o BPM.</small>':''}
      <div id="bpmOptions">
        <div class="inline">${input('bpm','BPM',opts.bpm||'','type="number" min="30" max="300" step="0.1" inputmode="decimal"')}
          ${action('tap','Tocar no ritmo','soft')}</div>
        <div class="chartHead"><span>${esc(source)}</span>${opts.source?action('referenceBpm','Usar referência'):''}</div>
        ${opts.note?'<small>'+esc(opts.note)+'</small>':''}
        <div class="two">${input('beats','Batidas por linha',opts.beats,'type="number" min="1" max="128" step="0.25" inputmode="decimal" required')}
          ${input('countIn','Contagem inicial',opts.countIn,'type="number" min="0" max="32" inputmode="numeric" required')}</div>
        <label>Velocidade de leitura <output id="rateValue">${opts.rate}%</output><input name="rate" type="range" value="${opts.rate}" min="25" max="250" step="5"></label>
        <p>Uma linha continua valendo o mesmo número de batidas quando o texto quebra na tela. A posição das trocas é aproximada até calibrar as entradas.</p>
        ${rows.length?`<details><summary>Calibrar linhas de ${esc(tabs[tab])}</summary>
          <p>Escreva o número da linha e a batida acumulada. Por exemplo, “3 16” faz a 3ª linha entrar após 16 batidas. As demais seguem o intervalo entre as marcas.</p>
          ${area('marks','Uma marca por linha',marks,'1 0\n3 16','rows="3"')}
          <div id="beatLines">${rows.map(({element},i)=>'<div><b>'+(i+1)+'</b> '+esc(element.textContent.trim().replace(/\s+/g,' ').slice(0,52))+'</div>').join('')}</div>
          </details>`:''}
      </div>
      <div id="pxOptions"><label>Velocidade <output id="speedValue">${opts.speed} px/s</output><input name="speed" type="range" value="${opts.speed}" min="1" max="100"></label>
        <p>Escolha o quanto a página sobe a cada segundo.</p></div>
      ${rowButtons('Salvar',action('resetTempo','Padrão','soft'))}</form>`)
    const mode=$('select'),bpm=$('[name=bpm]'),rate=$('[name=rate]'),speed=$('[name=speed]')
    const beats=$('[name=beats]'),countIn=$('[name=countIn]'),calibration=$('[name=marks]')
    function update() {
      $('#bpmOptions').hidden=mode.value!=='bpm'
      $('#pxOptions').hidden=mode.value!=='px'
      bpm.required=mode.value==='bpm'
      for (const field of [bpm,rate,beats,countIn]) field.disabled=mode.value==='px'
      $('#speedValue').textContent=speed.value+' px/s'
      $('#rateValue').textContent=rate.value+'%'
    }
    mode.value=opts.method
    mode.onchange=speed.oninput=rate.oninput=update
    update()
    let reset=false
    $('[data-act=tap]').onclick=()=>{
      const value=tapBpm(taps,performance.now())
      if (value) bpm.value=value
      else toast('Continue tocando a cada batida.')
    }
    if (opts.source) $('[data-act=referenceBpm]').onclick=()=>{bpm.value=opts.source;taps.length=0}
    $('[data-act=resetTempo]').onclick=()=>{
      reset=true
      taps.length=0
      mode.value=!ctx.raw()&&opts.source?'bpm':'px'
      bpm.value=opts.source||''
      rate.value=100
      countIn.value=0
      beats.value=tab==='cifra'?8:16
      speed.value=10
      if (calibration) calibration.value=''
      update()
    }
    submit(async values=>{
      if (ctx.raw()) {
        await saveRecord({speed:Number(values.speed)},{expected:mine})
        modal.close()
        return render({preserve:true})
      }
      const patch={scrollMode:values.scrollMode}
      if (reset) for(const key of ['beats','countIn','bpm','speed','rate']) patch[key]=undefined
      if (values.scrollMode==='bpm') {
        patch.bpm=Number(values.bpm)===opts.source?undefined:Number(values.bpm)
        patch.countIn=Number(values.countIn)
        patch.rate=Number(values.rate)
        patch.beats=Number(values.beats)===(tab==='cifra'?8:16) && (!mine.beats||reset)?undefined:Number(values.beats)
      } else patch.speed=Number(values.speed)
      if (calibration && values.marks!==marks && (reset||values.scrollMode==='bpm')) {
        const timings={...mine.timings}
        const list=[]
        let previous=-1,before=-1
        for (const line of values.marks.split('\n')) {
          if (!line.trim()) continue
          const match=line.trim().match(/^(\d+)[\s:]+(\d+(?:[,.]\d+)?)$/)
          const row=Number(match?.[1])-1,beat=Number(match?.[2].replace(',','.'))
          if (!match || row<=previous || row>=rows.length || beat<=before || (row>0 && !beat) || (!row && beat)) {
            throw new Error('Confira a ordem das linhas e batidas. A linha 1 começa na batida 0.')
          }
          list.push([row,beat])
          previous=row
          before=beat
        }
        if (list.length) timings[tab]=list
        else delete timings[tab]
        patch.timings=timings
      }
      await saveRecord(patch,{expected:mine})
      modal.close()
      render({preserve:true})
      toast('Andamento salvo nesta música.')
    })
  }


  function pretty(value) {
    if (value===undefined) return 'Removido'
    if (value===true) return 'Sim'
    if (value===false) return 'Não'
    return String(typeof value==='object'?JSON.stringify(value,null,2):value) || '(em branco)'
  }
  function resolveConflicts(conflicts,other,fn) {
    const songs=ctx.songs()
    open('Combinar versões',`<p>Os campos diferentes estão abaixo. Escolha qual manter em cada caso.</p><form>
      ${conflicts.map(({id,key,token,local,remote},i)=>{
        const s=songs.find(x=>x.id===id),sub=token.split('.')[2]
        const label=(s?s.t+' · '+s.a:'Música '+id)+' — '+(fieldNames[key] || 'Versão')+(sub?' · '+(tabs[sub]||checks[sub]||sub):'')
        const option=(side,name,value)=>`<label class="choice"><input type="radio" name="c${i}" value="${side}" required><span>${esc(name)}<span class="diff">${esc(pretty(value))}</span></span></label>`
        return '<fieldset><legend>'+esc(label)+'</legend>'+option('local','Neste aparelho',local)+option('remote',other,remote)+'</fieldset>'
      }).join('')}
      ${rowButtons('Combinar')}</form>`,true)
    submit(values=>fn(Object.fromEntries(conflicts.map(({token},i)=>[token,values['c'+i]]))))
  }
  function syncPicker() {
    if (!sync.pending) return backupView()
    const {conflicts,serial,revision,scope}=sync.pending
    resolveConflicts(conflicts,'Na minha conta',async decisions=>{
      if (sync.busy || serial!==sync.pending?.serial || revision!==sync.pending?.revision || scope!==sync.pending?.scope) {
        throw new Error('Há uma nova versão. Reabra o Backup.')
      }
      await sync.run(decisions)
      if (sync.pending) {
        syncPicker()
        toast(sync.status==='Resolver versões'?'Houve uma nova edição. Confira a versão atual.':sync.status)
      } else {
        modal.close()
        ctx.list()
        render({preserve:true})
        toast(sync.status)
      }
    })
  }
  async function restorePreview(restored,label) {
    const initial=lib.data
    const count=Object.keys(restored.songs).length
    const merged=mergeSongs({},initial.songs,restored.songs)
    const personal=Object.values(restored.songs)
    open('Restaurar ajustes',`<h3>${esc(label)}</h3>
      <p>${total(count,'música com ajustes','músicas com ajustes')} · ${total(personal.filter(x=>x.fav).length,'favorita','favoritas')} · ${total(personal.filter(x=>x.chart).length,'cifra pessoal','cifras pessoais')}</p>
      <p>Combinar preserva as músicas dos dois arquivos. ${merged.conflicts.length?'Você escolherá entre as versões de '+total(merged.conflicts.length,'campo.','campos.'):'Não há edições conflitantes.'}</p>
      <p>Substituir remove os ajustes que só existem neste aparelho. O Levada guardará uma cópia antes da mudança${localOnly || lib.state.paused?'.':' e sincronizará o resultado.'}</p>
      <form><label>O que restaurar<select name="restore"><option value="merge">Combinar com este aparelho</option><option value="replace">Substituir os ajustes atuais</option></select></label>
      ${rowButtons('Continuar')}</form>`)
    async function apply(data) {
      validateData(data)
      await lib.replace(data,'Antes de restaurar os ajustes',initial)
      ctx.clearSearch()
      modal.close()
      ctx.afterRestore()
      toast('Ajustes restaurados. A versão anterior está em Backup.')
    }
    submit(async({restore})=>{
      if (restore==='replace') {
        open('Substituir ajustes?',`<form><p>A cópia de ${esc(label)} vai substituir os ajustes de ${total(Object.keys(initial.songs).length,'música','músicas')}.</p>${rowButtons('Substituir')}</form>`)
        submit(()=>apply(restored))
      } else if (merged.conflicts.length) {
        resolveConflicts(merged.conflicts,'No arquivo',async decisions=>{
          const result=mergeSongs({},initial.songs,restored.songs,decisions)
          if (result.conflicts.length) throw new Error('Escolha a versão de todos os campos.')
          await apply({...initial,songs:result.songs})
        })
      } else await apply({...initial,songs:merged.songs})
    })
  }
  async function backupView() {
    const paused=lib.state.paused
    const copies=await lib.copies()
    const stamp=new Date().toISOString().slice(0,10)
    const inLibrary=Object.keys(ctx.editions()).length
    const account=localOnly?`<p>Favoritas, cifras importadas e edições ficam só neste navegador. Exporte seus ajustes para trocar de aparelho ou antes de limpar os dados.</p>
      <p>Os links compartilhados abrem o repertório público. Cada pessoa pode salvar sua própria versão.</p>`:`
      <p>${lib.state.syncedAt?'Última gravação em '+localDate(lib.state.syncedAt)+'. ':''}${total(inLibrary,'cifra no acervo privado','cifras no acervo privado')}.</p>
      <p>Suas edições, músicas, marcações, favoritas e andamentos acompanham sua conta. O tamanho da letra e a última música são de cada aparelho.</p>
      <div class="actions left">${action('conflicts','Resolver versões','primary')}${action('syncNow','Atualizar','soft')}${action('pauseSync',paused?'Retomar sincronização':'Pausar sincronização')}</div>`
    open(backupTitle,`<h3 id="syncLabel"></h3>${account}
      <hr>
      <h3>Ajustes e músicas pessoais</h3>
      ${localOnly?'':'<p>O backup inclui suas alterações e preferências. As cifras de referência ficam no acervo privado.</p>'}
      <div class="actions left"><button type="button" class="primary" id="exportBackup">Exportar ajustes</button>
      <label class="fileButton">Importar ajustes<input type="file" accept=".json,application/json"></label></div>
      <details><summary>Compatibilidade com a v9</summary><p>A v9 aceita apenas um campo para cifra ou arranjo. Guarde o backup atual para preservar os dois e as marcações de tempo.</p>
        <button type="button" id="exportV9" class="soft">Exportar para a v9</button></details>
      <hr><h3>Recuperação neste aparelho</h3>
      <p>${copies.length?'As últimas seis cópias antes de importações e combinações são guardadas aqui. A cópia original da v9 é permanente até limpar os dados deste navegador.':'Ainda não há cópias neste aparelho.'}</p>
      <div class="copies">${copies.map((copy,i)=>`<div><strong>${esc(copy.label)}</strong><small>${localDate(copy.at)}</small><div class="actions left">
        ${copy.canRestore?'<button type="button" data-restore="'+i+'" class="soft">Restaurar</button>':''}
        ${copy.canDownload?'<button type="button" data-download="'+i+'">Baixar original</button>':''}</div></div>`).join('')}</div>`)
    ctx.syncStatus()
    $('#exportBackup').onclick=bind(async()=>download(await backup(lib.data),'Levada-'+stamp+'.json'))
    $('#exportV9').onclick=bind(()=>download(toLegacy(lib.data,ctx.base),'Levada-v9-'+stamp+'.json'))
    $('[type=file]').onchange=bind(async ev=>{
      const file=ev.target.files[0]
      ev.target.value=''
      if (!file) return
      if (file.size>MAX_BACKUP) throw new Error('O backup excede 20 MB.')
      const data=await readBackup(await file.text(),ctx.base)
      if (!ev.target.isConnected || !modal.open) return
      await restorePreview(data,file.name)
    })
    $('.copies').onclick=bind(async ev=>{
      const button=ev.target.closest('button')
      if (!button) return
      const item=copies[button.dataset.restore??button.dataset.download]
      const copy=await lib.read('copies',item.key)
      if (!copy) throw new Error('Reabra o Backup para atualizar a lista de cópias.')
      if (button.hasAttribute('data-download')) return download(copy.raw,'Levada-original-v9.json')
      return restorePreview(validateData(copy.data),copy.label+' · '+localDate(copy.at))
    })
  }
  async function pauseSync() {
    const paused=!lib.state.paused
    await lib.commit(state=>{state.paused=paused},{kind:'device'})
    if (paused) sync.setStatus('Sincronização pausada')
    else await sync.run()
    await backupView()
  }
  function chooseEdition() {
    const song=currentView(),mine=record()
    if (!song.choices.length) return
    open('Escolher cifra',`<form><p>${esc(song.a)} · ${esc(song.t)}</p>${song.choices.map(entry=>{
      const chart=parseChart(entry.text,song)
      return `<label class="choice"><input type="radio" name="edition" value="${esc(entry.key)}" ${checked(song.editionKey===entry.key)}>
        <span>${esc(entry.label||'Cifra principal')}<small>${entry.partial?'Parcial · ':''}${total(chart.pairs,'linha com troca','linhas com trocas')} · ${total(chart.tabLines,'linha de tab','linhas de tab')}</small>
        ${entry.notice?'<small>'+esc(entry.notice)+'</small>':''}</span></label>`
    }).join('')}<p>A escolha fica salva nesta música. A cola e o arranjo permanecem intactos. Ao trocar, a cifra e a guitarra voltam à rolagem padrão da música.</p>${rowButtons('Usar cifra')}</form>`)
    submit(async({edition})=>{
      if (!song.choices.some(c=>c.key===edition)) throw new Error('Essa cifra não está mais disponível.')
      if (edition!==song.editionKey) {
        const timings={...mine.timings},approvals={...mine.checked}
        delete timings.cifra
        delete timings.guitarra
        for (const key of [1,2,3]) delete approvals[key]
        await saveRecord({edition:edition==='principal'?undefined:edition,timings,checked:approvals},{expected:mine})
      }
      modal.close()
      choosePage('cifra')
    })
  }
  function showDiagrams(symbols) {
    const selected=[...new Set(symbolsFrom(symbols))]
    open(selected.length?selected.join(' · '):'Desenhos dos acordes',
      diagrams(currentView(),selected,ctx.mode()==='cifra'),!selected.length)
  }
  function showRhythm() {
    const v=currentView(),rhythm=rhythmFor(v.id)
    if (!rhythm) return
    open('Batida','<h3>'+esc(v.t)+'</h3><div class="practice"></div>')
    practice(modal,rhythm,record().bpm,link(v.print,'Impressão','print'))
  }
  function chartFile() {
    const v=currentView()
    if (!localOnly || v.chartKind!=='local' || !v.chart?.text) return
    const prefix=v.extra?'':v.id.padStart(3,'0')+' - '
    const label=(v.a+' - '+v.t).replace(/[\\/:*?"<>|\p{C}]+/gu,' ').replace(/\s+/g,' ').trim()
    const name=prefix+Array.from(label).slice(0,110).join('')+'.txt'
    const file=new File([v.chart.text],name,{type:'text/plain'})
    const payload={files:[file]}
    let native=false
    try { native=!!navigator.share && !!navigator.canShare?.(payload) } catch {}
    open('Compartilhar minha cifra',`<p>Confira o texto que vai no TXT. O arquivo inclui apenas esta cifra. Suas favoritas, outras músicas e ajustes ficam no aparelho.</p>
      ${area('preview',esc(name),v.chart.text,'','readonly rows="8"')}
      <p>Quem receber o TXT pode abri-lo na aba Cifra do Levada.</p>
      <div class="actions left">
        ${native?'<button id="shareChartFile" type="button" class="primary">Compartilhar TXT</button>':''}
        <button id="saveChartFile" type="button" class="${native?'soft':'primary'}">Baixar TXT</button>
      </div>`)
    $('#saveChartFile').onclick=()=>download(file,name)
    if (native) $('#shareChartFile').onclick=bind(async()=>{
      try { await navigator.share(payload);modal.close() }
      catch (error) { if (error.name!=='AbortError') toast('Não foi possível enviar. Use Baixar TXT.') }
    })
  }
  function optionsView() {
    const v=currentView()
    open('Mais opções',`<h3>${esc(v.t)}</h3><p>${esc(v.a)}</p>
      ${localOnly?'<p>O link abre o repertório público. Suas cifras e seus ajustes ficam fora do link.</p>':''}
      ${references(v)}
      <div class="menu">
        ${(localOnly?(v.extra?'':action('shareSong','Compartilhar link da música'))+action('share','Compartilhar Levada'):'')+
        (localOnly && v.chartKind==='local'?action('chartFile','Compartilhar minha cifra em TXT'):'')+
        (chordGroups(v).some(g=>g.length)?action('diagrams','Desenhos dos acordes'):'')+
        (rhythmFor(v.id)?action('rhythm','Batida'):'')+
        action('autoSize','Tamanho automático')+action('copy','Copiar ficha')+
        action('importChart','Colar cifra')+action('mytab','Minha tab')+action('batch','Importar várias cifras')+
        action('review','Revisão da música')+action('inventory','Inventário')+
        action('backup',backupTitle)}
      </div>`)
  }
  function copy(content,title='Copiar ficha') {
    open(title,area('copy','Selecione e copie o texto',content,'','readonly rows="'+(content.length>160?15:3)+'"'))
    $('textarea').select()
  }
  const actions={
    options:optionsView,diagrams:()=>showDiagrams(''),rhythm:showRhythm,edit:()=>edit(),new:()=>edit(true),mytab,importChart,batch,undo,
    review,inventory:inventoryView,tempo,backup:backupView,pauseSync,conflicts:syncPicker,chooseEdition,chartFile,
    close:()=>modal.close(),syncNow:async()=>{
      if (localOnly) return
      await Promise.all([ctx.refreshEditions(),sync.run()])
      if (modal.open && $('#syncLabel')) await backupView()
    }
  }
  return {copy,showDiagrams,handle:act=>Object.hasOwn(actions,act)?actions[act]():undefined}
}
