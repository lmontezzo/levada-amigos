// Os registros pessoais só contêm diferenças. Nenhum campo de referência ou
// de identificação de conta pode ser injetado por um arquivo de ajustes.
export const MAX_LIBRARY = 8 * 1024 * 1024
export const MAX_SONG = 450_000
export const MAX_TEXT = 180_000
export const MAX_BACKUP = 20 * 1024 * 1024
export const fields = ['q','chart','arr','n','guitar','key','shapes','tuning','capo','chartSource']
const preferences = ['fav','checked','bpm','speed','beats','countIn','rate','scrollMode','timings','edition']
const localFields = ['size','font','previous']
const catalogId = id => /^[1-9]\d{0,2}$/.test(id) && Number(id) <= 167
export const userId = id => /^u\d{1,32}$/.test(id)
export const validId = id => typeof id === 'string' && (catalogId(id) || userId(id))
export const emptyData = () => ({last:'1',songs:{}})
export const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj,key)
export const bytes = value => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)).length
export const plain = x => !!x && typeof x === 'object' && !Array.isArray(x)
export const select = (obj, keys) => Object.fromEntries(keys.filter(key => own(obj,key)).map(key => [key,obj[key]]))
export const same = (a,b) => a === b || (plain(a) && plain(b) && Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every(k => own(b,k) && same(a[k],b[k]))) || (Array.isArray(a) && Array.isArray(b) &&
  a.length === b.length && a.every((x,i)=>same(x,b[i])))

