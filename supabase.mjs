export function supabaseStore(url,key) {
  if(!url||!key)throw new Error("Configurá SUPABASE_URL y SUPABASE_SECRET_KEY juntas.");
  const root=new URL(url);
  if(root.protocol!=="https:" || root.username || root.password || root.search || root.hash)
    throw new Error("SUPABASE_URL debe ser la URL HTTPS del proyecto.");
  async function request(table,query,method="GET",body) {
    const target=new URL("/rest/v1/"+table,root);
    target.search=new URLSearchParams(query);
    const response=await fetch(target,{method,signal:AbortSignal.timeout(10000),
      headers:{apikey:key,...(!key.startsWith("sb_secret_")?{Authorization:"Bearer "+key}:{}),
        "Content-Type":"application/json",Prefer:"return=representation"},
      body:body===undefined?undefined:JSON.stringify(body)});
    if(!response.ok) {
      throw Object.assign(new Error("Supabase respondió "+response.status),{code:"SUPABASE"});
    }
    return response.json();
  }
  return {
    async readCatalog() {
      const [row]=await request("cancionero_catalog",{id:"eq.1",select:"revision,value"});
      if(!row)throw Object.assign(new Error("Falta inicializar el cancionero en Supabase."),{code:"SUPABASE"});
      return row;
    },
    async writeCatalog(value,revision) {
      const rows=await request("cancionero_catalog",{id:"eq.1",revision:"eq."+revision},"PATCH",{revision:revision+1,value});
      return rows.length>0;
    },
    async writeProgram(id,value) {
      await request("cancionero_programs",{},"POST",{id,value});
    },
    async readProgram(id) {
      const [row]=await request("cancionero_programs",{id:"eq."+id,select:"value"});
      return row?.value;
    }
  };
}
