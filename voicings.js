// Posições de acompanhamento em E A D G B E, da 6ª à 1ª corda.
// A letra x indica uma corda abafada. Os desenhos não transcrevem uma gravação.
// Só a consulta interna usa grafia única para notas enarmônicas.
const pitches=['C','C#','D','Eb','E','F','F#','G','G#','A','Bb','B']
const natural={C:0,D:2,E:4,F:5,G:7,A:9,B:11}
function pitch(note) {
  return (natural[note[0]]+(note[1]==='#'?1:note[1]==='b'?-1:0)+12)%12
}

// Convenções destas colas: 9 acrescenta a nona, 7(9) inclui a sétima menor.
// 2 e 4 suspendem a terça. O sinal + em 5+ altera a quinta e em 7+ indica 7M.
const aliases={
  maj:'',M:'',min:'m','2':'sus2','4':'sus4',sus:'sus4',
  add9:'9',madd9:'m9','7+':'7M',maj7:'7M',M7:'7M','Δ7':'7M',
  'm(7M)':'m7M',mMaj7:'m7M',mmaj7:'m7M',
  '7(4)':'7sus4','4(7)':'7sus4','4(7/9)':'7(4/9)','7/4(9)':'7(4/9)',aug:'5+','+':'5+',
  '7/9':'7(9)','7/9+':'7(9+)','7(#9)':'7(9+)','7#9':'7(9+)',
  'm7(b5)':'m7(5-)',m7b5:'m7(5-)','ø':'m7(5-)','ø7':'m7(5-)',
  // A tríade é o núcleo comum. A sétima diminuta só entra se indicada.
  '°':'dim','º':'dim','°7':'dim7','º7':'dim7'
}

// Formas de Mi e de Lá. O zero deslocado é a casa da pestana.
const movable={
  '':['022100','x02220'],m:['022000','x02210'],
  '5':['022xxx','x022xx'],'7':['020100','x02020'],
  '7M':['021100','x02120'],m7:['020000','x02010'],m7M:['021000','x02110'],
  sus4:['022200','x02230'],'7sus4':['020200','x02030'],
  '6':['02x12x','x02222'],m6:['022020','x02212'],
  '5+':['0x2110','x0322x'],dim:['0120xx','x0121x'],
  dim7:['012020','x01212'],'m7(5-)':['0100xx','x0101x']
}

// Preferência por cordas soltas, pestanas curtas e todas as notas indicadas.
// "m5" e "11" isolado admitem leituras diferentes nas cifras disponíveis.
const fixed={
  C:'x32010',D:'xx0232',G:'320003',Dm:'xx0231',D5:'xx023x',
  B7:'x21202',D7:'xx0212',G7:'320001',Dm7:'xx0211',
  C7M:'x32000',D7M:'xx0222',F7M:'xx3210',G7M:'320002',
  Dm7M:'xx0221',D6:'xx0202',E6:'022120',G6:'320000',
  'A5+':'x03221','B5+':'x2100x','G5+':'321003',
  Csus2:'x30033',Esus2:'024400',Fsus2:'xx3011',Gsus2:'3x0233',
  Csus4:'x33011',Dsus4:'xx0233',Gsus4:'330013',
  B7sus4:'x24200',D7sus4:'xx0213','F#m7(5-)':'2x221x',
  A9:'x02420',Bb9:'x10311',B9:'x21422',C9:'x32033',
  D9:'xx0252',E9:'022102',F9:'xx3213',G9:'320203',
  Am9:'x02410',Cm9:'x31033',Dm9:'x53250',Em9:'024000',Fm9:'xx3113',
  'Bbadd#11':'x13330','F5(9)':'xx3011','D4(9)':'xx0055',
  'B9(11+)':'76466x','C9(11+)':'x32032','F7M(11+)':'122211',
  'A7(9)':'x05600','C7(9)':'x32333','D7(9)':'x54555',
  'E7(9)':'x76777','Eb7(9)':'x65666','A7(9+)':'545550','E7(9+)':'020133',
  'Am7(9)':'x05500','Em7(9)':'020002','G7(13-)':'353443',
  'A4(6)':'x02232','A7(4/9)':'x00000','E7(4/9)':'020202','G7(4/9)':'330211',Bbm11:'666668',
  'A7(13)':'x02022','A7(13-)':'x02021','F#m6-':'2x0222',Fdim:'xx3101',

  // O baixo da barra precisa soar abaixo de todas as outras notas do acorde.
  'A/C#':'x42220','A/D':'xx0220','A/E':'002220','A/G':'302220',
  'A7/C#':'x42223','A7M/E':'002120','A9/B':'x22220','A9/C#':'x42200',
  'A9/D':'x57600','A9/Eb':'x67600','A9/G#':'442200',
  'Am/E':'002210','Am/F#':'202210','Am/G':'302210','Am7/G':'302010',
  'Am7(9)/G':'332200','B/Eb':'x6444x','B7/A':'x01202','B7M/Bb':'66444x',
  'Bm/A':'x00202','Bm/F#':'224432','Bm/G':'320002','Bm/G#':'4544xx',
  'C/B':'x22010','C/Bb':'x12010','C/E':'032010','C/G':'332010',
  'C5/G':'3355xx','C7/G':'3x2310','C#5/G#':'4466xx','C#m/G#':'446654',
  'D/A':'x00232','D/C#':'x44232','D/F#':'200232','D/G':'300232',
  'D5/A':'x0023x','D7/F#':'200212','D9(11)/A':'x02032',
  'Dm/A':'x00231','Dm/C':'x30231','Dm/F':'xx3231','Dm9/A':'x03230',
  'E/A':'x02100','E/G#':'422100','E7/G#':'420100','E9/A':'x02102',
  'Em/D':'xx0000','Em/Eb':'xx1000','F/A':'x03211','F/C':'x33211',
  'F6/A':'x00211','F7M/A':'x03210','Fm/G#':'xx6564',
  'F#m/A':'x04222','F#m/E':'002222','F#m/Eb':'xx1222','F#m7(11)/E':'022222',
  'G/A':'x00003','G/B':'x20003','G/C':'x30003','G/D':'xx0003',
  'G/E':'020000','G/F':'120003','Gsus4/B':'x20013','Gsus4/D':'xx0013',
  'G6/A':'x00000','Gm/Bb':'x10033','G#/C':'x3111x'
}

function frets(shape,offset=0) {
  return Array.from(shape,c=>c==='x'?null:Number(c)+offset)
}

/** Seis casas, da grave à aguda. Retorna null para grafias ou baixos sem forma segura. */
export function voicing(symbol) {
  if(typeof symbol!=='string'||symbol.length>48) return null
  const text=symbol.trim().replaceAll('♭','b').replaceAll('♯','#')
  const parts=text.match(/^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/)
  if(!parts||/\/[A-G]/.test(parts[2])) return null
  const root=pitch(parts[1])
  const quality=Object.hasOwn(aliases,parts[2])?aliases[parts[2]]:parts[2]
  const bass=parts[3]?pitch(parts[3]):root
  const key=pitches[root]+quality+(root===bass?'':'/'+pitches[bass])
  if(Object.hasOwn(fixed,key)) return frets(fixed[key])
  if(bass!==root) return null
  const onE=(root+8)%12,onA=(root+3)%12,onD=(root+10)%12
  if(quality==='sus2') return onD<onA?frets('xx0230',onD):frets('x02200',onA)
  if(!Object.hasOwn(movable,quality)) return null
  const [e,a]=movable[quality]
  return onE<onA?frets(e,onE):frets(a,onA)
}
