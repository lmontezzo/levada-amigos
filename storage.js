import {LocalLibrary} from './local.js'

// A edição aberta nunca deve iniciar uma conexão de conta.
export const localOnly=true
export class Library extends LocalLibrary {
  constructor(catalog) { super(catalog,'levada-amigos') }
  async editions() {
    if (typeof publicEditions!=='undefined') return publicEditions
    if (document.querySelector('script[data-repertoire]')) throw new Error('Repertório indisponível.')
    return {}
  }
}
export const Synchronizer=null