function requireValue(ok, message = 'Dados do repertório inválidos.') {
  if (!ok) throw new Error(message)
}
function keys(obj, allowed) {
  requireValue(plain(obj) && Object.keys(obj).every(k => allowed.includes(k)))
}
const inRange = (x,lo,hi) => Number.isFinite(x) && x >= lo && x <= hi
const validString = (v,max=MAX_TEXT) => typeof v === 'string' && v.length <= max && !v.includes('\0')
export function safeLink(value) {
  if (!validString(value,2048) || !/^https:\/\//.test(value)) return ''
  try {
    const url = new URL(value)
    return url.username || url.password ? '' : url.href
  } catch { return '' }
}
function validateContent(record) {
  for (const key of fields) {
    if (!own(record,key)) continue
    const long = ['chart','q','guitar','arr','n'].includes(key)
    requireValue(validString(record[key],long ? MAX_TEXT : 2048))
    if (key === 'chartSource') requireValue(!!safeLink(record[key]))
  }
}
function validateSettings(record) {
  if (own(record,'edition')) requireValue(validString(record.edition,48) && /^[a-z0-9-]+$/.test(record.edition))
  if (own(record,'fav')) requireValue(typeof record.fav === 'boolean')
  if (own(record,'checked')) {
    keys(record.checked,['0','1','2','3'])
    requireValue(Object.values(record.checked).every(v=>typeof v==='boolean'))
  }
  for (const [key,range] of Object.entries({
    size:[1,80],font:[1,80],speed:[1,100],bpm:[30,300],beats:[1,128],countIn:[0,32],rate:[25,250]
  })) {
    if (own(record,key)) requireValue(inRange(record[key],...range))
  }
  if (own(record,'scrollMode')) requireValue(['bpm','px'].includes(record.scrollMode))
  if (own(record,'timings')) {
    keys(record.timings,['cola','arranjo','cifra','guitarra'])
    for (const marks of Object.values(record.timings)) {
      requireValue(Array.isArray(marks) && marks.length <= 1000)
      // [índice da linha musical, batida cumulativa] em ordem de execução.
      let row=-1,beat=-1
      for (const mark of marks) {
        requireValue(Array.isArray(mark) && mark.length===2 && Number.isInteger(mark[0]) &&
          inRange(mark[0],0,9999) && inRange(mark[1],0,100000) && mark[0]>row && mark[1]>beat &&
          (mark[0]===0)===(mark[1]===0))
        ;[row,beat]=mark
      }
    }
  }
}

export function validateSongs(songs, local=false) {
  requireValue(plain(songs) && Object.keys(songs).length <= 1000)
  requireValue(bytes(songs) <= MAX_LIBRARY * (local ? 2 : 1),'A biblioteca excede o limite de armazenamento.')
  for (const [id,record] of Object.entries(songs)) {
    requireValue(validId(id),'Identificador de música inválido.')
    keys(record,[...fields,...preferences,...(local?localFields:[]),...(userId(id)?['a','t']:[])])
    if (userId(id)) {
      for (const key of ['a','t']) requireValue(validString(record[key],300) && record[key].trim())
    }
    validateContent(record)
    validateSettings(record)
    if (own(record,'previous')) {
      keys(record.previous,fields)
      validateContent(record.previous)
    }
    requireValue(bytes(record) <= MAX_SONG*(local?2:1),'Uma música excede o limite de armazenamento.')
  }
  return songs
}
export function validateData(data) {
  keys(data,['last','songs'])
  validateSongs(data.songs,true)
  requireValue(validId(data.last) && (catalogId(data.last) || own(data.songs,data.last)))
  validateSongs(shared(data))
  return data
}
export function shared(data) {
  const result={}
  for (const [id,record] of Object.entries(data.songs)) {
    const publicFields=select(record,['a','t',...fields,...preferences])
    if (Object.keys(publicFields).length) result[id]=publicFields
  }
  return result
}
export function withShared(data, songs) {
  const next=structuredClone(songs)
  for (const [id,record] of Object.entries(data.songs)) {
    if (!next[id] && userId(id)) continue
    const local=select(record,localFields)
    if (Object.keys(local).length) next[id]={...next[id],...local}
  }
  const last=userId(data.last) && !next[data.last] ? '1' : data.last
  return validateData({songs:next,last})
}

// v9 usava o mesmo "l" para uma cifra importada, um mapa ou uma tab. Só o
// texto que diverge do original pode ser uma importação. O parser decide
// depois se há trocas alinhadas e se deve exibir o trecho como cifra.
export function migrateV9(legacy, catalog) {
  keys(legacy,['last','songs','extra'])
  requireValue(Array.isArray(legacy.extra) && plain(legacy.songs))
  const originals=new Map(catalog.map(s=>[s.id,s]))
  const songs={}
  const legacyContent=(obj,ref)=>{
    keys(obj,['q','l','n'])
    for (const k of ['q','l','n']) requireValue(validString(obj[k]))
    const result={}
    if (obj.q!==ref.q) result.q=obj.q
    if (obj.l!==ref.l && obj.l) result.chart=obj.l
    if (obj.n!==ref.n) result.n=obj.n
    return result
  }
  for (const extra of legacy.extra) {
    keys(extra,['id','t','a','q','l','n'])
    requireValue(typeof extra.id==='string' && userId(extra.id) && !originals.has(extra.id))
    const content=legacyContent(select(extra,['q','l','n']),{})
    songs[extra.id]={a:extra.a,t:extra.t,...content}
    originals.set(extra.id,extra)
  }
  for (const [id,old] of Object.entries(legacy.songs)) {
    requireValue(originals.has(id))
    keys(old,['size','font','speed','fav','guitar','checked','custom','previous'])
    const record=songs[id]??={}
    Object.assign(record,select(old,['size','font','speed','fav','guitar','checked']))
    if (old.speed) record.scrollMode='px'
    const ref=userId(id)?{}:originals.get(id)
    if (old.custom!=null) {
      if (userId(id)) delete record.chart
      Object.assign(record,legacyContent(old.custom,ref))
    }
    if (old.previous!=null) record.previous=legacyContent(old.previous,ref)
    if (!Object.keys(record).length) delete songs[id]
  }
  return validateData({last:legacy.last,songs})
}
export function toLegacy(data, catalog) {
  const legacy={last:data.last,songs:{},extra:[]}
  const originals=new Map(catalog.map(s=>[s.id,s]))
  for (const [id,record] of Object.entries(data.songs)) {
    const ref=originals.get(id) || {q:'',l:'',n:''}
    const old=select(record,['size','font','speed','fav','guitar','checked'])
    if (old.speed>66) old.speed=66
    if (old.size>66) old.size=66
    if (old.font>66) old.font=66
    const content=v=>({q:v.q??ref.q,l:v.chart??v.arr??ref.l,n:v.n??ref.n})
    if (userId(id)) legacy.extra.push({id,a:record.a,t:record.t,...content(record)})
    else if (['q','chart','arr','n'].some(k=>own(record,k))) old.custom=content(record)
    if (record.previous) old.previous=content(record.previous)
    legacy.songs[id]=old
  }
  return legacy
}

async function digest(data) {
  const buffer=new TextEncoder().encode(JSON.stringify(data))
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),
    x=>x.toString(16).padStart(2,'0')).join('')
}
export async function backup(data) {
  const snapshot=structuredClone(validateData(data))
  return {format:'Levada',version:2,exportedAt:new Date().toISOString(),sha256:await digest(snapshot),data:snapshot}
}
export async function readBackup(raw,catalog) {
  requireValue(typeof raw==='string' && bytes(raw)<=MAX_BACKUP,'Arquivo de backup grande demais.')
  let input
  try { input=JSON.parse(raw.replace(/^\uFEFF/,'')) } catch { throw new Error('O arquivo não é um JSON válido.') }
  if (input?.format!=='Levada') return migrateV9(input,catalog)
  requireValue(input.version===2,'Esta versão do backup não é compatível.')
  const data=validateData(input.data)
  requireValue(input.sha256===await digest(data),'O conteúdo do backup mudou ou está incompleto.')
  return data
}

