'use strict';
(()=>{
const el=id=>document.getElementById(id)
const storage=appStore
const owned=k=>/^(customCategories|salaryRule|monatsblick|novemberBackup|novemberRestored|(?:invested|pension)\.[01]\.\d{4}\.\d{1,2}|dkb\.[\d.]+)$/.test(k)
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
 const custom=Object.hasOwn(obj,'customCategories')?JSON.parse(obj.customCategories):[]
 if(!validCategories(custom))throw Error()
 for(const [k,v] of Object.entries(obj)){
  if(!owned(k)||typeof v!=='string')throw Error()
  if(k==='customCategories')continue
  if(k==='monatsblick'||k==='novemberBackup'){
   const rows=JSON.parse(v)
   if(!Array.isArray(rows))throw Error()
   for(const r of rows){
    if(![0,1].includes(r.a)||!Number.isSafeInteger(r.v)||!Number.isInteger(r.c)||r.c<0||r.c>=builtInCount+custom.length||typeof r.name!=='string'||typeof r.key!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.d)||new Date(r.d).toISOString().slice(0,10)!==r.d)throw Error()
    signature(r)
    if(!/^\d{4}-\d{2}$/.test(budgetMonth(r)))throw Error()
   }
  }else if(k==='salaryRule'?!['next','current','manual'].includes(v):k.startsWith('dkb.')?!/^[01]$/.test(v):(k.startsWith('invested.')||k.startsWith('pension.'))?!/^\d+$/.test(v):v!=='yes')throw Error()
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
async function decrypt(blob,password){
 if(!blob||blob.size>25000000||await blob.slice(0,5).text()!==magic)throw Error()
 const a=new Uint8Array(await blob.arrayBuffer())
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:a.slice(21,33)},await keyFor(password,a.slice(5,21)),a.slice(33))
 return JSON.parse(new TextDecoder().decode(plain))
}
const prefs=el('prefs'),link=el('downloadFile'),pass=el('secret'),legacy=el('legacyPassword'),msg=el('feedback')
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
function listCategories(){
 const list=el('customList')
 list.replaceChildren()
 customNames.forEach((name,i)=>{
  if(defaults.some(n=>n.toLowerCase()===name.toLowerCase()))return
  const row=document.createElement('div')
  row.innerHTML='<span></span><button>Bearbeiten</button><button>Löschen</button>'
  row.firstChild.style.borderLeft='5px solid '+colors[builtInCount+i]
  row.firstChild.textContent=name
  row.children[1].onclick=()=>editCategory(i,false)
  row.children[2].onclick=()=>editCategory(i,true)
  list.append(row)
 })
}
function editCategory(i,remove){
 const name=customNames[i],id=builtInCount+i
 const dialog=el('categoryDialog'),input=el('editName'),target=el('moveCategory')
 const used=r=>r.c===id||r.mode===refundModes[id]
 const count=data.filter(used).length
 el('categoryTitle').textContent=remove?'„'+name+'“ löschen?':'Kategorie bearbeiten'
 el('categoryHint').textContent=remove?'Wähle eine Ersatzkategorie. '+(count?'Zugeordnete Buchungen einschließlich Erstattungen werden verschoben ('+count+').':'Aktuell sind keine Buchungen zugeordnet.'):'Der Name ändert sich für alle zugehörigen Buchungen auf beiden Konten.'
 input.disabled=remove
 target.disabled=!remove
 target.required=remove
 input.parentElement.hidden=remove
 input.value=name
 target.parentElement.hidden=!remove
 target.replaceChildren(new Option('Kategorie auswählen …',''))
 if(remove)target.add(new Option('Zu prüfen','review'))
 if(remove)cats.forEach((label,j)=>{if(![id,5,etf].includes(j))target.add(new Option(label,j))})
 const submit=el('categorySubmit'),error=el('categoryError')
 error.textContent=''
 submit.disabled=remove
 target.onchange=()=>{submit.disabled=remove&&!target.value}
 submit.textContent=remove?(count?'Verschieben und löschen':'Löschen'):'Speichern'
 submit.className=remove?'danger':''
 el('editCategoryForm').onsubmit=e=>{
  e.preventDefault()
  const next=customNames.slice()
  if(remove){
   if(!target.value){error.textContent='Bitte eine Ersatzkategorie wählen.';return}
   next.splice(i,1)
  }else{
   next[i]=input.value.trim().replace(/\s+/g,' ').normalize('NFC')
   if(!validCategories(next)){error.textContent='Bitte einen gültigen, noch freien Namen eingeben.';return}
  }
  // Removing an array entry shifts all later category and refund IDs.
  const review=target.value==='review'
  const replacement=review?4:Number(target.value)
  const shift=n=>n===id?(replacement>id?replacement-1:replacement):n>id?n-1:n
  function move(r){
   const copy={...r,c:shift(r.c)}
   const refund=refundModes.indexOf(r.mode)
   if(refund>=id)copy.mode=refundModes[shift(refund)]
   if(review&&r.c===id){
    copy.pendingCategory=true
    delete copy.manual
    delete copy.learned
    delete copy.patternLearned
   }
   if(review&&refund===id){
    copy.pendingRefund=true
    delete copy.inferredMode
   }
   return copy
  }
  const changed=remove?data.map(move):data
  const writes={customCategories:JSON.stringify(next)}
  if(remove&&baseline!==undefined)writes.monatsblick=JSON.stringify(changed)
  if(remove&&storage.novemberBackup)writes.novemberBackup=JSON.stringify(JSON.parse(storage.novemberBackup).map(move))
  const previous=[]
  try{
   if(storage.monatsblick!==baseline||storage.customCategories!==JSON.stringify(customNames))throw Error()
   for(const [key,value] of Object.entries(writes)){
    const old=storage.getItem(key)
    storage.setItem(key,value)
    previous.push([key,old])
   }
  }catch{
   for(const [key,value] of previous.reverse())storage.setItem(key,value)
   error.textContent='Änderung nicht gespeichert. Bitte neu laden.'
   return
  }
  baseline=storage.monatsblick
  data=changed
  customNames.splice(0,customNames.length,...next)
  cats.length=colors.length=builtInCount
  customNames.forEach(addCategoryLabel)
  refundModes.length=cats.length
  reviewIndex=cats.length
  colors[reviewIndex]='#e89b32'
  category=null
  undoState=null
  clearLink()
  markSaved()
  refreshTimes()
  listCategories()
  el('categoryStatus').textContent=remove?'„'+name+'“ gelöscht.':'Name gespeichert.'
  dialog.close()
  render()
 }
 dialog.showModal()
}

