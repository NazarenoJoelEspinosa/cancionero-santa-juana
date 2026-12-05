import {repertoire} from "./songs.mjs";
import {mountAdmin, safeUrl} from "./admin.mjs";
import {checkProgram} from "./shared.mjs";
import {transposeScore,shiftedTone,printScoreGroups} from "./music.mjs";
import {
  labels, templates, allSlots, slotLabel, christmas, today, shift, monthShift, dateText, dateLabel,
  calendarSource, dayOptions, upcoming, readingsFor, normalize, isSuggested, validUses,
} from "./liturgy.mjs";

const view = document.querySelector("#view");
const dialog = document.querySelector("#dialog");
const toast = document.querySelector("#toast");
const ART = "./juana.webp";
const DRIVE = "https://drive.google.com/drive/folders/1fdx37ed-16HXDBO4gB8gAw8RmvtyQcix";
const key = "cancionero-santa-juana-v1";
const rankLabels = {S:"Solemnidad",F:"Fiesta",M:"Memoria",m:"Memoria libre","m*":"Conmemoración facultativa"};
let month;
let chosenDay;
let openSlots = new Set();
let query = "";
let placeFilter = "";
let celebrationFilter = "";
let singer = 0;
let notificationTimeout;
let remoteCatalog;
let adminSession;
let sharedProgram;
let scrollFrame=0;
let data;
try { data = JSON.parse(localStorage.getItem(key) || "{}"); } catch { data = {}; }
data = {plans:{},versions:{},songEdits:{},toneEdits:{},...data};

