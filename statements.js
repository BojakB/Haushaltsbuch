'use strict'
// Text only. Coordinates are PDF points, measured from the lower left corner.
function statementLines(items){
 const lines=[]
 for(const i of items.filter(i=>i.str?.trim()).sort((a,b)=>b.transform[5]-a.transform[5])){
  const x=i.transform[4],y=i.transform[5]
  let line=lines.at(-1)
  if(!line||line.y-y>2){line={y,parts:[]};lines.push(line)}
  line.parts.push({x,end:x+i.width,s:i.str})
 }
 return lines.map(({y,parts})=>{
  parts.sort((a,b)=>a.x-b.x)
  function text(lo=0,hi=1000){
   let end=0,s=''
   for(const p of parts)if(p.x>=lo&&p.x<hi){
    s+=(p.x-end>1.6?' ':'')+p.s
    end=p.end
   }
   return s.normalize('NFKC').replace(/\s+/g,' ').trim()
  }
  return {y,text}
 })
}
function statementDate(str){
 const d=str.split('.').reverse().join('-')
 if(!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)fail('Ungültiges Buchungsdatum.')
 return d
}
function statementAmount(str){
 const raw=str.replace(/\s/g,'').replace(/−/g,'-')
 if(!/^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/.test(raw))fail('Betrag nicht eindeutig lesbar.')
 return Number(raw.replace(/[.,]/g,''))
}
async function readStatement(source,progress=()=>{}){
 const lib=await import('./pdf/pdf.min.js')
 lib.GlobalWorkerOptions.workerSrc=new URL('./pdf/pdf.worker.min.js',location.href).href
 const task=lib.getDocument({data:await source.arrayBuffer(),isEvalSupported:false,disableFontFace:true,useSystemFonts:false})
 try{
  const doc=await task.promise
  let bank,iban,expected,start,end,period
  const rows=[]
  for(let page=1;page<=doc.numPages;page++){
   progress(page,doc.numPages)
   const obj=await doc.getPage(page)
   const lines=statementLines((await obj.getTextContent()).items)
   obj.cleanup()
   if(page===1){
    const header=lines.map(l=>l.text()).join('\n')
    const count=header.match(/Anzahl der Transaktionen:\s*(\d+)/)
    bank=count&&/Deutsche Kreditbank/.test(header)?'DKB':/Kontoauszug\s+\d+\/\d{4}/.test(header)&&/Sparkasse/i.test(header)?'Sparkasse':''
    if(!bank)fail('Bitte einen DKB-Auszug oder Sparkassen-Kontoauszug aus dem Postfach wählen. Keine Druckansicht oder Scans.')
    expected=Number(count?.[1])
    period=header.match(/Zeitraum:\s*(\d{2}\.\d{2}\.\d{4})\s*[-–]\s*(\d{2}\.\d{2}\.\d{4})/)
    iban=header.split(/Datum\s+Erläuterung/)[0].match(/DE\d{2}(?: *\d){18}/)?.[0].replaceAll(' ','')
    if(!iban)fail('Kontokennung fehlt.')
   }
   const sp=bank==='Sparkasse'
   const first=lines.findIndex(l=>/^Datum\s+Erläuterung.*Betrag EUR/.test(l.text()))
   if(first<0){
    if(sp&&end!==undefined)continue
    fail('Buchungstabelle fehlt auf Seite '+page+'.')
   }
   let current
   for(const line of lines.slice(first+1)){
    if(line.y<(sp?72:100))break
    const left=line.text(0,sp?115:140)
    const right=line.text(sp?490:460)
    const detail=line.text(sp?115:140,sp?490:460)
    if(sp&&/^Kontostand am /.test(detail)){
     if(start===undefined)start=statementAmount(right)
     else{end=statementAmount(right);break}
     continue
    }
    if(/^\d{2}\.\d{2}\.\d{4}$/.test(left)){
     if(!detail)fail('Buchung ohne Beschreibung auf Seite '+page)
     current={d:statementDate(left),v:statementAmount(right),name:detail,bookingText:sp?detail.split(' / Wert:')[0]:'',parts:[]}
     rows.push(current)
    }else if(current&&/^IBAN\b/.test(detail)&&!sp){
     if(current.parts.length)current.name+=' '+current.parts.join(' ')
     current.parts=[]
    }else if(current){
     if(left||right)fail('Unklare Tabellenzeile auf Seite '+page)
     if(detail)current.parts.push(detail)
    }
   }
  }
  if(!rows.length)fail('Keine Buchungen gefunden.')
  if(bank==='DKB'){
   if(rows.length!==expected)fail(rows.length+' von '+expected+' Buchungen erkannt.')
   if(period&&rows.some(r=>r.d<statementDate(period[1])||r.d>statementDate(period[2])))fail('Datum außerhalb des Auszugs.')
  }else if(start===undefined||end===undefined||start+rows.reduce((n,r)=>n+r.v,0)!==end){
   fail('Kontostände und Buchungssumme stimmen nicht überein.')
  }
  for(const r of rows){
   r.purpose=r.parts.join(' ')
   if(bank==='Sparkasse'&&r.parts.length&&!/^siehe Anlage/i.test(r.purpose)){
    r.name=r.parts[0].split(/(?:\/\/| \d{4}-\d\d-\d\dT| DATUM | \d{8,})/)[0].trim()||r.name
   }
   delete r.parts
  }
  return {bank,id:await accountId(iban),last:iban.slice(-4),rows}
 }finally{await task.destroy()}
}

