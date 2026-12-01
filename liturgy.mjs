import {calendar} from "./calendar.mjs";

export const labels = {
  ordinaria: "Misa habitual", adviento: "Adviento", navidad: "Navidad", ceniza: "Miércoles de Ceniza",
  cuaresma: "Cuaresma", ramos: "Domingo de Ramos", jueves: "Jueves Santo · Cena del Señor",
  viernes: "Viernes Santo · Celebración de la Pasión", vigilia: "Vigilia Pascual",
  pascua: "Domingo de Pascua", pascual: "Tiempo pascual", pentecostes: "Pentecostés",
  patronal: "Patronales de Santa Juana", lourdes: "Nuestra Señora de Lourdes",
  jose: "San José Obrero", cinerario: "Misa de Cinerario",
};
const standard = ["Entrada","Señor, ten piedad","Gloria","Salmo responsorial","Aclamación al Evangelio","Ofrendas","Santo","Padrenuestro","Cordero de Dios","Comunión","Postcomunión","Salida"];
const without = (...names) => standard.filter(s => !names.includes(s));
export const templates = {
  ordinaria: standard,
  adviento: without("Gloria"),
  navidad: standard,
  ceniza: without("Señor, ten piedad","Gloria").flatMap(s => s === "Aclamación al Evangelio" ? [s,"Imposición de la ceniza"] : [s]),
  cuaresma: without("Gloria"),
  ramos: ["Bendición de ramos", ...without("Señor, ten piedad","Gloria")],
  jueves: standard.flatMap(s => s === "Aclamación al Evangelio" ? [s,"Lavatorio de los pies"] : s === "Salida" ? ["Traslado al altar de la reserva"] : [s]),
  viernes: ["Salmo responsorial","Antes de la Pasión","Entrada de la cruz","Adoración de la cruz","Comunión","Postcomunión","Salida"],
  vigilia: ["Pregón pascual","Salmos de la Vigilia","Gloria","Aclamación al Evangelio","Letanías de los santos","Liturgia bautismal","Ofrendas","Santo","Padrenuestro","Cordero de Dios","Comunión","Postcomunión","Salida"],
  pascua: standard.flatMap(s => s === "Aclamación al Evangelio" ? ["Secuencia",s] : [s]),
  pascual: standard,
  pentecostes: standard.flatMap(s => s === "Aclamación al Evangelio" ? ["Secuencia",s] : [s]),
  patronal: standard,
  lourdes: standard,
  jose: standard,
  cinerario: without("Gloria"),
};
export const allSlots = [...new Set(Object.values(templates).flat())];
const slotLabels = {
  "Señor, ten piedad": "Señor, ten piedad (Kyrie)",
  "Ofrendas": "Ofertorio / Ofrendas",
  "Padrenuestro": "Padre Nuestro",
  "Postcomunión": "Acción de gracias / Meditación",
  "Salida": "Salida / Canto a la Virgen",
};
const withoutAlleluia = ["ceniza","cuaresma","ramos","jueves","viernes"];

