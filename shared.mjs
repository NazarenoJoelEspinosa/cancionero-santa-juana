export function checkProgram(input) {
  const limited = (value,max) => typeof value==="string" && value.length<=max;
  if(!input || !limited(input.title,250) || !input.title.trim() || !limited(input.date,10) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(Date.parse(input.date)) ||
    !Array.isArray(input.songs) || !input.songs.length || input.songs.length>80 ||
    !input.songs.every(s=>s && limited(s.title,150) && limited(s.slot,80) &&
      limited(s.tone,70) && limited(s.score,20000)))throw new Error("Programa inválido.");
  const refs=input.refs??[];
  if(!Array.isArray(refs)||refs.length>20||!refs.every(row=>Array.isArray(row)&&row.length===2&&row.every(s=>limited(s,300))))throw new Error("Lecturas inválidas.");
  return {title:input.title,date:input.date,refs,songs:input.songs.map(({title,slot,tone,score})=>({title,slot,tone,score}))};
}