// Match PDF and CSV even if the PDF wraps names or purposes differently.
// Consume each historical occurrence once, including exact matches.
function filterFormats(incoming,candidates,history){
 if(!incoming.some(r=>r.pdf)&&!history.some(r=>r.pdf))return candidates
 const clean=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'')
 const key=r=>{
  const purpose=JSON.parse(r.key.slice(0,r.key.lastIndexOf('#')))[4]||''
  return JSON.stringify([r.a,r.d,r.v,clean(r.name+purpose)])
 }
 const available=new Map(),remaining=new Set(candidates)
 for(const r of history)if(r.key){
  const k=key(r)
  available.set(k,(available.get(k)||0)+1)
 }
 for(const r of incoming)if(!remaining.has(r)){
  const k=key(r)
  available.set(k,Math.max(0,(available.get(k)||0)-1))
 }
 return candidates.filter(r=>{
  const k=key(r),count=available.get(k)
  if(!count)return true
  available.set(k,count-1)
  return false
 })
}
async function readCSVDocument(f){
 const bytes=await f.arrayBuffer()
 let text=new TextDecoder(new Uint8Array(bytes)[0]===255?'utf-16le':'utf-8').decode(bytes)
 if(text.includes('�'))text=new TextDecoder('windows-1252').decode(bytes)
 const meta={},rows=parse(text,meta)
 const iban=meta.account||ownIban(text)
 const id=iban?await accountId(iban.startsWith('DE')?iban:'sparkasse.'+iban):crypto.randomUUID()
 return {csv:true,bank:meta.bank||(iban?'DKB':'CSV'),id,last:iban.slice(-4),rows,meta,text}
}
function statementRows(doc,a){
 if(doc.csv)return doc.rows.map(r=>{
  const k=r.key.lastIndexOf('#'),parts=JSON.parse(r.key.slice(0,k))
  parts[0]=a
  return {...r,a,key:JSON.stringify(parts)+r.key.slice(k)}
 })
 const seen=new Map()
 return doc.rows.map(({d,v,name,purpose,bookingText})=>{
  const k=JSON.stringify([a,d,v,name,purpose])
  seen.set(k,(seen.get(k)||0)+1)
  return {a,d,v,name,bookingText,pdf:doc.bank,c:v>0?4:classify(name,purpose,bookingText),key:k+'#'+seen.get(k)}
 })
}
;(()=>{
 const el=id=>document.getElementById(id)
 const picker=file,msg=el('pdfMessage'),preview=el('pdfPreview'),submit=el('pdfSave')
 let generation=0,docs=[],plan=[],warnings=0
 function clear(){
  generation++;docs=[];plan=[];msg.textContent='';preview.replaceChildren();submit.disabled=true
 }
 box.addEventListener('close',()=>{clear();el('csvPane').hidden=el('pdfPane').hidden=true})
 picker.onchange=async event=>{
  const files=Array.from(picker.files)
  clear()
  version++
  selectedFile=null
  el('csvPane').hidden=true
  el('pdfPane').hidden=false
  const run=generation
  if(!files.length)return
  if(!demo&&data.some(r=>r.sample)){msg.textContent='Bitte zuerst Testimporte rückgängig machen.';return}
  const parsed=[]
  for(const [i,f] of files.entries()){
   try{
    const progress=(page,n)=>{if(run===generation)msg.textContent='PDF '+(i+1)+' von '+files.length+' · Seite '+page+' von '+n}
    msg.textContent='Lese '+f.name+' …'
    const pdf=new TextDecoder().decode(await f.slice(0,1024).arrayBuffer()).includes('%PDF-')
    if(run!==generation)return
    if(!pdf&&files.length===1){
     el('pdfPane').hidden=true
     return loadCSV(event)
    }
    const doc=pdf?await readStatement(f,progress):await readCSVDocument(f)
    if(run!==generation)return
    parsed.push({...doc,fileName:f.name})
   }catch(e){
    if(run===generation)msg.textContent=f.name+' · '+(e.name==='PasswordException'?'Bitte eine PDF ohne Passwort wählen.':e.constructor===Error?e.message:'Datei nicht lesbar.')+' Keine Dateien übernommen.'
    return
   }
  }
  docs=parsed
  const ids=[...new Set(docs.map(doc=>doc.id))]
  preview.innerHTML=ids.map((id,i)=>{
   const group=docs.filter(doc=>doc.id===id)
   return '<article><b>'+group[0].bank+(group[0].last?' · •••• '+group[0].last:'')+'</b><select aria-label="Konto für Dateigruppe '+(i+1)+'"><option value="">Konto auswählen …</option><option value="0">Privatkonto</option><option value="1">Gemeinschaftskonto</option></select>'+
    group.map(doc=>(doc.meta?.integerFile?'<label>Einheit für '+esc(doc.fileName)+'<select class="unit"><option value="cent">Cent</option><option value="eur">Euro</option></select><small class="example"></small></label>':'')+'<details><summary>'+(doc.csv?'CSV':'PDF')+' · '+esc(doc.fileName)+' · '+doc.rows.length+' Buchungen · '+(doc.csv?'eingelesen':doc.bank==='DKB'?'Anzahl geprüft':'Saldo geprüft')+'</summary><div></div></details>').join('')+'</article>'
  }).join('')
  preview.querySelectorAll('article > select').forEach((select,i)=>{
   select.value=appStore.getItem(ids[i])||''
   select.onchange=update
   preview.querySelectorAll('article')[i].querySelectorAll('details').forEach((details,j)=>{
    const doc=docs.filter(d=>d.id===ids[i])[j]
    if(doc.meta?.integerFile){
     const unit=details.previousElementSibling.querySelector('.unit')
     const example=details.previousElementSibling.querySelector('.example')
     const refresh=()=>{
      example.textContent=doc.meta.example+' entspricht '+money(Number(doc.meta.example)*(doc.meta.cents?1:100))
     }
     refresh()
     unit.onchange=()=>{
      doc.meta.unit=unit.value
      doc.rows=parse(doc.text,doc.meta)
      refresh()
      details.lastChild.innerHTML=details.open?ledger(statementRows(doc,0)):''
      update()
     }
    }
    details.ontoggle=()=>{if(details.open&&!details.lastChild.childElementCount)details.lastChild.innerHTML=ledger(statementRows(doc,0))}
   })
  })
  update()
  function update(){
   plan=[];warnings=0;submit.disabled=true
   const values=Array.from(preview.querySelectorAll('article > select'),s=>s.value)
   if(values.includes('')){msg.textContent='Bitte jedem Konto einen Bereich zuordnen.';return}
   const existing=demo?[]:data.slice()
   for(const doc of docs){
    const a=+values[ids.indexOf(doc.id)]
    const rows=statementRows(doc,a),added=fresh(rows,existing)
    if(doc.meta?.cents&&!demo&&repairPlan(rows,data).size){
     msg.textContent='Zur Korrektur des früheren Imports bitte '+doc.fileName+' einzeln auswählen.'
     return
    }
    warnings+=possibleOverlap(added,existing)
    if(!demo)applyCategories(added,data)
    plan.push({doc,a,added,skipped:rows.length-added.length})
    existing.push(...added)
   }
   const rows=plan.flatMap(x=>x.added)
   preview.querySelectorAll('article').forEach((article,i)=>{
    const selected=plan.filter(p=>p.doc.id===ids[i])
    const label=article.querySelector(':scope > small')||article.appendChild(document.createElement('small'))
    label.textContent=selected.reduce((n,x)=>n+x.added.length,0)+' neu · '+selected.reduce((n,x)=>n+x.skipped,0)+' bereits vorhanden'
   })
   const skipped=plan.reduce((n,x)=>n+x.skipped,0)
   msg.textContent=rows.length+' neue Buchungen · '+money(rows.reduce((n,r)=>n+r.v,0))+'\n'+skipped+' bereits vorhanden'+(warnings?'\n'+warnings+' mögliche Doppelbuchungen mit gleichem Datum und Betrag. Bitte frühere Importe prüfen.':'')
   msg.textContent+=learnedInfo(rows)
   submit.disabled=!rows.length
  }
 }
 submit.onclick=()=>{
  if(submit.disabled||!plan.length)return
  if(warnings&&!confirm(warnings+' mögliche Doppelbuchungen. Trotzdem übernehmen?'))return
  const added=[]
  for(const {added:rows,skipped} of plan){
   const batch=crypto.randomUUID(),imported=Date.now()
   rows.forEach((r,i)=>added.push({...r,batch,imported,skipped:i?0:skipped}))
  }
  try{storeValue('monatsblick',JSON.stringify((demo?[]:data).concat(added)))}
  catch{msg.textContent='Import nicht gespeichert. Bitte Speicher prüfen und neu laden.';return}
  data=(demo?[]:data).concat(added);demo=false
  for(const {doc,a} of plan)if(doc.last)try{storeValue(doc.id,String(a))}catch{}
  const newest=added.reduce((x,y)=>x.d>=y.d?x:y)
  date=new Date(newest.d.slice(0,7)+'-01T12:00')
  filter=newest.a;category=null
  el('reminder').textContent='Backup empfohlen'
  render();box.close()
 }
})()
