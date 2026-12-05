import {allSlots, labels, templates, today, slotLabel} from "./liturgy.mjs";

const FORMAT = "cancionero-santa-juana";
const MAX_BYTES = 5 * 1024 * 1024;
const idPattern = /^[a-z0-9][a-z0-9-]{0,179}$/;
const hasOwn = (object,key) => Object.hasOwn(object,key);
const slotsFor = kind => kind==="*" ? allSlots : templates[kind]??[];
const allowedKind = kind => kind==="*" || hasOwn(templates,kind);
const validText = (value,max) => typeof value==="string" && value.length<=max;
const record = value => value && typeof value==="object" && !Array.isArray(value);

export function safeUrl(value) {
  if(typeof value!=="string" || !value.trim())return false;
  try {
    const url=new URL(value);
    return ["https:","http:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

function validVersion(version) {
  return record(version) && validText(version.tone,70) && validText(version.chords,20000) &&
    ["url","audio"].every(key=>validText(version[key],2000) && (!version[key]||safeUrl(version[key])));
}

function validUse(use) {
  return Array.isArray(use) && use.length===2 && allowedKind(use[0]) &&
    (use[1]==="" || slotsFor(use[0]).includes(use[1]));
}

export function parseBackup(raw) {
  const payload=JSON.parse(raw);
  if(!record(payload)||payload.format!==FORMAT||payload.version!==1||!record(payload.data))throw new Error("Este archivo no es una copia de Cancionero Santa Juana.");
  const {plans,versions,songEdits,toneEdits}=payload.data;
  const validMap=(entries,valid)=>record(entries)&&Object.entries(entries).every(([id,value])=>
    idPattern.test(id)&&!hasOwn(Object.prototype,id)&&valid(value));
  const songsOk=validMap(songEdits,song=>record(song)&&validText(song.title,150)&&song.title.trim()&&
    typeof song.hidden==="boolean"&&(song.deleted===undefined||song.deleted===true)&&Array.isArray(song.uses)&&song.uses.every(validUse));
  const versionsOk=validMap(versions,list=>Array.isArray(list)&&list.every(validVersion));
  const tonesOk=validMap(toneEdits,edits=>record(edits)&&Object.entries(edits).every(([index,value])=>/^\d{1,5}$/.test(index)&&validVersion(value)));
  const plansOk=record(plans)&&Object.entries(plans).every(([key,plan])=>record(plan)&&
    /^\d{4}-\d{2}-\d{2}$/.test(plan.day)&&validText(plan.event,100)&&validText(plan.variant,20)&&
    key===[plan.day,plan.event,plan.variant].join("|")&&Number.isFinite(plan.changed)&&
    Array.isArray(plan.items)&&plan.items.every(row=>record(row)&&idPattern.test(row.id)&&idPattern.test(row.song)&&
      allSlots.includes(row.slot)&&Number.isSafeInteger(row.version)&&row.version>=0&&
      (row.steps===undefined||(Number.isInteger(row.steps)&&Math.abs(row.steps)<=12))));
  if(!songsOk||!versionsOk||!tonesOk||!plansOk)throw new Error("La copia tiene cantos, tonos o programas con datos inválidos.");
  return {
    plans:Object.fromEntries(Object.entries(plans).map(([key,{day,event,variant,changed,items}])=>
      [key,{day,event,variant,changed,items:items.map(({id,song,slot,version,steps})=>({id,song,slot,version,steps}))}])),
    versions,
    songEdits:Object.fromEntries(Object.entries(songEdits).map(([id,{title,hidden,uses,deleted}])=>[id,{title,hidden,uses,...(deleted?{deleted:true}:{})}])),
    toneEdits,
  };
}

export function mountAdmin(view,{params,h,normalize,byId,versions,data,save,render,announce,publish,logout,history}) {
  const selected=byId.get(params.get("canto"));
  const song=selected?.deleted?undefined:selected;
  const adding=params.has("nuevo");
  const list=[...byId.values()].filter(item=>!item.deleted).sort((a,b)=>a.title.localeCompare(b.title,"es"));
  const songLink = song => "#admin?canto="+encodeURIComponent(song.id);
  const button=(name,text,primary=false)=>`<button type="button" class="button small ${primary?"":"secondary"}" data-admin="${name}">${text}</button>`;
  const options=(entries,chosen)=>entries.map(([value,title])=>`<option value="${h(value)}" ${chosen===value?"selected":""}>${h(title)}</option>`).join("");
  const kindOptions=[["*","Todas las celebraciones"],...Object.entries(labels)];
  const slotOptions = (kind,selected) => options([["","Momento por confirmar"],...slotsFor(kind).map(slot=>[slot,slotLabel(slot,kind)])],selected);
  const useRow = ([kind,slot]) => `<div class="admin-use">
    <label>Celebración<select class="admin-kind">${options(kindOptions,kind)}</select></label>
    <label>Momento<select class="admin-slot">${slotOptions(kind,slot)}</select></label>
    ${button("remove-use","Quitar uso")}
  </div>`;
  const listing = query => {
    const filtered=list.filter(s=>normalize(s.title).includes(normalize(query)));
    return filtered.map(s=>`<li><a href="${songLink(s)}" ${song?.id===s.id?'aria-current="true"':""}>
      ${h(s.title)}${s.hidden?' <span class="pill">Oculto</span>':""}</a></li>`).join("")||"<li>No encontramos cantos.</li>";
  };
  const toneEntries=song?versions(song):[];
  const toneOptions=[["nuevo","Agregar otro tono"],...toneEntries.map((v,i)=>[String(i),v.tone||"Tono sin indicar"])];
  const selectedTone=toneEntries.length?"0":"nuevo";
  const toneFields = index => {
    const value=toneEntries[index]??{};
    return `<label>Tono<input name="tone" value="${h(value.tone)}" maxlength="70" placeholder="Ej. La menor"></label>
      <label>Letra y acordes<textarea class="score-editor" name="chords" maxlength="20000" spellcheck="false" aria-describedby="score-editor-help">${h(value.chords)}</textarea></label>
      <p class="muted" id="score-editor-help">Agregá, corregí o borrá acordes en el texto. Podés ponerlos arriba de la letra o entre corchetes, como [Sol].</p>
      <details><summary>Vista previa de la hoja</summary>
        <pre class="song-score" data-score-preview>${h(value.chords?.trim()?value.chords:"La hoja está vacía.")}</pre>
      </details>
      <div class="formgrid">
        <label>Enlace a la hoja de acordes<input name="url" type="url" value="${h(value.url)}" maxlength="2000"></label>
        <label>Enlace al audio<input name="audio" type="url" value="${h(value.audio)}" maxlength="2000"></label>
      </div>`;
  };
  const editor=(adding||song) ? `<section class="card stack">
    <h2>${song?h(song.title):"Nuevo canto"}</h2>
    <form id="admin-song" class="stack">
      <label>Nombre del canto<input name="title" value="${h(song?.title)}" required maxlength="150"></label>
      <fieldset class="admin-fieldset"><legend>Usos del canto</legend>
        <div id="admin-uses">${(song?.uses??[]).map(useRow).join("")}</div>
        ${button("add-use","Agregar uso")}
      </fieldset>
      <label class="admin-check"><input type="checkbox" name="hidden" ${song?.hidden?"checked":""}> Ocultar del cancionero y de las sugerencias</label>
      <div class="actions">
        <button class="button" type="submit">Guardar canto</button>
        ${song?'<button class="button secondary small admin-delete" type="button" id="admin-delete-song">Eliminar canto</button>':""}
      </div>
    </form>
  </section>${song?`<section class="card stack"><h2>Tonos y acordes</h2>
    <form id="admin-tone" class="stack"><label>Versión<select name="version">${options(toneOptions,selectedTone)}</select></label>
      <div class="stack" id="admin-tone-fields">${toneFields(selectedTone)}</div><div><button class="button" type="submit">Guardar versión</button></div>
    </form></section>`:""}` : '<section class="card"><h2>Elegí un canto para editar</h2><p class="card-date muted">También podés agregar un canto nuevo al repertorio.</p></section>';
  view.innerHTML=`<header class="page-head"><div><div class="eyebrow">Cancionero Santa Juana</div>
    <h1>Administración</h1><p class="muted">Los cambios se guardan en este navegador.</p></div>
    <div class="actions"><a class="button" href="#admin?nuevo">Nuevo canto</a>${logout?button("logout","Cerrar sesión"):""}</div></header>
    <div class="two-column admin-layout"><div class="stack">${editor}</div>
    <aside class="stack"><section class="card stack"><h2>Cantos</h2>
      <label>Buscar por nombre<input id="admin-search" type="search" placeholder="Ej. Soy peregrino"></label>
      <ul id="admin-results" class="admin-results">${listing("")}</ul>
    </section>${publish?`<section class="card stack"><h2>Publicar cancionero</h2>
      <p class="muted">Aplica los cambios del cancionero en la web de la parroquia.</p>
      <form id="admin-publish" class="stack">
      <div><button class="button small" type="submit">Publicar cambios</button></div></form>
    </section>`:""}${history?`<section class="card stack">
      <h2>Historial del cancionero</h2>
      <p class="muted">Recuperá una versión publicada como borrador para revisarla antes de publicar.</p>
      <div>${button("history","Ver versiones anteriores")}</div>
      <div id="admin-history" aria-live="polite"></div>
    </section>`:""}<section class="card stack"><h2>Copia de seguridad</h2>
      <p class="muted">Incluye las ediciones del cancionero, los tonos y los programas guardados.</p>
      <div>${button("export","Descargar copia",true)}</div>
      <details><summary>Restaurar una copia</summary>
        <form id="admin-restore" class="stack section-space">
          <label>Archivo JSON<input name="backup" type="file" accept=".json,application/json" required></label>
          <label class="admin-check"><input name="confirmed" type="checkbox" required> Reemplazar los datos guardados en este navegador</label>
          <div><button class="button secondary small" type="submit">Restaurar copia</button></div>
        </form></details>
    </section></aside></div>`;

  view.querySelector("#admin-search").addEventListener("input",event=>{
    view.querySelector("#admin-results").innerHTML=listing(event.target.value);
  });
  view.querySelector("#admin-uses")?.addEventListener("change",event=>{
    if(!event.target.matches(".admin-kind"))return;
    const slot=event.target.closest(".admin-use").querySelector(".admin-slot");
    slot.innerHTML=slotOptions(event.target.value,slot.value);
  });
  view.querySelector("#admin-tone")?.addEventListener("input",event=>{
    if(event.target.name!=="chords")return;
    view.querySelector("[data-score-preview]").textContent=event.target.value.trim()?event.target.value:"La hoja está vacía.";
  });
  view.querySelector("#admin-tone select")?.addEventListener("change",event=>{
    view.querySelector("#admin-tone-fields").innerHTML=toneFields(event.target.value);
  });
  view.querySelectorAll("[data-admin]").forEach(b=>{
    if(b.dataset.admin!=="remove-use")b.addEventListener("click",()=>{
      if(b.dataset.admin==="add-use"){
        const uses=view.querySelector("#admin-uses");
        uses.insertAdjacentHTML("beforeend",useRow(["*",""]));
        uses.lastElementChild.querySelector("select").focus();
      }
      if(b.dataset.admin==="export"){
        const blob=new Blob([JSON.stringify({format:FORMAT,version:1,data},null,2)],{type:"application/json"});
        const url=URL.createObjectURL(blob);
        const a=document.createElement("a");
        a.href=url;
        a.download=`cancionero-santa-juana-${today()}.json`;
        a.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
    });
  });
  view.querySelector("#admin-uses")?.addEventListener("click",event=>{
    if(event.target.closest('[data-admin="remove-use"]'))event.target.closest(".admin-use").remove();
  });
  view.querySelector("#admin-delete-song")?.addEventListener("click",()=>{
    const message=`¿Eliminar «${song.title}» del cancionero?`+
      (publish?"\n\nPublicá los cambios para aplicar la eliminación a todo el coro.":"");
    if(!window.confirm(message))return;
    const {id,title,hidden=false,uses}=song;
    const edit={title,hidden,uses,deleted:true};
    if(!save({...data,songEdits:{...data.songEdits,[id]:edit}}))return;
    location.hash="admin";
    announce(publish?"Canto eliminado del borrador. Publicá los cambios para aplicarlos.":"Canto eliminado.");
  });
  view.querySelector("#admin-song")?.addEventListener("submit",event=>{
    event.preventDefault();
    const form=new FormData(event.target);
    const title=form.get("title").trim();
    if(!title){announce("Completá el nombre del canto.");return;}
    if(list.some(s=>s.id!==song?.id&&normalize(s.title)===normalize(title))){announce("Ya existe un canto con ese nombre.");return;}
    const uses=[...view.querySelectorAll(".admin-use")].map(row=>[row.querySelector(".admin-kind").value,row.querySelector(".admin-slot").value]);
    const unique=uses.filter(([kind,slot],i)=>uses.findIndex(([a,b])=>kind===a&&slot===b)===i);
    const id=song?.id??"local-"+crypto.randomUUID();
    const edit={title,uses:unique,hidden:form.has("hidden")};
    if(!save({...data,songEdits:{...data.songEdits,[id]:edit}}))return;
    if(!song)location.hash=songLink({id}); else render();
    announce("Canto guardado.");
  });
  view.querySelector("#admin-tone")?.addEventListener("submit",event=>{
    event.preventDefault();
    const form=new FormData(event.target);
    const fields=["tone","chords","url","audio"];
    const version=Object.fromEntries(fields.map(field=>[field,form.get(field).trim()]));
    const index=form.get("version");
    if((index==="nuevo"&&fields.every(field=>!version[field]))||!validVersion(version)){announce("Completá al menos un dato para una versión nueva y usá enlaces HTTP o HTTPS.");return;}
    const next=index==="nuevo" ?
      {...data,versions:{...data.versions,[song.id]:[...(data.versions[song.id]??[]),version]}} :
      {...data,toneEdits:{...data.toneEdits,[song.id]:{...data.toneEdits[song.id],[index]:version}}};
    if(save(next)){
      render();
      const select=view.querySelector("#admin-tone select");
      select.value=index==="nuevo"?String(toneEntries.length):index;
      select.dispatchEvent(new Event("change"));
      announce("Versión guardada.");
    }
  });
  view.querySelector('[data-admin="logout"]')?.addEventListener("click",async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try { await logout(); }
    catch(error){announce(error.message);}
    finally {button.disabled=false;}
  });
  view.querySelector('[data-admin="history"]')?.addEventListener("click",async event=>{
    const trigger=event.currentTarget;
    const panel=view.querySelector("#admin-history");
    trigger.disabled=true;
    panel.textContent="Cargando versiones…";
    try {
      const {entries}=await history.list();
      if(!entries.length){panel.textContent="Todavía no hay versiones anteriores.";return;}
      const dateFormat=new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeStyle:"short"});
      const optionsList=entries.map(({revision,publishedAt})=>[
        String(revision),`Versión ${revision}${publishedAt?" · "+dateFormat.format(new Date(publishedAt)):""}`
      ]);
      panel.innerHTML=`<form class="stack">
        <label>Versión anterior<select name="revision">${options(optionsList,optionsList[0][0])}</select></label>
        <label class="admin-check"><input type="checkbox" required> Reemplazar el borrador local del repertorio</label>
        <div><button type="submit" class="button small secondary">Recuperar como borrador</button></div>
      </form>`;
      panel.querySelector("form").addEventListener("submit",async submit=>{
        submit.preventDefault();
        const form=submit.currentTarget;
        const restoreButton=form.querySelector("button");
        restoreButton.disabled=true;
        try {
          await history.restore(Number(new FormData(form).get("revision")));
          render();
          announce("Borrador recuperado. Revisalo antes de publicar.");
        } catch(error){announce(error.message);}
        finally {restoreButton.disabled=false;}
      });
    } catch(error){panel.textContent=error.message;}
    finally {trigger.disabled=false;}
  });
  view.querySelector("#admin-restore").addEventListener("submit",async event=>{
    event.preventDefault();
    const file=new FormData(event.target).get("backup");
    if(!file.size||file.size>MAX_BYTES){announce("Elegí una copia JSON de hasta 5 MB.");return;}
    try {
      const next=parseBackup(await file.text());
      if(save(next)){render();announce("Copia restaurada.");}
    } catch(error) { announce(error instanceof SyntaxError?"El archivo no contiene un JSON válido.":error.message); }
  });
  view.querySelector("#admin-publish")?.addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.target;
    const button=form.querySelector("button");
    button.disabled=true;
    try {
      await publish();
      announce("Cancionero publicado.");
    } catch(error) { announce(error.message); }
    finally { button.disabled=false; }
  });
}