listCategories()
el('addCategory').onsubmit=e=>{
 e.preventDefault()
 const input=el('categoryName'),info=el('categoryStatus')
 const name=input.value.trim().replace(/\s+/g,' ').normalize('NFC')
 const next=[...customNames,name]
 if(!name||/[<>]/.test(name)){info.textContent='Bitte einen Namen ohne spitze Klammern eingeben.';return}
 if(!validCategories(next)){info.textContent='Diese Kategorie gibt es bereits.';return}
 try{
  if((storage.getItem('customCategories')||'[]')!==JSON.stringify(customNames))throw Error()
  storeValue('customCategories',JSON.stringify(next))
 }catch{info.textContent='Speichern fehlgeschlagen. Bitte neu laden.';return}
 clearLink()
 customNames.push(name)
 if(category===reviewIndex)category++
 addCategoryLabel(name)
 reviewIndex=cats.length
 colors[reviewIndex]='#e89b32'
 refundModes.push('refund-'+(cats.length-1))
 input.value=''
 listCategories()
 info.textContent='„'+name+'“ hinzugefügt.'
 el('exportFile').disabled=false
 refreshTimes()
 render()
}
window.openSettings=()=>{
 refreshTimes()
 el('info').textContent=storage.monatsblick?JSON.parse(storage.monatsblick).length+' Buchungen auf diesem Gerät':'Importiere eine CSV oder stelle ein Backup wieder her.'
 el('exportFile').disabled=!storage.monatsblick&&customNames.length===defaults.length
 prefs.showModal()
}
function clearLink(){
 if(link.href)URL.revokeObjectURL(link.href)
 link.removeAttribute('href')
 link.hidden=true
}
prefs.onclose=()=>{clearLink();legacy.hidden=true;pass.value=msg.textContent=el('restoreFile').value=''}
el('exportFile').onclick=async()=>{
 clearLink()
 try{
  const obj={monatsblick:"[]",...snapshot()}
  validate(obj)
  const blob=new Blob([JSON.stringify(obj)],{type:'application/octet-stream'})
  if(!prefs.open)return
  link.href=URL.createObjectURL(blob)
  link.download='Haushaltsbuch-'+new Date().toISOString().replace(/[:.]/g,'-')+'.hbb'
  link.hidden=false
  msg.textContent='Unverschlüsseltes Backup bereit. Tippe auf „Backup in Dateien sichern“.'
 }catch{msg.textContent='Sicherung fehlgeschlagen. Daten unverändert.'}
}
link.onclick=()=>{storage.lastExport=Date.now();refreshTimes();remind()}
el('restoreFile').onchange=()=>{
 pass.value=''
 legacy.hidden=true
 msg.textContent=''
}
el('restoreBtn').onclick=async()=>{
 try{
  const file=el('restoreFile').files[0]
  if(!file||file.size>25000000)throw Error()
  const encrypted=await file.slice(0,5).text()===magic
  if(encrypted&&!pass.value){
   legacy.hidden=false
   pass.focus()
   msg.textContent='Dieses ältere Backup benötigt sein bisheriges Passwort. Danach erneut prüfen.'
   return
  }
  const obj=encrypted?await decrypt(file,pass.value):JSON.parse(await file.text())
  const n=validate(obj)
  if(!prefs.open||!confirm(n+' Buchungen wiederherstellen? Vorhandene Daten beider Konten werden ersetzt.'))return
  const old=snapshot()
  try{replace(obj)}catch{replace(old);msg.textContent='Zu wenig Speicher. Wiederherstellung abgebrochen.';return}
  markSaved()
  location.reload()
 }catch{msg.textContent=legacy.hidden?'Bitte eine gültige Backup-Datei wählen.':'Datei oder Passwort ungültig. Bitte prüfen.'}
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
      if(prompt.returnValue==='backup'){el('exportFile').focus();return}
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
