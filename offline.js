const version='b526553b08ed8e70005d4f10c6c0d0bd84b0621dbd3ea200d9fa94726d608a7c',files={"app.js":"58f4a174648957e5953faedd5d9d18dae96b60377f51634e421432606cfe167a","local.js":"972af3dd191679aa93e47a0068b68453d1a08445b937d0ae39da98ee696b13ad","model.js":"71f309093c183691724cf17bbf77c747c9362c4db31bc386344ebfa064badfc4","charts.js":"508a0d2fbab2d9f696c12ebea6fb7bcef7960c398f2505ca43a6e32fbd04dc9f","dialogs.js":"f5e2aea12422d1c42627afcddf65b48ca6ad39ac74ce556e781dd9ddb3176cd8","tempo.js":"585d1a5d0d94b6a8c96fec3bdc5086b22a6f9f9cb5a97e7531df1691fbf90d7e","diagrams.js":"9ee9f8f618d6da0bb62d98e113991c9c7d21a0bf39c607da9714325c93c2a7e5","voicings.js":"c8e928075b37440ff99fb3b8516d93269b81445c48e2da5414a57de1b9a8a911","repertoire.js":"ab8301246c040b62cc3717a72d1f83809300eb69ffca6af2722632ac9224d380","rhythm.js":"adc7c4ad0a9e64d737546c2d4fbfabe375af4075931d81c235d4864952f44a52","art.svg":"d3679b7dfc6fd29ebdcba7ebacb8535c99e638dc72f7631be27609c839c2c8b6","pick.svg":"1ceac80738180d0bab7ff799e40a88f8fb65c2ce515c1d48c5a48e36a34837d3","index.html":"f39995198b54f27e950ecbd823ddf85fe4ccfb62a68a00e34403ca65df0bdb82","style.css":"7db5cb94aa885f87927486b3a89c1e5bba56a975e8541098043e083ed5032b35","storage.js":"6f22a72d0f0022b6b345588a1745233ca04637b39efa7bc68fda990cc3acff74","register.js":"2aca7790682d79b707641fcacb0819ab3def3a3c63d2ea73ad947d5a1020e6cd","catalog.js":"76c926ce41b4f54e83cbe331f10cddf37c1d216deae65aa97f78a2362b4767a3"}
// O build insere a versão e a lista exata de arquivos públicos neste módulo.
// O cache nunca recebe consultas, arquivos importados, respostas de API ou links externos.
const root=new URL(self.registration.scope)
const prefix='levada-amigos:'+root.pathname+':'
const name=prefix+version
const urlOf=file=>new URL(file,root).href

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(name)
    await Promise.all(Object.entries(files).map(async([file,hash])=>{
      const url=urlOf(file)
      const response=await fetch(url,{cache:'reload',credentials:'omit',redirect:'error'})
      if (!response.ok) throw new Error('Edição incompleta.')
      const content=await response.clone().arrayBuffer()
      const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',content))
      const actual=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')
      if (actual!==hash) throw new Error('O repertório está sendo atualizado.')
      await cache.put(url,response)
    }))
  })())
})

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const old=(await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==name)
    await Promise.all(old.map(key=>caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url)
  if (req.method!=='GET' || url.origin!==root.origin || !url.pathname.startsWith(root.pathname)) return
  const file=url.pathname.slice(root.pathname.length)||'index.html'
  if (!Object.hasOwn(files,file)) return
  event.respondWith((async()=>{
    const response=await (await caches.open(name)).match(urlOf(file))
    return response || fetch(req)
  })())
})
