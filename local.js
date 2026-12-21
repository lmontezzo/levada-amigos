import {emptyData,migrateV9,toLegacy,validateData,validateSongs,same} from './model.js'

const STATE='principal'
const initial=()=>({v:2,data:emptyData(),paused:false,scope:'',revision:0,base:{},serial:0,syncedAt:0})
const copyOf=(label,data)=>({label,at:Date.now(),data})
function openDatabase(name) {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1)
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('library')
      req.result.createObjectStore('copies',{autoIncrement:true})
    }
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>reject(new Error('Feche a outra aba do Levada e tente novamente.'))
    req.onsuccess=()=>{
      const db=req.result
      db.onversionchange=()=>db.close()
      resolve(db)
    }
  })
}

export function transaction(db,stores,mode,run) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode)
    let value,cause
    tx.oncomplete=()=>resolve(value)
    tx.onabort=()=>reject(cause || tx.error || new Error('A gravação foi interrompida.'))
    const guard=fn=>ev=>{
      try { value=fn(ev.target.result) } catch (e) { cause=e; tx.abort() }
    }
    run(tx,guard)
  })
}

export class LocalLibrary {
  constructor(catalog,namespace='levada') {
    this.namespace=namespace
    this.catalog=catalog
    this.state=initial()
    this.warning=''
    this.changed=()=>{}
  }
  get data() { return this.state.data }
  get writable() { return !!this.db && !this.blocked }
  async open() {
    let legacy
    try { legacy=localStorage.getItem(this.namespace+'1') }
    catch { this.warning='O espelho para a versão anterior está indisponível.' }
    let imported,invalid
    if (legacy!==null && legacy!==undefined) {
      try { imported=migrateV9(JSON.parse(legacy),this.catalog) }
      catch { invalid=true }
    }
    try {
      this.db=await openDatabase(this.namespace)
      this.state=await transaction(this.db,['library','copies'],'readwrite',(tx,guard)=>{
        const store=tx.objectStore('library')
        store.get(STATE).onsuccess=guard(current=>{
          if (current!==undefined) {
            if (current.v!==2) throw new Error('Formato local incompatível.')
            validateData(current.data)
            validateSongs(current.base)
            return current
          }
          const state=initial()
          if (imported) {
            state.data=imported
            // A cópia v9 é imutável, inclui o original exato e fica fora da rotação.
            tx.objectStore('copies').put({...copyOf('Antes da migração v9',imported),raw:legacy},'v9')
          }
          if (invalid) {
            state.paused=true
            state.damagedLegacy=true
            tx.objectStore('copies').put({label:'Arquivo v9 para recuperação',at:Date.now(),raw:legacy},'v9')
          }
          store.add(state,STATE)
          return state
        })
      })
    } catch {
      this.blocked=true
      if (imported) this.state.data=imported
      this.warning='Não consegui abrir o armazenamento. Modo de leitura. Salve um backup antes de continuar.'
    }
    if (this.state.damagedLegacy) this.warning='Não consegui ler os ajustes antigos. Recupere o arquivo v9 em Backup.'
    if (this.writable && typeof BroadcastChannel!=='undefined') {
      this.channel=new BroadcastChannel(this.namespace+'-v2')
      this.channel.onmessage=()=>this.refresh().catch(()=>{this.warning='Reabra o Levada para ver as edições da outra aba.'})
    }
    return this
  }
  async refresh() {
    if (!this.writable) return
    const state=await this.read('library',STATE)
    if (state.serial>this.state.serial) {
      this.state=state
      this.changed('external')
    }
  }
  read(store,key) {
    return transaction(this.db,[store],'readonly',(tx,guard)=>{
      tx.objectStore(store).get(key).onsuccess=guard(item=>item)
    })
  }
  async copies() {
    if (!this.writable) return []
    return transaction(this.db,['copies'],'readonly',(tx,guard)=>{
      const list=[]
      tx.objectStore('copies').openCursor().onsuccess=guard(cursor=>{
        if (!cursor) return list.sort((a,b)=>b.at-a.at)
        const {label,at,data,raw}=cursor.value
        list.push({key:cursor.key,label,at,canRestore:!!data,canDownload:!!raw})
        cursor.continue()
      })
    })
  }
  // Uma transação de leitura e escrita serializa também as outras abas.
  // O callback é síncrono. Em caso de falha, cópia e alteração voltam juntas.
  async commit(mutator,{label='',kind='local'}={}) {
    if (!this.writable) throw new Error('Armazenamento indisponível. Nenhuma alteração salva.')
    let wrote=false
    const state=await transaction(this.db,['library','copies'],'readwrite',(tx,guard)=>{
      const store=tx.objectStore('library')
      store.get(STATE).onsuccess=guard(current=>{
        const before=label?structuredClone(current.data):null
        if (mutator(current)===false) return current
        validateData(current.data)
        if (label) {
          const copies=tx.objectStore('copies')
          copies.add(copyOf(label,before))
          copies.getAllKeys().onsuccess=e=>{
            const older=e.target.result.filter(x=>typeof x==='number').slice(0,-6)
            for(const key of older) copies.delete(key)
          }
        }
        current.serial+=1
        store.put(current,STATE)
        wrote=true
        return current
      })
    })
    if (state.serial>=this.state.serial) this.state=state
    if (wrote) {
      if (!state.damagedLegacy) {
        try { localStorage.setItem(this.namespace+'1',JSON.stringify(toLegacy(this.data,this.catalog))) }
        catch { this.warning='Salvo no Levada. Não há espaço para a cópia compatível com a v9.' }
      }
      this.channel?.postMessage(state.serial)
      this.changed(kind)
    }
    return state
  }
  edit(fn, label='') { return this.commit(state=>fn(state.data),{label}) }
  async replace(data,label='Antes de restaurar',expected) {
    validateData(data)
    const result=await this.commit(state=>{
      if (expected && !same(state.data,expected)) throw new Error('Outra aba alterou os ajustes. Reabra o Backup antes de restaurar.')
      state.data=structuredClone(data)
      if (state.damagedLegacy) { delete state.damagedLegacy; this.warning='' }
    },{label})
    return result.data
  }
  async restore(key) {
    const copy=await this.read('copies',key)
    if (!copy?.data) throw new Error('Cópia indisponível.')
    return this.replace(copy.data,'Antes de recuperar uma cópia')
  }
  close() {
    this.channel?.close()
    this.db?.close()
  }
}
