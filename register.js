if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./offline.js',{scope:'./',updateViaCache:'none'})
    .then(()=>navigator.serviceWorker.ready)
    .then(()=>{
      const status=document.querySelector('#syncStatus')
      status.dataset.offline='ready'
      if (!status.classList.contains('attention')) {
        const text=status.querySelector('span')
        if (text) text.textContent='Disponível offline · Ajustes neste navegador'
      }
    })
    .catch(()=>{ /* A leitura continua disponível pela rede. */ })
}
