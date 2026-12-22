const version='967d21e09db37c9beb2b8fefc2564e921ca469af33663a4f5c9afe62d6425dfc',files={"app.js":"39a9b8cd93b23f6ed352a7a6a4518a0328c8bfd9003d45e53ef907cf8587496d","local.js":"972af3dd191679aa93e47a0068b68453d1a08445b937d0ae39da98ee696b13ad","model.js":"71f309093c183691724cf17bbf77c747c9362c4db31bc386344ebfa064badfc4","charts.js":"7c832cd5cff13ca70e0daa608a5b26296e27a25d7e6b9624bd729a05a4d02cfe","dialogs.js":"dcaa1e6b97cd2566fb3840688df4ad0c4301d3d8cb252a653d4fae8c01f23818","tempo.js":"585d1a5d0d94b6a8c96fec3bdc5086b22a6f9f9cb5a97e7531df1691fbf90d7e","diagrams.js":"9ee9f8f618d6da0bb62d98e113991c9c7d21a0bf39c607da9714325c93c2a7e5","voicings.js":"c8e928075b37440ff99fb3b8516d93269b81445c48e2da5414a57de1b9a8a911","repertoire.js":"03902a837ec9390d8cb552b41451e7cd7415db6c83fc5137def307d5ddf02a0b","rhythm.js":"09705b4dd4406f95b7d2820be07454bba2512d57e089e8527458f674741881ba","art.svg":"d3679b7dfc6fd29ebdcba7ebacb8535c99e638dc72f7631be27609c839c2c8b6","pick.svg":"1ceac80738180d0bab7ff799e40a88f8fb65c2ce515c1d48c5a48e36a34837d3","index.html":"676f4c6f9abe064382ae234d973a8fc71e8160e77d27f36fb1e5aa475edc393d","style.css":"286a42ac98a29babfe5cf73226a8013c12332f1e6f1863435bf4c7248f24f0d4","storage.js":"096be2b4d22b7cd9ef48b4b6df8e3e4921c33cdce1e0beaf98eae490384621b4","register.js":"2aca7790682d79b707641fcacb0819ab3def3a3c63d2ea73ad947d5a1020e6cd","catalog.js":"f4fa558835709f9c364de0f504a827b46799d01af51696b34c727b5b74d37a4e","editions.js":"af100f5dcfe7bd7facf47c20d9af69ec4ea4f6358086f511c0b2e079ef7fbf62"}
// O build insere a versão e a lista exata de arquivos públicos neste módulo.
// O cache nunca recebe consultas, arquivos importados, respostas de API ou links externos.
const root=new URL(self.registration.scope)
const prefix='levada-amigos:'+root.pathname+':'
const name=prefix+version
const urlOf=file=>new URL(file,root).href

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(name)
    const writes=await Promise.allSettled(Object.entries(files).map(async([file,hash])=>{
      const url=urlOf(file)
      const response=await fetch(url,{cache:'reload',credentials:'omit',redirect:'error'})
      if (!response.ok) throw new Error('Edição incompleta.')
      const content=await response.clone().arrayBuffer()
      const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',content))
      const actual=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')
      if (actual!==hash) throw new Error('O repertório está sendo atualizado.')
      await cache.put(url,response)
    }))
    const failed=writes.find(result=>result.status==='rejected')
    if (failed) {
      await caches.delete(name)
      throw failed.reason
    }
    // Uma aba antiga pode ficar aberta no iPad. A próxima navegação deve
    // receber o catálogo inteiro sem fechar ou interromper essa aba.
    await self.skipWaiting()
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