export function slotLabel(slot,kind) {
  if(slot==="Aclamación al Evangelio"&&kind&&kind!=="*"&&!withoutAlleluia.includes(kind))return "Aleluya";
  return Object.hasOwn(slotLabels,slot)?slotLabels[slot]:slot;
}
export const christmas = {vigilia:"Vigilia de Navidad", noche:"Misa de la noche", aurora:"Misa de la aurora", dia:"Misa del día"};
export const ordinaryDay = "Misa del día";
const local = {
  "02-11": {id:"lourdes",name:"Nuestra Señora de Lourdes",scope:"Diócesis de San Martín"},
  "05-01": {id:"jose",name:"San José Obrero",scope:"Diócesis de San Martín"},
  "05-30": {id:"patronal",name:"Santa Juana de Arco",scope:"Patronales · Ciudadela"},
};
export const normalize = s => s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
const dateObject = day => new Date(day + "T12:00:00Z");
export const dateText = (day, options) => new Intl.DateTimeFormat("es-AR", {...options,timeZone:"UTC"}).format(dateObject(day));
export const iso = date => date.toISOString().slice(0,10);
export const today = () => new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export const shift = (day,plus) => { const d=dateObject(day); d.setUTCDate(d.getUTCDate()+plus); return iso(d); };
export const monthShift = (day,plus) => { const d=dateObject(day.slice(0,7)+"-01"); d.setUTCMonth(d.getUTCMonth()+plus); return iso(d); };
export const dateLabel = day => dateText(day,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
export const calendarSource = day => "https://gcatholic.org/calendar/" + day.slice(0,4) + "/AR-es";

function kind(name,season,date) {
  if (/Natividad del Señor/.test(name)) return "navidad";
  if (/Miércoles de Ceniza/.test(name)) return "ceniza";
  if (/Domingo de Ramos/.test(name)) return "ramos";
  if (/Jueves Santo/.test(name)) return "jueves";
  if (/Viernes Santo/.test(name)) return "viernes";
  if (/Sábado Santo/.test(name)) return "vigilia";
  if (/Domingo de Pascua de la Resurrección/.test(name)) return "pascua";
  if (/Domingo de Pentecostés/.test(name)) return "pentecostes";
  if (name.includes("Adviento") || season.includes("Adviento")) return "adviento";
  if (season==="Cuaresma" || name.includes("Cuaresma") || season==="Semana Santa") return "cuaresma";
  if (season==="Tiempo Pascual" || name.includes("Semana de Pascua")) return "pascual";
  return "ordinaria";
}
export function dayOptions(date) {
  const entry = calendar[date];
  const season = entry?.season ?? "";
  const options=(entry?.events ?? [[ordinaryDay,""]]).map(([name,rank],i)=>({id:"dia"+i,name,rank,kind:kind(name,season,date)}));
  const own = local[date.slice(5)];
  if (own) options.push({...own,kind:own.id});
  if (date.slice(5)==="12-24") options.push({id:"nav-vigilia",name:"Navidad · Vigilia",kind:"navidad",variant:"vigilia"});
  return {options,season,covered:Boolean(entry)};
}
export function upcoming(from) {
  return Object.keys(calendar).filter(date=>date>=from).map(date=>{
    const {options}=dayOptions(date);
    const celebration=options.find(o=>o.scope) ?? options.find(o=>o.rank==="S" || /^I Domingo de (Adviento|Cuaresma)/.test(o.name) || ["ceniza","ramos","jueves","viernes","vigilia","pascua"].includes(o.kind));
    return celebration ? {date,...celebration} : null;
  }).filter(Boolean);
}
const fields = ["Primera lectura","Salmo responsorial","Segunda lectura","Aclamación al Evangelio","Evangelio"];
const generalReadings = day => "https://www.vaticannews.va/es/evangelio-de-hoy/" + day.replaceAll("-","/") + ".html";
const readingsHub = "https://www.vaticannews.va/es/evangelio-de-hoy.html";
const cenizaUrl = "https://bible.usccb.org/es/bible/lecturas/021826.cfm";
const christmasUrl = "https://bible.usccb.org/es/bible/lecturas/122526.cfm";
const records = {
  ceniza: ["Joel 2, 12–18","Salmo 50","2 Corintios 5, 20–6, 2","Cf. Salmo 94, 8","Mateo 6, 1–6.16–18"],
  "navidad-vigilia": ["Isaías 62, 1–5","Salmo 88","Hechos 13, 16–17.22–25","","Mateo 1, 1–25"],
  "navidad-noche": ["Isaías 9, 1–6","Salmo 95","Tito 2, 11–14","Lucas 2, 10–11","Lucas 2, 1–14"],
  "navidad-aurora": ["Isaías 62, 11–12","Salmo 96","Tito 3, 4–7","Lucas 2, 14","Lucas 2, 15–20"],
  "navidad-dia": ["Isaías 52, 7–10","Salmo 97","Hebreos 1, 1–6","","Juan 1, 1–18"],
  "2026-11-28": ["Apocalipsis 22, 1–7","Salmo 94","","","Lucas 21, 34–36"],
  "2026-11-29": ["Isaías 63, 16b–17.19b; 64, 2b–7","Salmo 79","1 Corintios 1, 3–9","","Marcos 13, 33–37"],
  "2027-05-30": ["Éxodo 24, 3–8","Salmo 115","Hebreos 9, 11–15","","Marcos 14, 12–16.22–26"],
};
export function readingsFor(day,event,variant) {
  const special = Boolean(event.scope) || event.kind==="cinerario";
  const key = event.kind==="navidad" ? "navidad-"+variant : event.kind==="ceniza" ? "ceniza" : event.id==="dia0" && !special ? day : "";
  const refs = records[key]?.map((ref,i)=>[fields[i],ref]).filter(([,ref])=>ref) ?? [];
  if (key==="ceniza") return {refs,url:cenizaUrl,source:"Ver lecturas · USCCB"};
  if (key.startsWith("navidad-")) return {refs,url:christmasUrl,source:"Ver las cuatro misas de Navidad · USCCB"};
  if (key==="2027-05-30") return {refs,url:"https://www.bisbatlleida.org/es/liturgia/corpus-christi",source:"Ver lecturas de Corpus Christi · Ciclo B"};
  if (special || event.id!=="dia0") return {refs,url:"",source:""};
  if (day===today()) return {refs,url:readingsHub,source:"Leer en Vatican News"};
  return {refs,url:generalReadings(day),source:"Consultar la fecha en Vatican News"};
}

export function isSuggested(song,kind,slot) {
  return song.uses.some(([use,part])=>(use===kind||use==="*") && part===slot);
}
export function validUses(song,kind) { return song.uses.filter(([use])=>use===kind||use==="*").map(([,part])=>part).filter(Boolean); }
export const hymnClass = song => song.uses.some(([use])=>use==="*") ? "Todos los tiempos" : "";
