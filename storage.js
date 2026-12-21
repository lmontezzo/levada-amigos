import {LocalLibrary} from './local.js'

// A edição aberta nunca deve iniciar uma conexão de conta.
export const localOnly=true
export class Library extends LocalLibrary {
  constructor(catalog) { super(catalog,'levada-amigos') }
}
export const Synchronizer=null
