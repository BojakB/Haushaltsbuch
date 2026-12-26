'use strict'
const manager=document.getElementById('manager')
const panel=document.getElementById('managerBody')
let undoState=null
function showPanel(title,html){
 document.getElementById('managerTitle').textContent=title
 panel.innerHTML=html
 if(!manager.open){manager.showModal();manager.scrollTop=0}
}
function ledger(rows){
 return '<div class="ledger">'+rows.map(r=>'<div><small>'+r.d.split('-').reverse().join('.')+'</small><span class="row"><span>'+titleOf(r)+'</span><b>'+money(r.v)+'</b></span>'+purposeText(r)+'</div>').join('')+'</div>'
}
function buckets(rows,key){
 const map=new Map()
 for(const r of rows){
  const k=key(r)
  if(!map.has(k))map.set(k,[])
  map.get(k).push(r)
 }
 return Array.from(map.values())
}
function batches(){
 return buckets(data,r=>JSON.stringify([r.a,r.batch||null])).reverse()
}
function sampleImport(which){
 if(!demo&&!data.every(r=>r.sample))return
 const periods=which===1?[1,2]:[2,3]
 const csv='Buchungsdatum;Betrag (EUR);Zahlungsempfänger;Verwendungszweck\n'+periods.map(m=>
 '01.0'+m+'.2026;-'+(m===3?110:100)+',00;Stadtwerke;Strom\n05.0'+m+'.2026;-20,00;REWE;Test\n').join('')
 const transfer=new DataTransfer()
 transfer.items.add(new File([csv],'Beispiel-'+which+'.csv',{type:'text/csv'}))
 file.files=transfer.files
 sampleFile=file.files[0]
 manager.close()
 box.showModal()
 account.value='0'
 account.dispatchEvent(new Event('change'))
}
function importsPanel(){
 const html=batches().map((group,i)=>{
  const r=group[0],legacy=!r.batch
  const days=group.map(x=>x.d).sort()
  const label=legacy?'Altbestand':new Date(r.imported).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})
  const skipped=Number(r.skipped)||0
  return '<article><div class=row><b>'+accounts[r.a]+'</b><small>'+label+'</small></div><p>'+days[0].split('-').reverse().join('.')+' – '+days.at(-1).split('-').reverse().join('.')+'</p><div class=row><span>'+group.length+' Buchungen</span><b>'+money(group.reduce((sum,x)=>sum+x.v,0))+'</b></div>'+
  (skipped?'<p>'+skipped+' bereits vorhandene Buchungen übersprungen</p>':'')+
  '<details><summary>Buchungen ansehen</summary>'+ledger(group)+'</details>'+
  (legacy?'<small>Frühere Importe lassen sich nicht sicher trennen.</small>':'<button class=danger onclick="removeBatch('+i+')">Import rückgängig machen</button>')+'</article>'
 }).join('')
 showPanel('Importverwaltung','<p>Beide Konten · Nach Importzeit sortiert. Der Betrag zeigt die Summe der neu übernommenen Buchungen.</p>'+
 (undoState?'<button onclick="recoverBatch()">Letzte Rücknahme widerrufen</button><p>Verfügbar bis zur nächsten Änderung oder zum Neuladen.</p>':'')+
 (demo||data.every(r=>r.sample)?'<article><b>Mit Beispieldaten testen</b><p>Beide Dateien nacheinander für Privat übernehmen. Der Februar überschneidet sich. Im März erscheint der Fixkostenvorschlag. Entferne beide Testimporte vor dem ersten echten Import.</p><div class=row><button onclick="sampleImport(1)">1 · Jan–Feb</button><button onclick="sampleImport(2)">2 · Feb–Mär</button></div></article>':'')+
 (demo?'<p>Beispieldaten · Noch keine eigenen Importe.</p>':html||'<p>Keine Importe vorhanden.</p>'))
}
function commitRows(next){
 try{
  storeValue('monatsblick',JSON.stringify(next))
 }catch{alert('Speichern fehlgeschlagen. Daten unverändert.');return false}
 data=next
 category=null
 render()
 return true
}
function removeBatch(i){
 const group=batches()[i]
 if(!group?.[0].batch||demo)return
 const before=appStore.monatsblick
 if(before!==baseline){alert('Daten geändert. Bitte neu laden.');return}
 if(!confirm(accounts[group[0].a]+' · '+group.length+' Buchungen dieses Imports samt Änderungen entfernen? Andere Importe bleiben erhalten.'))return
 const removed=new Set(group)
 if(commitRows(data.filter(r=>!removed.has(r)))){
  undoState={before,after:appStore.monatsblick}
  importsPanel()
 }
}
function recoverBatch(){
 if(!undoState||appStore.monatsblick!==undoState.after){alert('Daten inzwischen geändert. Wiederherstellung abgebrochen.');return}
 if(commitRows(JSON.parse(undoState.before))){undoState=null;importsPanel()}
}
function fixedKey(r){
 if(r.v>=0||[5,15].includes(r.c))return null
 const merchant=merchantOf(r)
 const name=(merchant??r.name).trim().toLowerCase().replace(/\s+/g,' ')
 if(!name||name==='buchung'||/^(sumup|klarna|stripe|amazon|apple\.com)/.test(name))return null
 return JSON.stringify([r.a,name,r.c])
}
function monthNumber(r){return Number(r.d.slice(0,4))*12+Number(r.d.slice(5,7))}
function fixedList(){
 const rows=data.filter(r=>r.a===filter&&fixedKey(r)&&r.d.slice(0,7)<=month())
 const results=[]
 for(const group of buckets(rows,fixedKey)){
  group.sort((a,b)=>b.d.localeCompare(a.d))
  const months=buckets(group,monthNumber)
  const recent=[]
  for(const payments of months){
   if(payments.length!==1)break
   const r=payments[0],prev=recent.at(-1)
   if(prev&&monthNumber(prev)-monthNumber(r)!==1)break
   recent.push(r)
  }
  if(!recent.length)continue
  const latest=recent[0],previous=recent[1]
  const decision=group.find(r=>r.fixed===true||r.fixed===false)?.fixed
  if(decision===undefined){
   if(monthNumber(latest)>date.getFullYear()*12+date.getMonth()+1||date.getFullYear()*12+date.getMonth()+1-monthNumber(latest)>1||recent.length<3||[1,6,7,14,16].includes(latest.c))continue
   const [a,b,c]=recent
   const amounts=[a,b,c].map(r=>-r.v)
   const days=[a,b,c].map(r=>Math.min(28,+r.d.slice(8)))
   if(Math.max(...days)-Math.min(...days)>6)continue
   if(Math.abs(b.v-c.v)>Math.max(50,-c.v*.05)||Math.abs(a.v-b.v)>-b.v*.25)continue
  }
  results.push({group,recent,latest,decision,delta:previous?previous.v-latest.v:0})
 }
 return results.sort((a,b)=>a.latest.v-b.latest.v)
}
function decideFixed(i,choice){
 const item=fixedList()[i]
 if(!item||demo)return
 const records=new Set(item.group)
 if(commitRows(data.map(r=>records.has(r)?{...r,fixed:choice}:r)))fixedPanel()
}
function fixedPanel(){
 const list=fixedList()
 const current=list.filter(item=>item.decision===true&&item.latest.d.startsWith(month()))
 const sum=current.reduce((s,item)=>s-item.latest.v,0)
 let html='<p>'+accounts[filter]+' · '+date.toLocaleDateString('de-DE',{month:'long',year:'numeric'})+'</p><article><small>Bestätigte Abbuchungen im gewählten Monat</small><strong class=num>'+money(sum)+'</strong><small>Vor Erstattungen · Bereits in den Ausgaben berücksichtigt</small></article>'+
 '<p>Vorschläge ab drei aufeinanderfolgenden Monaten mit je einer ähnlichen Abbuchung beim selben Empfänger. Erkannt werden monatliche Zahlungen. Die Bestätigung verändert deine Bilanz nicht.</p>'
 function section(state,label){
  const items=list.filter(item=>item.decision===state)
  if(!items.length)return ''
  return '<h3>'+label+' · '+items.length+'</h3>'+items.map(item=>{
   const {latest:r,recent,delta}=item,i=list.indexOf(item)
   return '<article><div class=row><b>'+titleOf(r)+'</b><b>'+money(-r.v)+'</b></div><p>'+cats[r.c]+' · '+recent.length+' Monate in Folge</p>'+
    (!r.d.startsWith(month())?'<p>Zuletzt gebucht im '+r.d.slice(5,7)+'/'+r.d.slice(0,4)+'</p>':'')+
    (delta?'<p class=hint>'+money(Math.abs(delta))+(delta>0?' mehr':' weniger')+' als im vorherigen Buchungsmonat</p>':'')+
    '<details><summary>Verlauf anzeigen</summary>'+ledger(recent)+'</details><div class=row>'+
    (state===true?'':'<button class=active onclick="decideFixed('+i+',true)">Bestätigen</button>')+
    (state===false?'':'<button onclick="decideFixed('+i+',false)">Keine Fixkosten</button>')+'</div></article>'
  }).join('')
 }
 html+=section(undefined,'Zur Prüfung')+section(true,'Bestätigt')+section(false,'Ausgeschlossen')
 if(!list.length)html+='<article>Keine passenden Reihen gefunden.<p>Importiere mehrere Monate und wähle den letzten Monat im Zeitraum aus.</p></article>'
 showPanel('Fixkosten',html)
}
