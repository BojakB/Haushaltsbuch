'use strict';
(()=>{
const el=id=>document.getElementById(id)
const storage=appStore
const owned=k=>/^(salaryRule|monatsblick|novemberBackup|novemberRestored|invested\.[01]\.\d{4}\.\d{1,2}|dkb\.[\d.]+)$/.test(k)
function snapshot(){
 return Object.fromEntries(Object.keys(storage).filter(owned).map(k=>[k,storage.getItem(k)]))
}
el('restartBook').onclick=()=>{
 if(!confirm('Beide Konten auf diesem Gerät vollständig zurücksetzen? Nur mit einer exportierten Sicherung lassen sich die Daten wiederherstellen.'))return
 try{
  replace({})
  storage.removeItem('savedAt')
  storage.removeItem('lastExport')
  location.reload()
 }catch{alert('Zurücksetzen fehlgeschlagen. Bitte den Speicher prüfen.')}
}
function validate(obj){
 if(!obj||!Object.hasOwn(obj,'monatsblick'))throw Error()
 for(const [k,v] of Object.entries(obj)){
  if(!owned(k)||typeof v!=='string')throw Error()
  if(k==='monatsblick'||k==='novemberBackup'){
   const rows=JSON.parse(v)
   if(!Array.isArray(rows))throw Error()
   for(const r of rows){
    if(![0,1].includes(r.a)||!Number.isSafeInteger(r.v)||!Number.isInteger(r.c)||!cats[r.c]||typeof r.name!=='string'||typeof r.key!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.d)||new Date(r.d).toISOString().slice(0,10)!==r.d)throw Error()
    signature(r)
    if(!/^\d{4}-\d{2}$/.test(budgetMonth(r)))throw Error()
   }
  }else if(k==='salaryRule'?!['next','current','manual'].includes(v):k.startsWith('dkb.')?!/^[01]$/.test(v):k.startsWith('invested.')?!/^\d+$/.test(v):v!=='yes')throw Error()
 }
 return JSON.parse(obj.monatsblick).length
}
function replace(obj){
 for(const k of Object.keys(snapshot()))storage.removeItem(k)
 for(const [k,v] of Object.entries(obj))storage.setItem(k,v)
}
const encoder=new TextEncoder()
const magic='HBB22'
async function keyFor(password,salt){
 const base=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function encrypt(obj,password){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},await keyFor(password,salt),encoder.encode(JSON.stringify(obj)))
 return new Blob([magic,salt,iv,bytes],{type:'application/octet-stream'})
}
async function decrypt(blob,password){
 if(!blob||blob.size>25000000||await blob.slice(0,5).text()!==magic)throw Error()
 const a=new Uint8Array(await blob.arrayBuffer())
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:a.slice(21,33)},await keyFor(password,a.slice(5,21)),a.slice(33))
 return JSON.parse(new TextDecoder().decode(plain))
}
const prefs=el('prefs'),link=el('downloadFile'),pass=el('secret'),repeat=el('repeatSecret'),msg=el('feedback')
function remind(){
 el('reminder').textContent=!storage.monatsblick?'Noch keine Buchungen':Date.now()-Number(storage.lastExport||0)>2592000000?'Backup empfohlen':'Nur auf diesem Gerät'
}
remind()
function when(t){
 return new Date(+t).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})
}
function age(t){
 const minutes=Math.floor((Date.now()-t)/60000)
 if(minutes<1)return 'Gerade eben'
 const [n,unit]=minutes<60?[minutes,'minute']:minutes<1440?[Math.floor(minutes/60),'hour']:[Math.floor(minutes/1440),'day']
 return new Intl.RelativeTimeFormat('de-DE').format(-n,unit)
}
function refreshTimes(){
 el('savedTime').textContent=storage.savedAt?when(storage.savedAt):storage.monatsblick?'Bisher unbekannt · ab der nächsten Änderung':'Noch keine eigenen Daten'
 el('exportTime').textContent=storage.lastExport?age(+storage.lastExport)+' · '+when(storage.lastExport):'Noch kein Download erfasst'
}
setInterval(()=>{if(prefs.open)refreshTimes()},30000)
window.openSettings=()=>{
 refreshTimes()
 el('info').textContent=storage.monatsblick?JSON.parse(storage.monatsblick).length+' Buchungen auf diesem Gerät':'Importiere eine CSV oder stelle ein Backup wieder her.'
 el('exportFile').disabled=!storage.monatsblick
 prefs.showModal()
}
function clearLink(){
 if(link.href)URL.revokeObjectURL(link.href)
 link.removeAttribute('href')
 link.hidden=true
}
prefs.onclose=()=>{clearLink();pass.value=repeat.value=msg.textContent=el('restoreFile').value=''}
el('exportFile').onclick=async()=>{
 clearLink()
 if(pass.value.length<12||pass.value!==repeat.value){msg.textContent='Mindestens 12 Zeichen und zwei gleiche Passwörter erforderlich.';return}
 try{
  const obj=snapshot(),pw=pass.value
  validate(obj)
  msg.textContent='Sicherung wird verschlüsselt …'
  const blob=await encrypt(obj,pw)
  validate(await decrypt(blob,pw))
  if(!prefs.open)return
  link.href=URL.createObjectURL(blob)
  link.download='Haushaltsbuch-'+new Date().toISOString().replace(/[:.]/g,'-')+'.hbb'
  link.hidden=false
  msg.textContent='Jetzt auf den Download tippen und die Datei in iCloud Drive sichern. Prüfe, ob sie in „Dateien“ vorhanden ist.'
 }catch{msg.textContent='Sicherung fehlgeschlagen. Daten unverändert.'}
}
link.onclick=()=>{storage.lastExport=Date.now();refreshTimes();remind()}
el('restoreBtn').onclick=async()=>{
 try{
  const obj=await decrypt(el('restoreFile').files[0],pass.value)
  const n=validate(obj)
  if(!prefs.open||!confirm(n+' Buchungen wiederherstellen? Vorhandene Daten beider Konten werden ersetzt.'))return
  const old=snapshot()
  try{replace(obj)}catch{replace(old);msg.textContent='Zu wenig Speicher. Wiederherstellung abgebrochen.';return}
  markSaved()
  location.reload()
 }catch{msg.textContent='Datei oder Passwort ungültig. Bitte prüfen.'}
}
const status=el('offlineState'),check=el('checkVersion')
async function offline(){
 if(location.hostname.endsWith('preview.chatgpt.site')){
  status.textContent='Entwicklungsvorschau · Backup hier erstellen. Offline-Modus erst auf der festen Adresse.'
  check.hidden=true;return
 }
 try{
  const reg=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
  const ready=()=>{status.textContent=reg.waiting?'Update verfügbar. Bitte vorher ein Backup erstellen.':'Offline bereit · Daten bleiben lokal.';check.textContent=reg.waiting?'Update installieren':'Updates prüfen'}
  navigator.serviceWorker.ready.then(ready)
  reg.onupdatefound=()=>{const worker=reg.installing;worker.onstatechange=()=>{if(worker.state==='installed')setTimeout(ready,300);if(worker.state==='redundant')status.textContent='Offline-Installation fehlgeschlagen.'}}
  check.onclick=async()=>{
   try{
    if(reg.waiting){
     const prompt=el('updatePrompt')
     refreshTimes()
     el('ageNotice').textContent='Letzter Backup-Download · '+el('exportTime').textContent
     prompt.returnValue='cancel'
     prompt.onclose=()=>{
      if(prompt.returnValue==='backup'){pass.focus();return}
      if(prompt.returnValue!=='install'||!reg.waiting)return
      navigator.serviceWorker.oncontrollerchange=()=>location.reload()
      reg.waiting.postMessage('update')
     }
     prompt.showModal()
    }
    else{await reg.update();ready()}
   }catch{status.textContent='Updateprüfung nicht möglich.'}
  }
 }catch{status.textContent='Offline-Modus nicht verfügbar.'}
}
offline()
})()