const h = value => String(value ?? "").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const link = (url,title) => safeUrl(url) ? `<a class="textlink" href="${h(url)}" target="_blank" rel="noopener">${h(title)}</a>` : "";
const btn = (action,title,attrs="",style="secondary small") => `<button class="button ${style}" type="button" data-do="${action}" ${attrs}>${h(title)}</button>`;
const option = (value,title,selected) => `<option value="${h(value)}" ${value===selected?"selected":""}>${h(title)}</option>`;
const pick = (name,content) => `<select id="${name}">${content}</select>`;
const label = (title,control) => `<label>${title}${control}</label>`;
const dayInput = (id,day) => `<input id="${id}" type="date" min="1900-01-01" max="2199-12-31" value="${h(day)}" required>`;
const navlink = (route,title,style="button") => `<a class="${style}" href="#${h(route)}">${h(title)}</a>`;
const val = (s,t) => `data-${s}="${h(t)}"`;
const matches = (s,q) => normalize(s).includes(normalize(q));
let sorted;
let byId;
const scoreWords = score => score.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}#♭♯]+/gu," ").trim();
const versions = song => [...song.versions,...(data.versions[song.id]??[])].map((v,i)=>{
  const version=data.toneEdits[song.id]?.[i]??v;
  const source=song.versions[0]?.chords;
  // Restore the Drive alignment for older copies pasted as plain text.
  if(song.id==="padre-nuestro"&&version.chords&&source&&
    !/[\t]|\S {2,}\S/.test(version.chords)&&scoreWords(version.chords)===scoreWords(source)) {
    return {...version,chords:source};
  }
  return version;
});
const tone = (song,index,steps=0) => shiftedTone(versions(song)[index]?.tone,steps);
const catalogFields = ({songEdits,versions,toneEdits}) => ({songEdits,versions,toneEdits});
const canConnect = /^https?:$/.test(location.protocol);
const activeDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value??"") && Number.isFinite(Date.parse(value)) ? value : today();
const route = () => {
  const [page,rest=""]=(location.hash.slice(1)||"inicio").split("?");
  return [page,new URLSearchParams(rest)];
};
const routeFor = (page,day,event,variant) => {
  const params=new URLSearchParams({fecha:day});
  if(event)params.set("celebracion",event);
  if(variant)params.set("misa",variant);
  return page+"?"+params.toString();
};
function announce(message) {
  toast.textContent=message;
  clearTimeout(notificationTimeout);
  notificationTimeout=setTimeout(()=>toast.textContent="",3400);
}
function save(next=data) {
  try { localStorage.setItem(key,JSON.stringify(next)); data=next; return true; }
  catch { announce("No se pudo guardar en este navegador."); return false; }
}
function chosen(params) {
  const day=activeDate(params.get("fecha"));
  const known=dayOptions(day);
  const selected=params.get("celebracion");
  const custom=selected?.startsWith("propia-") ? selected.slice(7) : "";
  const event=known.options.find(o=>o.id===selected) ??
    (Object.hasOwn(labels,custom) ? {id:selected,kind:custom,name:labels[custom],scope:"Celebración elegida por el coro"} : known.options[0]);
  const requested=params.get("misa");
  const variant=event.kind==="navidad" ? Object.hasOwn(christmas,requested??"") ? requested : event.variant??"dia" : "";
  const id=[day,event.id,variant].join("|");
  return {day,event,known,variant,id};
}
function headings(eyebrow,title,sub,action="") {
  return `<header class="page-head"><div><div class="eyebrow">${h(eyebrow)}</div><h1>${h(title)}</h1>${sub?`<p class="muted">${h(sub)}</p>`:""}</div>${action}</header>`;
}
function readings(day,event,variant,home=false) {
  const r=readingsFor(day,event,variant);
  return `<section class="card readings" aria-label="Lecturas">
    <div class="eyebrow">${home?"Lecturas de hoy":"Lecturas de esta celebración"}</div>
    <h2>${h(event.name)}</h2><p class="muted card-date">${h(dateLabel(day))}${variant?" · "+h(christmas[variant]):""}</p>
    ${r.refs.length?`<ul class="reading-list">${r.refs.map(([label,ref])=>`<li><span>${h(label)}</span><strong>${h(ref)}</strong></li>`).join("")}</ul>`:
      `<p class="empty">${r.url?"Las referencias de esta fecha están pendientes de cargar.":"Las lecturas propias de esta celebración están pendientes de confirmar."}</p>`}
    ${link(r.url,r.source)}
  </section>`;
}
function home() {
  const day=today(), event=dayOptions(day).options[0], next=upcoming(day).slice(0,4);
  const last=Object.values(data.plans).filter(p=>p.changed).sort((a,b)=>b.changed-a.changed)[0];
  return `<section class="hero">
    <img class="hero-art" src="${ART}" alt="Santa Juana de Arco, pintura de Jules Bastien-Lepage">
    <div class="hero-copy"><div class="eyebrow">Parroquia Santa Juana de Arco · Ciudadela</div>
      <h1>Cancionero<br><em>Santa Juana</em></h1>
      <p>Prepará la misa con las lecturas del día y los cantos de nuestro coro.</p>
      <div class="actions">${navlink("armar","Armar una misa","button gold")}${navlink("cancionero","Ver cancionero","button ghost")}</div>
    </div>
  </section>
  <div class="dashboard">
    ${readings(day,event,event.kind==="navidad"?"dia":"",true)}
    <section class="card"><div class="eyebrow">Calendario litúrgico</div><h2>Próximas celebraciones</h2>
      ${next.length?`<ul class="home-events">${next.map(e=>`<li><a class="event-link" href="#${h(routeFor("armar",e.date,e.id))}">
        <span class="date-tile"><b>${+e.date.slice(8)}</b>${h(dateText(e.date,{month:"short"}).replace(".",""))}</span>
        <span><strong>${h(e.name)}</strong>${e.scope?`<br><small class="muted">${h(e.scope)}</small>`:""}</span></a></li>`).join("")}</ul>`:`<p class="empty">Consultá el calendario para elegir una fecha.</p>`}
      ${navlink("calendario","Ver calendario","button secondary")}
      ${last?`<div class="section-space">${navlink(routeFor("armar",last.day,last.event,last.variant),"Continuar último programa","textlink")}</div>`:""}
    </section>
  </div>`;
}
function calendarView(params) {
  chosenDay ??= activeDate(params.get("fecha"));
  month ??= chosenDay.slice(0,7)+"-01";
  const first=new Date(month+"T12:00:00Z").getUTCDay();
  const offset=(first+6)%7;
  const size=+shift(monthShift(month,1),-1).slice(8);
  const opts=dayOptions(chosenDay);
  const weekdays=["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];
  const cells=Array.from({length:size},(_,i)=>{
    const day=shift(month,i);
    const info=dayOptions(day);
    const first=info.options[0], visible=info.options.find(e=>e.scope)??first;
    const special=Boolean(visible.scope)||Boolean(first.rank)||[0,6].includes(new Date(day+"T12:00:00Z").getUTCDay());
    return `<button class="day ${special?"has-event":""}" type="button" data-do="day" ${val("date",day)}
      aria-pressed="${day===chosenDay}" aria-label="${h(dateLabel(day)+", "+visible.name)}"><b>${i+1}</b>${special?`<small>${h(visible.name)}</small>`:""}</button>`;
  }).join("");
  return headings("Argentina · Diócesis de San Martín","Calendario litúrgico","Elegí una fecha para consultar qué se celebra y preparar el programa.")+
    `<div class="two-column"><section class="card">
      <div class="month-bar">${btn("prev-month","Anterior")}<h2>${h(dateText(month,{month:"long",year:"numeric"}))}</h2>${btn("next-month","Siguiente")}</div>
      <div class="calendar-grid">${weekdays.map(w=>`<div class="weekday">${w}</div>`).join("")}${"<span></span>".repeat(offset)}${cells}</div>
      <p class="section-space">${link(calendarSource(month),"Consultar calendario argentino · GCatholic")}</p>
    </section><div class="stack"><section class="card">
      <div class="eyebrow">${h(opts.season||"Celebraciones")}</div><h2>${h(dateText(chosenDay,{day:"numeric",month:"long"}))}</h2>
      <p class="muted">${h(dateLabel(chosenDay))}</p>
      ${opts.options.map(e=>`<div class="song-row"><div><strong>${h(e.name)}</strong>
        ${e.scope||e.rank?`<p class="muted">${h(e.scope??rankLabels[e.rank]??"")}</p>`:""}</div>
        ${navlink(routeFor("armar",chosenDay,e.id,e.variant),"Armar","button small secondary")}</div>`).join("")}
      ${!opts.covered?`<p class="notice">Calendario cargado para 2026 y 2027. Podés armar un programa manual para esta fecha.</p>`:""}
    </section>${readings(chosenDay,opts.options[0],opts.options[0].kind==="navidad"?"dia":"")}</div></div>`;
}
function classification(song) {
  if (!song.uses.length) return "Momentos pendientes de confirmar";
  return song.uses.map(([c,m])=>[c==="*"?"":labels[c],slotLabel(m,c)].filter(Boolean).join(" · ")).join(" / ");
}
function catalogResults() {
  const found=sorted.filter(s=>matches(s.title,query)
    && (!placeFilter||s.uses.some(([,part])=>part===placeFilter))
    && (!celebrationFilter||s.uses.some(([kind])=>kind==="*"||kind===celebrationFilter)));
  return `<p class="muted section-space">${found.length} ${found.length===1?"canto":"cantos"}</p>
    <div class="catalog">${found.map(s=>`<article class="card song-card"><h2>${h(s.title)}</h2>
      <p class="muted">${h(classification(s))}</p>
      <div>${[...new Set(versions(s).map(v=>v.tone).filter(Boolean))].map(t=>`<span class="pill">${h(t)}</span>`).join("")}</div>
      <div>${btn("song","Ver canto",val("song",s.id))}</div></article>`).join("")}</div>
    ${found.length?"":"<p class='card'>No encontramos cantos con esos filtros.</p>"}`;
}
function catalog() {
  return headings("Taller de Coro SJ","Cancionero","Buscá los cantos del coro por nombre, momento o celebración.",link(DRIVE,"Abrir Drive del coro"))+
    `<section class="bottom-space">
      <div class="filters">
        ${label("Buscar canto",`<input type="search" id="search" value="${h(query)}" placeholder="Ej. Soy peregrino">`)}
        ${label("Momento",pick("place-filter",option("","Todos",placeFilter)+allSlots.map(s=>option(s,slotLabel(s),placeFilter)).join("")))}
        ${label("Celebración",pick("celebration-filter",option("","Todas",celebrationFilter)+Object.entries(labels).map(([k,n])=>option(k,n,celebrationFilter)).join("")))}
      </div><div id="catalog-results">${catalogResults()}</div>
    </section>`;
}
const itemsFor = current => (data.plans[current.id]?.items??[]).filter(row=>byId.has(row.song)&&templates[current.event.kind].includes(row.slot));
function savePlan(current,items) {
  const plan={day:current.day,event:current.event.id,variant:current.variant,items,changed:Date.now()};
  return save({...data,plans:{...data.plans,[current.id]:plan}});
}
function canAddToSlot(song,current,slot) {
  return Boolean(song&&!song.hidden&&!song.deleted&&templates[current.event.kind].includes(slot)&&isSuggested(song,current.event.kind,slot));
}
const slotNotes = {
  "Salmo responsorial": "Si el coro no canta el salmo, puede proclamarlo el lector.",
  "Comunión": "Podés elegir uno o varios cantos según cuánto dure la comunión.",
};
const optionalSlots = ["Padrenuestro","Postcomunión"];

function slotCard(slot,current,items,i) {
  const selected=items.filter(r=>r.slot===slot);
  const songs=sorted.filter(song=>canAddToSlot(song,current,slot));
  const title=slotLabel(slot,current.event.kind);
  const status=selected.length
    ? `${selected.length} elegido${selected.length===1?"":"s"}`
    : songs.length?`${songs.length} disponible${songs.length===1?"":"s"}`:"";
  const summary=[optionalSlots.includes(slot)?"Canto opcional":"",status].filter(Boolean).join(" · ");
  return `<details class="slot" data-slot="${h(slot)}" ${openSlots.has(slot)||(!openSlots.size&&i===0)?"open":""}>
    <summary>${h(title)}${summary?` <small>· ${h(summary)}</small>`:""}</summary>
    <div class="slot-body">
      ${slotNotes[slot]?`<p class="muted">${h(slotNotes[slot])}</p>`:""}
      ${selected.map(row=>{
        const song=byId.get(row.song);
        return `<div class="song-row"><div>${btn("song",song.title,val("song",song.id)+" "+val("version",row.version)+" "+val("item",row.id),"secondary small")}
          ${versions(song).length>1?`<label>Versión ${pick("v-"+row.id,versions(song).map((v,i)=>option(String(i),v.tone||"Tono sin indicar",String(row.version))).join(""))}</label>`:""}
          <p class="muted">${h(tone(song,row.version,row.steps))}</p>
          ${canAddToSlot(song,current,slot)?"":'<p class="muted">Guardado en este programa. Ya no se ofrece para este momento.</p>'}</div>
          ${btn("remove","Quitar",val("item",row.id))}</div>`;
      }).join("")}
      ${songs.filter(s=>!selected.some(r=>r.song===s.id)).map(s=>{
        const alt=validUses(s,current.event.kind).filter(p=>p!==slot).map(p=>slotLabel(p,current.event.kind));
        return `<div class="song-row"><div><button class="song-button" data-do="song" ${val("song",s.id)}>${h(s.title)}</button>
          ${alt.length?`<p class="muted">También se usa en ${h(alt.join(" y "))}.</p>`:""}</div>
          ${btn("add","Agregar",val("song",s.id)+" "+val("slot",slot))}</div>`;
      }).join("")}
      ${!songs.length&&!selected.length?`<p class="empty">Administración todavía no asignó cantos a este momento de la celebración.</p>`:""}
      ${songs.some(song=>!selected.some(row=>row.song===song.id))?btn("manual","Buscar cantos de este momento",val("slot",slot)):""}
    </div>
  </details>`;
}
function savedMasses(current) {
  return Object.entries(data.plans).filter(([id,plan])=>id!==current.id&&plan.items?.length)
    .sort(([,a],[,b])=>b.day.localeCompare(a.day)||b.changed-a.changed);
}
function duplicateMassCard(current) {
  const plans=savedMasses(current);
  if(!plans.length)return "";
  const options=plans.map(([id,plan])=>{
    const source=chosen(new URLSearchParams({fecha:plan.day,celebracion:plan.event,misa:plan.variant}));
    const title=source.event.name+(source.variant?" · "+christmas[source.variant]:"");
    return option(id,dateLabel(source.day)+" · "+title,"");
  }).join("");
  return `<details class="card"><summary>Duplicar una misa anterior</summary>
    <form id="duplicate-mass" class="stack section-space">
      ${label("Programa guardado en este navegador",pick("duplicate-source",options))}
      <p class="muted">Copia los cantos asignados a los mismos momentos de esta celebración y conserva sus tonos.</p>
      <div><button type="submit" class="button small">Copiar cantos</button></div>
    </form></details>`;
}

function builder(params) {
  const current=chosen(params);
  const {day,event,known,variant}=current;
  const items=itemsFor(current);
  const slots=templates[event.kind];
  const unplaced=sorted.filter(s=>s.uses.some(([kind,part])=>kind===event.kind&&!part));
  const opts=known.options.map(e=>option(e.id,e.name,event.id)).join("");
  const custom=Object.entries(labels).map(([k,n])=>option("propia-"+k,n,event.id)).join("");
  const target=routeFor("programa",day,event.id,variant);
  return headings("Programa del coro","Armar misa","Elegí la celebración y los cantos para cada momento.",
    navlink(target,"Ver programa"))+
  `<div class="two-column"><div class="stack"><section class="card">
    <div class="formgrid">
      ${label("Fecha",dayInput("build-date",day))}
      ${label("Celebración",pick("celebration",opts+`<optgroup label="Elegir otra celebración">${custom}</optgroup>`))}
      ${variant?label("Misa de Navidad",pick("variant",Object.entries(christmas).map(([k,n])=>option(k,n,variant)).join(""))):""}
    </div>
    ${known.options.some(e=>e.scope)&&known.options.length>1?`<p class="notice">Hay una fecha propia y otras opciones en el calendario. Elegí la celebración que confirmó la parroquia.</p>`:""}
    <h2 class="section-space">Cantos por momento</h2>
    <div class="slots">${slots.map((s,i)=>slotCard(s,current,items,i)).join("")}</div>
  </section></div><div class="stack">
    ${readings(day,event,variant)}
    ${duplicateMassCard(current)}
    <section class="card"><h3>Tu programa</h3><p class="muted card-date">${items.length} ${items.length===1?"canto elegido":"cantos elegidos"}. Se guarda en este navegador.</p>
    <div class="actions section-space">${btn("print-mass","Imprimir misa / PDF",items.length?"":"disabled","small")}${navlink(target,"Abrir programa","button small secondary")}${btn("whatsapp","Enviar por WhatsApp")}</div></section>
    ${unplaced.length?`<section class="card"><h3>Cantos de la celebración</h3>
    <p class="muted card-date">El coro todavía tiene que confirmar en qué momento van.</p>
    ${unplaced.map(s=>`<div class="song-row"><button class="song-button" data-do="song" ${val("song",s.id)}>${h(s.title)}</button></div>`).join("")}</section>`:""}
    </div></div>`;
}
function versionDetails(song,index,steps=0,item="") {
  const v=versions(song)[index]??versions(song)[0];
  if(!v)return "<p class='empty'>Este canto todavía no tiene acordes ni audio cargados.</p>";
  const attrs=[val("song",song.id),val("index",index),val("steps",steps),val("item",item)].join(" ");
  return `<div class="score-player" ${attrs}>
    ${v.chords?.trim()?`<div class="actions score-tools" aria-label="Controles del canto">
      ${btn("lower-tone","− ½ tono")}${btn("raise-tone","+ ½ tono")}${btn("reset-tone","Tono original")}
      <strong class="score-tone" aria-live="polite">${h(tone(song,index,steps))}</strong>
      ${btn("scroll-score","Desplazar",'aria-pressed="false"')}${label("Velocidad",'<select class="score-speed"><option value="18">Lenta</option><option value="32" selected>Media</option><option value="53">Rápida</option></select>')}
    </div>`:""}${scoreMarkup(transposeScore(v.chords,steps))}
    ${v.audio&&!v.audio.includes("drive.google.com")?`<div class="actions">${link(v.audio,"Escuchar audio del coro")}</div>`:""}
  </div>`;
}
function stopScroll() {
  cancelAnimationFrame(scrollFrame);
  scrollFrame=0;
  document.querySelector('[data-do="scroll-score"][aria-pressed="true"]')?.setAttribute("aria-pressed","false");
  for(const b of document.querySelectorAll('[data-do="scroll-score"]'))b.textContent="Desplazar";
}
function toggleScroll(button,player) {
  if(scrollFrame){stopScroll();return;}
  const container=player.closest("dialog")??document.scrollingElement;
  const speed=player.querySelector(".score-speed");
  let last,top=container.scrollTop,expected=container.scrollTop;
  button.setAttribute("aria-pressed","true");
  button.textContent="Pausar";
  function tick(now) {
    if(!button.isConnected||!container.isConnected){stopScroll();return;}
    if(Math.abs(container.scrollTop-expected)>3)top=container.scrollTop;
    if(last!==undefined)top+=Math.min(50,now-last)*Number(speed.value)/1000;
    last=now;
    container.scrollTop=top;
    expected=container.scrollTop;
    if(container.scrollHeight-container.clientHeight-expected<=1){stopScroll();return;}
    scrollFrame=requestAnimationFrame(tick);
  }
  scrollFrame=requestAnimationFrame(tick);
}
function changeTone(action,player,current) {
  const {song:id,index,item}=player.dataset;
  const song=byId.get(id);
  const steps=action==="reset-tone"?0:Math.max(-12,Math.min(12,Number(player.dataset.steps)+(action==="raise-tone"?1:-1)));
  player.dataset.steps=steps;
  player.querySelector(".score-tone").textContent=tone(song,index,steps);
  player.querySelector(".song-score").textContent=transposeScore(versions(song)[index].chords,steps);
  if(item) {
    const items=itemsFor(current);
    savePlan(current,items.map(row=>row.id===item?{...row,steps}:row));
    const text=view.querySelector('[data-tone-item="'+CSS.escape(item)+'"]');
    if(text)text.textContent=slotLabel(items.find(row=>row.id===item).slot,current.event.kind)+" · "+tone(song,index,steps);
  }
}
const scoreMarkup = score => score?.trim()?`<pre class="song-score">${h(score)}</pre>`:"<p class='empty'>Letra y acordes pendientes de cargar en Administración.</p>";
function snapshot(current) {
  const {day,event,variant}=current;
  const items=itemsFor(current);
  return {
    title:event.name+(variant?" · "+christmas[variant]:""),
    date:day,
    refs:readingsFor(day,event,variant).refs,
    songs:templates[event.kind].flatMap(slot=>items.filter(row=>row.slot===slot).map(row=>{
      const song=byId.get(row.song);
      return {title:song.title,slot:slotLabel(slot,event.kind),tone:tone(song,row.version,row.steps),score:transposeScore(versions(song)[row.version]?.chords,row.steps)};
    })),
  };
}
function printableScore(score) {
  if(!score?.trim())return scoreMarkup(score);
  const blocks=printScoreGroups(score).map(group=>`<pre class="print-score-block">${group.trim()?h(group):"<br>"}</pre>`);
  return `<div class="song-score printable-score">${blocks.join("")}</div>`;
}

function completeProgram(value,back="") {
  return headings("Programa del coro",value.title,dateLabel(value.date),back)+`
    <div class="actions bottom-space">${btn("print","Imprimir o guardar como PDF","","small")}</div>
    ${value.refs.length?`<section class="card bottom-space"><h2>Lecturas de la misa</h2><ul class="reading-list">
      ${value.refs.map(([part,ref])=>`<li><span>${h(part)}</span><strong>${h(ref)}</strong></li>`).join("")}</ul></section>`:""}
    <div class="stack bottom-space">${value.songs.map(song=>`<article class="card printable-song">
      <header class="printable-song-heading">
        <p class="eyebrow">${h(song.slot)}</p><h2>${h(song.title)}</h2>
        <p class="muted">${h(song.tone)}</p>
      </header>
      ${printableScore(song.score)}
    </article>`).join("")||"<p class='empty'>Agregá un canto al programa para imprimirlo.</p>"}</div>`;
}
function fullPrint(params) {
  const current=chosen(params);
  return completeProgram(snapshot(current),navlink(routeFor("programa",current.day,current.event.id,current.variant),"Volver al programa","button secondary"));
}
function program(params) {
  const current=chosen(params), {day,event,variant}=current;
  const items=templates[event.kind].flatMap(s=>itemsFor(current).filter(r=>r.slot===s));
  singer=Math.max(0,Math.min(singer,items.length-1));
  const row=items[singer], song=row&&byId.get(row.song);
  return headings("Programa del coro",event.name,dateLabel(day)+(variant?" · "+christmas[variant]:""),navlink(routeFor("armar",day,event.id,variant),"Editar programa","button secondary"))+
    `<div class="two-column"><div class="stack">
    <section class="card">
      <h2>Orden de los cantos</h2>
      ${items.length?items.map((r,i)=>`<div class="song-row"><div><strong>${h(byId.get(r.song).title)}</strong><p class="muted" ${val("tone-item",r.id)}>${h(slotLabel(r.slot,event.kind))} · ${h(tone(byId.get(r.song),r.version,r.steps))}</p></div>${btn("sing","Abrir",val("index",i))}</div>`).join(""):`<p class="empty">Agregá un canto desde el armador para verlo acá.</p>`}
      <div class="actions section-space">${btn("whatsapp","Enviar por WhatsApp","","small")}${btn("copy","Copiar programa")}
        ${btn("print-mass","Imprimir misa / PDF",items.length?"":"disabled")}</div>
    </section>
    ${song?`<section class="card" id="sing-card"><div class="eyebrow">${h(slotLabel(row.slot,event.kind))} · ${singer+1} de ${items.length}</div><h2>${h(song.title)}</h2>
      ${versionDetails(song,row.version,row.steps,row.id)}<div class="actions section-space">${btn("sing","Canto anterior",val("index",singer-1)+(singer===0?" disabled":""))}${btn("sing","Canto siguiente",val("index",singer+1)+(singer===items.length-1?" disabled":""),"small")}</div>
    </section>`:""}</div>
    ${readings(day,event,variant)}</div>`;
}
function render() {
  if(!dialog.open)stopScroll();
  const [page,params]=route();
  byId=new Map(repertoire.map(song=>[song.id,{...song,...data.songEdits[song.id]}]));
  for(const [id,edit] of Object.entries(data.songEdits)) {
    if(!byId.has(id))byId.set(id,{id,versions:[],...edit});
  }
  sorted=[...byId.values()].filter(song=>!song.hidden&&!song.deleted).sort((a,b)=>a.title.localeCompare(b.title,"es"));
  document.querySelectorAll("nav a").forEach(a=>a.getAttribute("href")==="#"+page ? a.setAttribute("aria-current","page") : a.removeAttribute("aria-current"));
  if(page==="admin") {
    if(canConnect&&!adminSession?.signedIn){showAdminSignIn();return;}
    mountAdmin(view,{params,h,normalize,byId,versions,data,save,render,announce,
      publish:canConnect&&remoteCatalog?publishCatalog:null,logout:canConnect?logoutAdmin:null,
      history:canConnect?{list:()=>historyRequest(),restore:restoreCatalogDraft}:null});
    return;
  }
  view.innerHTML=({inicio:home,calendario:calendarView,cancionero:catalog,armar:builder,programa:program,imprimir:fullPrint,
    compartir:()=>sharedProgram?completeProgram(sharedProgram):'<p class="card section-space" role="status">Cargando programa compartido…</p>'}[page]??home)(params);
}
function dialogShow(title,content) {
  stopScroll();
  dialog.innerHTML=`<header class="dialog-head"><h2>${h(title)}</h2>${btn("close","Cerrar")}</header>${content}`;
  if(!dialog.open)dialog.showModal();
}
function songDialog(song,index=0,row) {
  const options=versions(song).map((v,i)=>option(String(i),v.tone||"Tono sin indicar",String(index))).join("");
  dialogShow(song.title,`<p class="muted">${h(classification(song))}</p>
    <div class="section-space">${label("Tono o versión",`<select id="song-version" ${val("song",song.id)}>${options}</select>`)}</div>
    ${versionDetails(song,index,index===row?.version?row.steps:0,index===row?.version?row.id:"")}`);
}
function manualResults(slot,q,current) {
  const existing=itemsFor(current).filter(r=>r.slot===slot);
  return sorted.filter(song=>canAddToSlot(song,current,slot)&&matches(song.title,q)&&!existing.some(row=>row.song===song.id))
    .slice(0,20).map(song=>`<div class="song-row">
    <div><strong>${h(song.title)}</strong></div>
    ${btn("add","Agregar",val("song",song.id)+" "+val("slot",slot))}</div>`).join("")||"<p class='empty'>No encontramos cantos asignados a este momento.</p>";
}
function rememberSlots() {
  openSlots=new Set([...view.querySelectorAll(".slot[open]")].map(el=>el.dataset.slot));
}
function add(current,song,slot) {
  if(!canAddToSlot(song,current,slot))return;
  const items=itemsFor(current);
  if(items.some(r=>r.song===song.id&&r.slot===slot))return;
  const previous=items.find(r=>r.song===song.id);
  if(previous){
    dialogShow("Este canto ya está en el programa",`<p>${h(song.title)} ya figura en ${h(slotLabel(previous.slot,current.event.kind))}. Podés usarlo también en ${h(slotLabel(slot,current.event.kind))}.</p>
      <div class="actions section-space">${btn("confirm-add","Agregar también",val("song",song.id)+" "+val("slot",slot),"small")}${btn("close","Cancelar")}</div>`);
    return;
  }
  addConfirmed(current,song,slot);
}
function addConfirmed(current,song,slot) {
  const items=itemsFor(current);
  if(!canAddToSlot(song,current,slot)||items.some(row=>row.song===song.id&&row.slot===slot))return;
  if(!savePlan(current,[...items,{id:crypto.randomUUID(),song:song.id,slot,version:0}]))return;
  rememberSlots();
  openSlots.add(slot);
  if(dialog.open)dialog.close();
  render();
  announce(song.title+" agregado.");
}
async function copyProgram(current) {
  const {day,event,variant}=current;
  const items=templates[event.kind].flatMap(s=>itemsFor(current).filter(r=>r.slot===s));
  if(!items.length){announce("Agregá al menos un canto al programa.");return;}
  const text=[event.name+(variant?" · "+christmas[variant]:""),dateLabel(day),"Santa Juana de Arco · Ciudadela","",
    ...snapshot(current).songs.map(s=>s.slot+" — "+s.title+(s.tone==="Tono sin indicar"?"":" ("+s.tone+")"))].join("\n");
  try { await navigator.clipboard.writeText(text); announce("Programa copiado para compartir."); }
  catch { dialogShow("Copiar programa",`<textarea readonly aria-label="Programa del coro">${h(text)}</textarea>`); }
}
async function loadCatalog() {
  if(!canConnect)return;
  try {
    const response=await fetch("/api/catalog");
    if(!response.ok)return;
    const remote=await response.json();
    if(!remote.catalog||!Number.isInteger(remote.revision))return;
    remoteCatalog=remote;
    const local=catalogFields(data);
    const pristine=Object.values(local).every(map=>!Object.keys(map).length);
    const unchanged=data.syncedCatalog===JSON.stringify(local);
    if((pristine&&data.syncedCatalog===undefined)||unchanged) {
      data={...data,...remote.catalog,catalogRevision:remote.revision,syncedCatalog:JSON.stringify(catalogFields(remote.catalog))};
      save();
    }
    render();
  } catch { /* El archivo descargable puede funcionar sin servidor. */ }
}
async function adminRequest(method,credentials) {
  const response=await fetch("/api/admin/session",{
    method,
    ...(credentials?{headers:{"Content-Type":"application/json"},body:JSON.stringify(credentials)}:{})
  });
  if(!response.headers.get("content-type")?.includes("application/json"))throw new Error("No se pudo conectar con Administración.");
  const result=await response.json();
  if(!response.ok)throw new Error(result.error);
  return result;
}

function showAdminSignIn() {
  const header=headings("Cancionero Santa Juana","Administración","");
  if(!adminSession){view.innerHTML=header+'<p class="card" role="status">Comprobando el acceso…</p>';return;}
  if(!adminSession.configured){
    view.innerHTML=header+'<section class="card"><p>El acceso de Administración todavía no está disponible.</p></section>';
    return;
  }
  view.innerHTML=header+`<form id="admin-sign-in" class="card stack admin-sign-in">
    <label>Correo electrónico<input name="email" type="email" autocomplete="username" required maxlength="254"></label>
    <label>Contraseña<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label>
    <div><button class="button" type="submit">Iniciar sesión</button></div><p class="muted" role="alert" id="admin-login-error" hidden></p>
  </form>`;
  view.querySelector("#admin-sign-in").addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const button=form.querySelector("button");
    const feedback=form.querySelector("#admin-login-error");
    feedback.hidden=true;
    button.disabled=true;
    try {
      const {signedIn}=await adminRequest("POST",Object.fromEntries(new FormData(form)));
      adminSession={configured:true,signedIn};
      if(route()[0]==="admin")render();
    } catch(error) {
      feedback.textContent=error.message;
      feedback.hidden=false;
    } finally {button.disabled=false;}
  });
}