// Uma edição simultânea só disputa o campo que as duas pessoas alteraram.
// A exclusão de uma música própria compete com qualquer edição da música.
export function mergeSongs(base,local,remote,decisions={}) {
  const conflicts=[]
  function choose(before,left,right,path) {
    if (same(left,right) || same(before,right)) return left
    if (same(before,left)) return right
    const [id,key]=path
    const canSplit=(!key && !(userId(id) && (!left || !right))) || key==='checked' || key==='timings'
    if (canSplit && path.length<3) {
      const out={}
      for (const name of new Set([...Object.keys(before||{}),...Object.keys(left||{}),...Object.keys(right||{})])) {
        const picked=choose(before?.[name],left?.[name],right?.[name],[...path,name])
        if (picked!==undefined) out[name]=picked
      }
      return Object.keys(out).length ? out : undefined
    }
    const token=path.join('.')
    if (decisions[token]==='remote') return right
    if (decisions[token]!=='local') conflicts.push({id,key,token,local:left,remote:right})
    return left
  }
  const songs={}
  for (const id of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])) {
    const picked=choose(base[id],local[id],remote[id],[id])
    if (picked!==undefined) songs[id]=picked
  }
  return {songs,conflicts}
}

export function editRecord(record,patch) {
  const updated={...record,...patch}
  for (const key of Object.keys(updated)) if (updated[key]===undefined) delete updated[key]
  const previous=select(record,fields)
  if (same(previous,select(updated,fields))) return updated
  updated.previous=previous
  const checks={...record.checked}
  const timings={...record.timings}
  for (const [field,tab,check] of [['q','cola',0],['chart','cifra',1],['guitar','guitarra',2],['arr','arranjo',0]]) {
    if (record[field]!==updated[field]) {
      delete checks[check]
      delete timings[tab]
    }
  }
  delete checks[3]
  updated.checked=checks
  updated.timings=timings
  return updated
}

export function validateEditions(songs) {
  requireValue(plain(songs) && Object.keys(songs).length<=167 && bytes(songs)<=MAX_LIBRARY)
  function version(entry,alternate=false) {
    keys(entry,['text','notice','label','partial','guide',...(alternate?['key']:['variants','hints'])])
    requireValue(validString(entry.text) && entry.text.trim().length>0 && bytes(entry)<=MAX_SONG)
    if (own(entry,'notice')) requireValue(validString(entry.notice,2500))
    if (own(entry,'guide')) requireValue(!!safeLink(entry.guide))
    if (own(entry,'label') || alternate) requireValue(validString(entry.label,120) && entry.label.length>0)
    if (own(entry,'partial')) requireValue(typeof entry.partial==='boolean')
    if (alternate) requireValue(validString(entry.key,48) && /^[a-z0-9-]+$/.test(entry.key) && entry.key!=='principal')
  }
  for (const [id,score] of Object.entries(songs)) {
    requireValue(catalogId(id))
    version(score)
    if (own(score,'hints')) {
      requireValue(plain(score.hints) && Object.keys(score.hints).length<=120)
      for (const [row,value] of Object.entries(score.hints)) requireValue(/^[1-9]\d{0,2}$/.test(row) &&
        validString(value,140) && value.trim().length>0 && !/[:\r\n]/.test(value))
    }
    if (own(score,'variants')) {
      requireValue(Array.isArray(score.variants) && score.variants.length<=12)
      for (const entry of score.variants) version(entry,true)
      requireValue(new Set(score.variants.map(v=>v.key)).size===score.variants.length)
    }
  }
  return songs
}
