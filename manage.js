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
 sampleFile=selectedFile=file.files[0]
 document.getElementById('chosen').textContent=sampleFile.name
 manager.close()
 box.showModal()
 account.value='0'
 account.dispatchEvent(new Event('change'))
}
function importsPanel(){
 const count=demo?0:duplicatePairs(data).length
 const skippedPairs=data.filter(r=>r.duplicateSkipped).length
 const html=batches().map((group,i)=>{
  const r=group[0],legacy=!r.batch
  const days=group.map(x=>x.d).sort()
  const label=legacy?'Altbestand':new Date(r.imported).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})
  const skipped=Number(r.skipped)||0
  return '<article><div class=row><b>'+accounts[r.a]+'</b><small>'+label+'</small></div><p>'+days[0].split('-').reverse().join('.')+' – '+days.at(-1).split('-').reverse().join('.')+'</p><div class=row><span>'+group.length+' Buchungen</span><b>'+money(group.reduce((sum,x)=>sum+(x.excluded?0:x.v),0))+'</b></div>'+
  (skipped?'<p>'+skipped+' bereits vorhandene Buchungen übersprungen</p>':'')+
  '<details><summary>Buchungen ansehen</summary>'+ledger(group)+'</details>'+
  (legacy?legacyControls(group,i):'<button class=danger onclick="removeBatch('+i+')">Import rückgängig machen</button>')+'</article>'
 }).join('')
 showPanel('Importverwaltung','<p>Beide Konten · Nach Importzeit sortiert. Der Betrag zeigt die Summe der gewerteten Buchungen.</p>'+
 (count?'<button class="active" onclick="duplicatePanel()">Doppelbuchungen prüfen ('+count+')</button>':'')+
 (skippedPairs?'<button onclick="restorePairs()">Doppelprüfung rückgängig ('+skippedPairs+')</button>':'')+
 (undoState?'<button onclick="recoverBatch()">Letzte Rücknahme widerrufen</button><p>Verfügbar bis zur nächsten Änderung oder zum Neuladen.</p>':'')+
 (demo||data.every(r=>r.sample)?'<article><b>Mit Beispieldaten testen</b><p>Beide Dateien nacheinander für Privat übernehmen. Der Februar überschneidet sich. Im März erscheint der Fixkostenvorschlag. Entferne beide Testimporte vor dem ersten echten Import.</p><div class=row><button onclick="sampleImport(1)">1 · Jan–Feb</button><button onclick="sampleImport(2)">2 · Feb–Mär</button></div></article>':'')+
 (demo?'<p>Beispieldaten · Noch keine eigenen Importe.</p>':html||'<p>Keine Importe vorhanden.</p>'))
}
function commitRows(next,keepFilter=false){
 try{
  storeValue('monatsblick',JSON.stringify(next))
 }catch{alert('Speichern fehlgeschlagen. Daten unverändert.');return false}
 data=next
 if(!keepFilter)category=null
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
function isCongstar(r){
 if(r.v>=0||r.c!==8)return false
 const purpose=r.key?JSON.parse(r.key.slice(0,r.key.lastIndexOf('#')))[4]:''
 return /\bcong[\s-]*star\b/i.test(r.name+' '+(purpose||''))
}
// Distinguish shared household contributions from unrelated transfers to the same payee.
function householdSeries(r){
 if(r.v>=0||!r.key||[5,15].includes(r.c))return ''
 const purpose=JSON.parse(r.key.slice(0,r.key.lastIndexOf('#')))[4]||''
 const text=purpose.toLowerCase().replace(/[^a-z0-9äöüß]+/g,' ').trim()
 if(/\bmiete (?:und )?(?:einkauf|essen)\b/.test(text))return 'Miete und Einkauf / Essen'
 if(/\behe ?geld\b/.test(text))return 'Ehegeld'
 return ''
}
function isWellhub(r){
 if(r.v>=0||r.c!==9)return false
 const purpose=r.key?JSON.parse(r.key.slice(0,r.key.lastIndexOf('#')))[4]:''
 return /\b(?:well[\s.-]*hub|gym[\s.-]*pass)\b/i.test(r.name+' '+(purpose||''))
}
function recurringSeries(r){
 return isWellhub(r)?'Wellhub':householdSeries(r)
}
function fixedKey(r){
 const series=recurringSeries(r)
 if(series)return JSON.stringify([r.a,'series',series])
 if(isCongstar(r))return JSON.stringify([r.a,'congstar',8])
 if(r.v>=0||[5,15].includes(r.c))return null
 const merchant=merchantOf(r)
 const name=(merchant??r.name).trim().toLowerCase().replace(/\s+/g,' ')
 if(!name||name==='buchung'||/^(sumup|klarna|stripe|amazon|apple\.com)/.test(name))return null
 return JSON.stringify([r.a,name,r.c])
}
function monthNumber(r){return Number(r.d.slice(0,4))*12+Number(r.d.slice(5,7))}
function eligibleCost(r){
 return r.v<0&&!r.excluded&&![5,15].includes(r.c)
}
function ruleKey(r){
 if(!eligibleCost(r))return null
 const key=fixedKey(r)
 if(key)return key
 const exact=r.key&&categoryKey(r)
 return exact?JSON.stringify(['exact',exact,r.c]):null
}
function pickCost(query='',all=false){
 const choices=[]
 data.forEach((r,index)=>{
  if(r.a!==filter||!eligibleCost(r))return
  const purpose=r.key?JSON.parse(r.key.slice(0,r.key.lastIndexOf('#')))[4]||'':''
  const name=merchantOf(r)||r.name
  choices.push({r,index,purpose,name,search:[name,r.name,purpose,cats[r.c],money(-r.v)].join(' ').toLowerCase()})
 })
 choices.sort((x,y)=>y.r.d.localeCompare(x.r.d))
 showPanel('Fixkosten hinzufügen','<p>'+accounts[filter]+' · Wähle eine Ausgabe aus.</p>'+
  '<input type=search id=costSearch aria-label="Ausgaben durchsuchen" placeholder="Name, Verwendungszweck oder Betrag">'+
  '<label class=monthChoice><input type=checkbox id=costAll>Alle Monate durchsuchen</label><div id=costChoices></div>')
 manager.scrollTop=0
 const search=panel.querySelector('#costSearch'),months=panel.querySelector('#costAll'),list=panel.querySelector('#costChoices')
 search.value=query
 months.checked=all
 function update(){
  const q=search.value.trim().toLowerCase()
  const items=choices.filter(x=>(months.checked||x.r.d.startsWith(month()))&&x.search.includes(q))
  list.innerHTML=items.map(({r,index,purpose,name})=>
   '<button class="costChoice" data-index="'+index+'"><span class=row><b>'+esc(name)+'</b><b>'+money(-r.v)+'</b></span><small>'+r.d.split('-').reverse().join('.')+' · '+cats[r.c]+'</small><small>'+esc(purpose)+'</small></button>'
  ).join('')||'<p>Keine passende Ausgabe gefunden. Prüfe den Suchbegriff oder wähle alle Monate.</p>'
 }
 search.oninput=months.onchange=update
 list.onclick=e=>{
  const button=e.target.closest('button')
  if(button)editCost(Number(button.dataset.index),{query:search.value,all:months.checked})
 }
 update()
}
function editCost(index,origin){
 const row=data[index]
 if(!row||!eligibleCost(row)||demo)return
 const key=ruleKey(row)
 const matches=key?data.filter(r=>ruleKey(r)===key).sort((a,b)=>b.d.localeCompare(a.d)):[]
 const prior=matches.find(r=>typeof r.fixed==='boolean')?.fixed
 const label=v=>v===true?'Fixkosten':v===false?'Keine Fixkosten':'Automatisch'
 const buttons=scope=>'<div class="row">'+['Ja','Nein','Automatisch'].map((text,i)=>'<button data-scope="'+scope+'" data-choice="'+i+'">'+text+'</button>').join('')+'</div>'
 showPanel('Fixkosten',(origin?'<button id="backToCosts">‹ Andere Buchung wählen</button>':'')+ledger([row])+
  '<article><b>Nur diese Buchung</b><p>'+label(row.fixedOnce)+' · Eine Einzelentscheidung hat Vorrang.</p>'+buttons('once')+'</article>'+
  (key?'<article><b>Als wiederkehrende Zahlung</b><p>'+label(prior)+' · '+accounts[row.a]+' · '+esc(recurringSeries(row)||merchantOf(row)||row.name)+'</p><p>Für die gezeigten und künftig passenden Abbuchungen, auch bei geändertem Betrag. Andere Einzelentscheidungen bleiben bestehen.</p><details><summary>'+matches.length+' passende Buchungen ansehen</summary>'+ledger(matches)+'</details>'+buttons('series')+'</article>':'<p>Kein eindeutiger Empfänger für eine wiederkehrende Regel.</p>')+
  '<p>„Automatisch“ entfernt die jeweilige Festlegung. Die Monatsbilanz bleibt unverändert.</p>')
 manager.scrollTop=0
 if(origin)panel.querySelector('#backToCosts').onclick=()=>pickCost(origin.query,origin.all)
 for(const button of panel.querySelectorAll('[data-scope]')){
  button.onclick=()=>{
   const single=button.dataset.scope==='once'
   const records=new Set(single?[row]:matches)
   const field=single?'fixedOnce':'fixed'
   const choice=[true,false,undefined][Number(button.dataset.choice)]
   const next=data.map(r=>{
    if(!records.has(r))return r
    const copy={...r}
    if(choice===undefined)delete copy[field]
    else copy[field]=choice
    if(!single&&r===row&&choice!==undefined)delete copy.fixedOnce
    return copy
   })
   if(commitRows(next,true))manager.close()
  }
 }
}
// Only predict costs for regular household bills, never arbitrary purchases.
function stableBill(months){
 if(months.length<4||![0,8,9,10,12,13].includes(months[0][0].c))return false
 const sample=months.slice(0,4)
 if(sample.some((m,i)=>monthNumber(sample[0][0])-monthNumber(m[0])!==i||m.length!==sample[0].length))return false
 return sample[0].every((r,i)=>{
  const charges=sample.map(m=>m[i])
  const days=charges.map(x=>Math.min(28,+x.d.slice(8)))
  return charges.every(x=>x.v===r.v)&&Math.max(...days)-Math.min(...days)<=5
 })
}
function fixedList(){
 const rows=data.filter(r=>r.a===filter&&eligibleCost(r))
 const results=[]
 const rules=new Map()
 for(const r of rows){
  const key=ruleKey(r)
  if(key&&typeof r.fixed==='boolean'&&(!rules.has(key)||r.d>rules.get(key).d))rules.set(key,r)
 }
 for(const r of rows){
  if(typeof r.fixedOnce==='boolean'&&r.d.startsWith(month()))
   results.push({single:true,group:[r],decision:r.fixedOnce,latest:r,recent:[r]})
 }
 const regular=rows.filter(r=>typeof r.fixedOnce!=='boolean'&&ruleKey(r))
 for(const group of buckets(regular,ruleKey)){
  group.sort((a,b)=>b.d.localeCompare(a.d))
  const series=recurringSeries(group[0])
  const rule=rules.get(ruleKey(group[0]))
  const months=buckets(group,monthNumber)
  if(rule){
   const runs=months.filter(payments=>payments[0].d.slice(0,7)<=month())
   if(runs[0]?.[0].d.startsWith(month()))results.push({series,manualRule:true,group,decision:rule.fixed,latest:runs[0][0],recent:runs.flat(),runs})
   continue
  }
  if(!fixedKey(group[0]))continue
  if(!series&&!isCongstar(group[0])){
   while(months.length&&months[0][0].d.slice(0,7)>month())months.shift()
   if(!months.length)continue
  }
  const pastMonths=months.filter(m=>m[0].d.slice(0,7)<=month())
  if(pastMonths[0]?.[0].d.startsWith(month())&&stableBill(pastMonths)){
   const runs=[]
   for(const payments of pastMonths){
    if(runs.length&&monthNumber(runs.at(-1)[0])-monthNumber(payments[0])!==1)break
    runs.push(payments)
   }
   results.push({series,group,decision:true,automatic:true,latest:runs[0][0],recent:runs.flat(),runs})
   continue
  }
  if(series){
   const runs=months.filter(payments=>payments[0].d.slice(0,7)<=month())
   if(!runs.length||!runs[0][0].d.startsWith(month()))continue
   const decision=group.find(r=>typeof r.fixed==='boolean')?.fixed??(series==='Wellhub'?true:undefined)
   results.push({series,group,decision,latest:runs[0][0],recent:runs.flat(),runs})
   continue
  }
  if(isCongstar(group[0])){
   const past=months.filter(payments=>payments[0].d.slice(0,7)<=month())
   if(!past.length)continue
   const decision=group.find(r=>typeof r.fixed==='boolean')?.fixed
   if(decision===undefined&&(months.length<3||!past[0][0].d.startsWith(month())))continue
   const runs=[]
   for(const payments of past){
    if(runs.length&&monthNumber(runs.at(-1)[0])-monthNumber(payments[0])!==1)break
    runs.push(payments)
   }
   results.push({group,decision,latest:runs[0][0],recent:runs.flat(),runs})
   continue
  }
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
 const field=item.single?'fixedOnce':'fixed'
 commitRows(data.map(r=>records.has(r)?{...r,[field]:choice}:r))
}
function fixedShares(){
 const groups=new Map(),shares=new Map()
 for(const r of data){
  if(r.excluded||r.a!==filter)continue
  const c=r.v<0?r.c:refundModes.indexOf(treatment(r))
  if(c<0||c===etf)continue
  const key=r.d.slice(0,7)+'/'+c
  if(!groups.has(key))groups.set(key,{charges:[],credits:[]})
  const group=groups.get(key)
  if(r.v<0){
   group.charges.push(r)
   shares.set(r,{net:-r.v,credits:[]})
  }else group.credits.push(r)
 }
 const normalize=s=>s.toLowerCase().replace(/[^a-z0-9äöüß]/g,'')
 for(const {charges,credits} of groups.values()){
  for(const credit of credits){
   const purpose=credit.key?JSON.parse(credit.key.slice(0,credit.key.lastIndexOf('#')))[4]:''
   const text=normalize(purpose||'')
   let candidates=charges
   if(/wellhub|gympass/.test(text)&&refundModes.indexOf(treatment(credit))===9){
    candidates=charges.filter(isWellhub)
    if(!candidates.length)continue
   }else if(charges.length>1){
    const named=charges.filter(r=>{
     if(text.includes('congstar')&&isCongstar(r))return true
     const name=normalize(merchantOf(r)||r.name)
     return (name.length>=4&&text.includes(name))||['congstar','wellhub'].some(n=>name.includes(n)&&text.includes(n))
    })
    if(named.length)candidates=named
    if(!fixedKey(candidates[0])||new Set(candidates.map(fixedKey)).size!==1){
     for(const r of charges)shares.get(r).uncertain=true
     continue
    }
   }
   let left=credit.v
   for(const r of candidates){
    const share=shares.get(r)
    const amount=Math.min(left,share.net)
    if(amount>0)share.credits.push({credit,amount})
    share.net-=amount
    left-=amount
    if(!left)break
   }
  }
 }
 return shares
}
function fixedHistory(recent,shares){
 return '<div class="ledger">'+recent.map(row=>{
  const share=shares.get(row)
  return '<div><small>'+row.d.split('-').reverse().join('.')+'</small><span class=row>Abbuchung<b>'+money(-row.v)+'</b></span>'+purposeText(row)+
   share.credits.map(({credit,amount})=>'<span class=row><small>Erstattung · '+credit.d.split('-').reverse().join('.')+'</small><b style="color:#157049">−'+money(amount)+'</b></span>').join('')+
   (share.uncertain?'<small>Erstattung nicht eindeutig zuordenbar</small>':'')+
   '<span class=row>Eigenanteil<b>'+money(share.net)+'</b></span></div>'
 }).join('')+'</div>'
}
function fixedPanel(){
 const box=document.getElementById('fixedBox')
 box.hidden=annual||incomeOnly
 if(box.hidden)return
 const list=fixedList()
 const current=list.filter(item=>item.decision===true&&item.latest.d.startsWith(month()))
 const shares=fixedShares()
 const charges=item=>item.runs?.[0]||[item.latest]
 const total=rows=>rows.reduce((s,r)=>s+shares.get(r).net,0)
 const sum=total(current.flatMap(charges))
 const uncertain=current.flatMap(charges).some(r=>shares.get(r).uncertain)
 const pending=list.filter(x=>x.decision===undefined).length
 const expanded=box.querySelector('details')?.open
 function card(item){
  const {latest:r,recent,decision}=item,i=list.indexOf(item)
   const rows=charges(item),net=total(rows),gross=rows.reduce((s,x)=>s-x.v,0)
   const uncertain=rows.some(x=>shares.get(x).uncertain)
   const previous=item.runs?item.runs[1]:recent.slice(1,2)
   const delta=previous?.length&&monthNumber(r)-monthNumber(previous[0])===1?net-total(previous):0
  return '<div class=item><div class=row><b>'+(item.series||titleOf(r))+'</b><b>'+money(net)+'</b></div>'+
    (net < gross?'<small>'+money(gross)+' − '+money(gross-net)+' erstattet</small><br>':'')+
    (uncertain?'<p>Erstattung nicht eindeutig zuordenbar.</p>':'')+
    '<small>'+(item.automatic?'Automatisch erkannt · ':'')+cats[r.c]+' · '+(item.single?'Einzelentscheidung':item.series||item.manualRule?recent.length+(recent.length===1?' Zahlung':' Zahlungen')+' bis Monatsende':(item.runs?.length||recent.length)+' Monate in Folge')+'</small>'+
   (!r.d.startsWith(month())?'<p>Zuletzt gebucht im '+r.d.slice(5,7)+'/'+r.d.slice(0,4)+'</p>':'')+
   (delta?'<p>'+money(Math.abs(delta))+(delta>0?' mehr':' weniger')+' als im Vormonat</p>':'')+
   '<details><summary>Verlauf anzeigen</summary>'+fixedHistory(recent,shares)+'</details><div class=row>'+
   '<button onclick="editCost('+data.indexOf(r)+')">Bearbeiten</button>'+
   (decision===true?'':'<button class=active onclick="decideFixed('+i+',true)">Als Fixkosten bestätigen</button>')+
   (decision===false?'':'<button onclick="decideFixed('+i+',false)">Keine Fixkosten</button>')+'</div></div>'
 }
 const section=(state,title)=>{
  const items=list.filter(x=>x.decision===state)
  if(!items.length)return ''
  return '<h3>'+title+'</h3>'+items.map(card).join('')
 }
 const rejected=list.filter(x=>x.decision===false)
 box.innerHTML='<details '+(expanded?'open':'')+'><summary><span class=row><b>Fixkosten</b><bdi>'+money(sum)+'</bdi></span><small>'+current.length+' berücksichtigt · Eigenanteil'+(pending?' · '+pending+' zur Prüfung':'')+'</small></summary>'+
 (demo?'':'<button class="active" id="addCost" onclick="pickCost()">＋ Hinzufügen</button>')+
 (uncertain?'<p>Unklare Erstattungen sind hier noch nicht abgezogen.</p>':'')+
 section(undefined,'Vorschläge')+section(true,'Berücksichtigt')+
 (rejected.length?'<details><summary>Abgelehnt ('+rejected.length+')</summary>'+rejected.map(card).join('')+'</details>':'')+
 '<small>Regelmäßige Verträge und Wohnkosten zählen nach vier stabilen Monaten automatisch. Wellhub zählt ab der ersten Buchung. Ehegeld und gemeinsame Mietzahlungen werden ab der ersten passenden Buchung vorgeschlagen. Sonst sind in der Regel drei ähnliche Monatszahlungen erforderlich.</small></details>'
}
function legacyControls(group,i){
 const list=buckets(group,r=>r.d.slice(0,7)).sort((a,b)=>b[0].d.localeCompare(a[0].d))
 return '<details><summary>Monate aus Altbestand entfernen</summary><p>Es zählt das Buchungsdatum der Bank, auch bei verschobenem Gehalt oder ETF. Bitte vorher ein Backup erstellen.</p>'+
 list.map(rows=>{
  const key=rows[0].d.slice(0,7)
  const label=new Date(key+'-01T12:00').toLocaleDateString('de-DE',{month:'long',year:'numeric'})
  return '<label class=monthChoice><input type=checkbox value="'+key+'">'+label+' · '+rows.length+' Buchungen</label>'
 }).join('')+'<button class=danger onclick="removeLegacy(this,'+i+')">Auswahl entfernen</button></details>'
}
function removeLegacy(btn,i){
 const group=batches()[i]
 if(!group||group[0].batch)return
 const months=[...btn.closest('details').querySelectorAll('input:checked')].map(x=>x.value)
 if(!months.length)return alert('Bitte mindestens einen Monat auswählen.')
 const removed=new Set(group.filter(r=>months.includes(r.d.slice(0,7))))
 const before=appStore.monatsblick
 if(!confirm(accounts[group[0].a]+' · '+months.join(', ')+' · '+removed.size+' ältere Buchungen samt manuellen Änderungen entfernen? Andere Konten und neuere Importe bleiben erhalten.'))return
 if(commitRows(data.filter(r=>!removed.has(r)))){
  undoState={before,after:appStore.monatsblick}
  importsPanel()
 }
}

render()

// Sparkasse records the same purchase time in several different formats.
function purchaseMinute(r){
 const p=JSON.parse(r.key.slice(0,r.key.lastIndexOf('#')))[4]||''
 let m=p.match(/(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/)
 if(m)return m[1]+' '+m[2]
 m=p.match(/^MO\s+\d+\s+(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\d\d[CT]/i)
 if(m)return '20'+m[3]+'-'+m[2]+'-'+m[1]+' '+m[4]+':'+m[5]
 m=p.match(/^(\d\d)\.(\d\d)\/(\d\d)\.(\d\d)UHR/i)
 return m?(+r.d.slice(0,4)-(m[2]==='12'&&r.d.slice(5,7)==='01'?1:0))+'-'+m[2]+'-'+m[1]+' '+m[3]+':'+m[4]:''
}
function duplicatePairs(rows){
 const pairs=[],used=new Set()
 const entries=rows.filter(r=>r.key&&r.bookingText&&r.v&&!r.excluded).map(r=>({
  r,time:purchaseMinute(r),type:r.bookingText.trim(),day:Date.parse(r.d)/86400000
 }))
 // Require a unique counterpart in both directions. Never match two normal card payments.
 function match(left,right,test,strong,reason){
  const edges=[],counts=new Map()
  for(const a of entries.filter(x=>!used.has(x)&&left(x))){
   for(const b of entries){
    if(used.has(b)||a===b||a.r.a!==b.r.a||a.r.v!==b.r.v||!right(b)||!test(a,b))continue
    edges.push([a,b])
    for(const x of [a,b])counts.set(x,(counts.get(x)||0)+1)
   }
  }
  for(const [a,b] of edges){
   if(counts.get(a)!==1||counts.get(b)!==1)continue
   used.add(a);used.add(b)
   const keepA=a.r.manual||(!b.r.manual&&(a.r.learned||(!b.r.learned&&needsReview(b.r)&&!needsReview(a.r))))
   pairs.push({keep:keepA?a.r:b.r,drop:keepA?b.r:a.r,reason,checked:strong&&!(a.r.manual&&b.r.manual)})
  }
 }
 const debit=x=>x.r.v<0&&x.type==='SONSTIGER EINZUG'
 const card=x=>/^(?:(?:GIRO )?E-COM \(APPLE PAY\)|DIG\. KARTE \(APPLE PAY\)|KARTENZAHLUNG)$/.test(x.type)
 const same=(a,b)=>a.time&&a.time===b.time&&Math.abs(a.day-b.day)<=10
 match(debit,card,same,true,'Gleicher Betrag und Kaufzeitpunkt')
 match(x=>x.type==='GELDAUTOMAT',x=>x.type==='BARGELDAUSZAHLUNG',same,true,'Gleicher Betrag und Abhebezeitpunkt')
 match(debit,card,(a,b)=>Math.abs(a.day-b.day)<=5&&a.time&&a.time.slice(0,10)===b.time.slice(0,10),false,'Uhrzeiten weichen ab')
 return pairs.sort((a,b)=>Number(a.checked)-Number(b.checked))
}
function duplicatePanel(){
 const pairs=duplicatePairs(data)
 if(!pairs.length)return importsPanel()
 showPanel('Doppelbuchungen prüfen','<p>Nur eindeutige Paare mit gleicher Kaufminute sind vorausgewählt. Prüfe abweichende Uhrzeiten einzeln. Beide Zeilen bleiben gespeichert.</p><button onclick="importsPanel()">Zurück</button> <button class="active" id="applyPairs"></button>'+
 pairs.map(({keep,drop,reason,checked},i)=>'<article><small>'+accounts[keep.a]+' · '+reason+'</small><h3>Weiter werten · '+esc(keep.bookingText)+'</h3>'+ledger([keep])+'<label class="monthChoice"><input type="checkbox" value="'+i+'" '+(checked?'checked':'')+'>Nicht werten · '+esc(drop.bookingText)+'</label>'+ledger([drop])+'</article>').join('')+'<button id="applyEnd"></button>')
 manager.scrollTop=0
 const selected=()=>Array.from(panel.querySelectorAll('input:checked'),el=>pairs[+el.value].drop)
 const buttons=panel.querySelectorAll('#applyPairs,#applyEnd')
 function update(){
  const rows=selected()
  for(const btn of buttons){
   btn.disabled=!rows.length
   btn.textContent=rows.length+' ausnehmen · '+money(rows.reduce((n,r)=>n-r.v,0))
  }
 }
 for(const el of panel.querySelectorAll('input'))el.onchange=update
 for(const btn of buttons)btn.onclick=()=>{
  const skip=new Set(selected())
  if(!skip.size||!confirm(skip.size+' Buchungen auf „Nicht werten“ setzen?'))return
  if(commitRows(data.map(r=>skip.has(r)?{...r,excluded:true,duplicateSkipped:true}:r)))importsPanel()
 }
 update()
}
function restorePairs(){
 if(confirm('Alle über die Doppelprüfung ausgenommenen Buchungen wieder werten?')&&commitRows(data.map(r=>{
  if(!r.duplicateSkipped)return r
  const next={...r,excluded:false}
  delete next.duplicateSkipped
  return next
 })))importsPanel()
}