async function loadAdminSession() {
  if(!canConnect||route()[0]!=="admin")return;
  try {adminSession=await adminRequest("GET");}
  catch {adminSession={configured:false,signedIn:false};}
  if(route()[0]==="admin")render();
}

async function logoutAdmin() {
  await adminRequest("DELETE");
  adminSession={configured:true,signedIn:false};
  if(route()[0]==="admin")render();
}

async function historyRequest(revision) {
  const response=await fetch("/api/admin/history"+(revision===undefined?"":"/"+revision));
  if(response.status===401){adminSession={configured:true,signedIn:false};render();}
  const result=await response.json();
  if(!response.ok)throw new Error(result.error);
  return result;
}

async function restoreCatalogDraft(revision) {
  const {catalog,currentRevision,currentCatalog}=await historyRequest(revision);
  const next={...data,...catalog,catalogRevision:currentRevision,syncedCatalog:JSON.stringify(catalogFields(currentCatalog))};
  if(!save(next))throw new Error("No se pudo guardar la recuperación en este navegador.");
}

async function publishCatalog() {
  const catalog=catalogFields(data);
  const response=await fetch("/api/catalog",{method:"PUT",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({revision:data.catalogRevision??0,catalog})});
  const result=await response.json();
  if(response.status===401){adminSession={configured:true,signedIn:false};render();}
  if(!response.ok)throw new Error(result.error);
  save({...data,catalogRevision:result.revision,syncedCatalog:JSON.stringify(catalog)});
  if(route()[0]==="admin")render();
}
async function loadShared() {
  const [page,params]=route();
  if(page!=="compartir")return;
  sharedProgram=null;
  const hash=location.hash;
  try {
    const id=params.get("id");
    if(!canConnect||!/^[a-f0-9]{32}$/.test(id??""))throw new Error();
    const response=await fetch("/api/programs/"+id);
    if(!response.ok)throw new Error();
    const value=checkProgram(await response.json());
    if(hash===location.hash){sharedProgram=value;render();}
  } catch {
    if(hash===location.hash)view.innerHTML='<p class="card section-space">No se pudo abrir el programa compartido.</p>';
  }
}
async function sendWhatsApp(current) {
  const value=snapshot(current);
  if(!value.songs.length){announce("Agregá al menos un canto al programa.");return;}
  const list=value.songs.map(s=>s.slot+" — "+s.title+(s.tone==="Tono sin indicar"?"":" ("+s.tone+")"));
  let message=[value.title,dateLabel(value.date),"",...list].join("\n");
  let note="Para adjuntar toda la misa con letras y acordes, guardala como PDF desde Imprimir misa / PDF.";
  if(remoteCatalog) {
    try {
      const response=await fetch("/api/programs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)});
      const result=await response.json();
      if(!response.ok)throw new Error();
      const url=new URL(location.href);
      url.hash="compartir?id="+result.id;
      message=[value.title,dateLabel(value.date),url.href].join("\n");
      note="El enlace abre la misa completa con letras y acordes.";
    } catch { /* Se mantiene disponible el envío del orden y la impresión. */ }
  }
  dialogShow("Enviar por WhatsApp",`<p>${h(note)}</p><div class="actions section-space">
    ${link("https://wa.me/?text="+encodeURIComponent(message),"Abrir WhatsApp")}</div>`);
}
document.addEventListener("click",async event=>{
  const b=event.target.closest("[data-do]");
  if(!b)return;
  const a=b.dataset;
  const [,params]=route();
  const current=chosen(params);
  const song=byId.get(a.song);
  if(a.do==="prev-month"||a.do==="next-month"){month=monthShift(month,a.do==="prev-month"?-1:1); chosenDay=month;render();}
  if(a.do==="day"){chosenDay=a.date;render();view.querySelector('[aria-pressed="true"]')?.focus();}
  const player=b.closest(".score-player");
  if(player&&["lower-tone","raise-tone","reset-tone"].includes(a.do))changeTone(a.do,player,current);
  if(player&&a.do==="scroll-score")toggleScroll(b,player);
  if(a.do==="song"&&song)songDialog(song,+a.version||0,itemsFor(current).find(row=>row.id===a.item));
  if(a.do==="close")dialog.close();
  if(a.do==="manual"){
    const title=slotLabel(a.slot,current.event.kind);
    dialogShow(title,`<label>Buscar cantos de ${h(title)}<input type="search" id="manual-search" ${val("slot",a.slot)} placeholder="Nombre del canto"></label>
      <div id="manual-results">${manualResults(a.slot,"",current)}</div>`);
    dialog.querySelector("#manual-search").focus();
  }
  if(a.do==="add"&&song)add(current,song,a.slot);
  if(a.do==="confirm-add"&&song)addConfirmed(current,song,a.slot);
  if(a.do==="remove"){rememberSlots();savePlan(current,itemsFor(current).filter(r=>r.id!==a.item));render();announce("Canto quitado.");}
  if(a.do==="copy")await copyProgram(current);
  if(a.do==="whatsapp")await sendWhatsApp(current);
  if(a.do==="print-mass" && itemsFor(current).length){
    const printRoute=routeFor("imprimir",current.day,current.event.id,current.variant);
    history.pushState(null,"","#"+printRoute);
    render();
    window.scrollTo(0,0);
    window.print();
  }
  if(a.do==="print")window.print();
  if(a.do==="sing"){singer=+a.index;render();view.querySelector("#sing-card")?.scrollIntoView({block:"start"});}
});
document.addEventListener("submit",event=>{
  if(event.target.id!=="duplicate-mass")return;
  event.preventDefault();
  const current=chosen(route()[1]);
  const sourceId=event.target.querySelector("#duplicate-source").value;
  const source=savedMasses(current).find(([id])=>id===sourceId)?.[1];
  if(!source)return;
  const items=itemsFor(current);
  const seen=new Set(items.map(row=>JSON.stringify([row.slot,row.song])));
  let incompatible=0;
  const copied=[];
  for(const row of source.items){
    const song=byId.get(row.song);
    if(!canAddToSlot(song,current,row.slot)){incompatible++;continue;}
    const slotAndSong=JSON.stringify([row.slot,row.song]);
    if(seen.has(slotAndSong))continue;
    seen.add(slotAndSong);
    const hasVersion=Boolean(versions(song)[row.version]);
    copied.push({...row,id:crypto.randomUUID(),version:hasVersion?row.version:0,steps:hasVersion?(row.steps??0):0});
  }
  if(!copied.length){
    announce(incompatible?"No hay cantos nuevos que se puedan copiar a esta celebración.":"Esta misa ya tiene esos cantos.");
    return;
  }
  if(!savePlan(current,[...items,...copied]))return;
  rememberSlots();
  render();
  announce(`Cantos copiados: ${copied.length}.${incompatible?" Omitidos por no estar disponibles: "+incompatible+".":""}`);
});
document.addEventListener("input",event=>{
  const el=event.target;
  if(el.id==="search"){query=el.value;document.querySelector("#catalog-results").innerHTML=catalogResults();}
  if(el.id==="manual-search"){const [,p]=route();dialog.querySelector("#manual-results").innerHTML=manualResults(el.dataset.slot,el.value,chosen(p));}
});
document.addEventListener("change",event=>{
  const el=event.target;
  const [,params]=route();
  const current=chosen(params);
  if(el.id==="place-filter"||el.id==="celebration-filter"){
    if(el.id==="place-filter")placeFilter=el.value; else celebrationFilter=el.value;
    document.querySelector("#catalog-results").innerHTML=catalogResults();
  }
  if(el.id==="build-date"&&el.validity.valid)location.hash=routeFor("armar",el.value);
  if(el.id==="celebration")location.hash=routeFor("armar",current.day,el.value);
  if(el.id==="variant")location.hash=routeFor("armar",current.day,current.event.id,el.value);
  if(el.id==="song-version")songDialog(byId.get(el.dataset.song),+el.value,itemsFor(current).find(row=>row.id===dialog.querySelector(".score-player")?.dataset.item));
  if(el.id.startsWith("v-")){
    const id=el.id.slice(2);
    savePlan(current,itemsFor(current).map(r=>r.id===id?{...r,version:+el.value,steps:0}:r));
    announce("Tono actualizado.");
  }
});
dialog.addEventListener("close",stopScroll);
window.addEventListener("hashchange",()=>{stopScroll();openSlots=new Set();singer=0;sharedProgram=null;render();void loadShared();void loadAdminSession();window.scrollTo(0,0);});
render();
void loadAdminSession();
void loadShared();
void loadCatalog();
