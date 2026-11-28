import {createServer} from "node:http";
import {DatabaseSync} from "node:sqlite";
import {randomBytes,timingSafeEqual,createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {mkdirSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {parseBackup} from "./admin.mjs";
import {checkProgram} from "./shared.mjs";
import {supabaseStore} from "./supabase.mjs";

function sqliteStore() {
const dbPath=resolve(process.env.CANCIONERO_DB || "data/cancionero.sqlite");
mkdirSync(dirname(dbPath),{recursive:true});
const db=new DatabaseSync(dbPath);
db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS programs (id TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS catalog (id INTEGER PRIMARY KEY CHECK (id=1), revision INTEGER NOT NULL, value TEXT NOT NULL);
  INSERT OR IGNORE INTO catalog VALUES (1,0,'{"songEdits":{},"versions":{},"toneEdits":{}}');`);
const getCatalog=db.prepare("SELECT revision,value FROM catalog WHERE id=1");
const setCatalog=db.prepare("UPDATE catalog SET revision=revision+1,value=? WHERE id=1 AND revision=?");
const getProgram=db.prepare("SELECT value FROM programs WHERE id=?");
const insertProgram=db.prepare("INSERT INTO programs (id,value) VALUES (?,?)");
return {
  readCatalog(){const {revision,value}=getCatalog.get();return {revision,value:JSON.parse(value)};},
  writeCatalog(value,revision){return setCatalog.run(JSON.stringify(value),revision).changes>0;},
  readProgram(id){const row=getProgram.get(id);return row?JSON.parse(row.value):undefined;},
  writeProgram(id,value){insertProgram.run(id,JSON.stringify(value));}
};
}
const {SUPABASE_URL,SUPABASE_SECRET_KEY}=process.env;
const storage=SUPABASE_URL||SUPABASE_SECRET_KEY?supabaseStore(SUPABASE_URL,SUPABASE_SECRET_KEY):sqliteStore();
const types={html:"text/html",css:"text/css",mjs:"text/javascript",webp:"image/webp"};
const publicFiles=new Set(["index.html","styles.css","app.mjs","admin.mjs","shared.mjs","music.mjs","calendar.mjs","liturgy.mjs","songs.mjs","juana.webp","Cancionero_Santa_Juana.html"]);
const hash=value=>createHash("sha256").update(value).digest();
const configuredKey=process.env.CANCIONERO_ADMIN_KEY;
const canEdit=req=>configuredKey && timingSafeEqual(hash(req.headers.authorization??""),hash("Bearer "+configuredKey));

function json(res,status,body) {
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
  res.end(JSON.stringify(body));
}
async function readJson(req) {
  if(!req.headers["content-type"]?.startsWith("application/json"))throw new Error("Se esperaba un archivo JSON.");
  let length=0;
  const body=[];
  for await(const chunk of req) {
    length+=chunk.length;
    if(length>2_000_000)throw new Error("El archivo excede 2 MB.");
    body.push(chunk);
  }
  return JSON.parse(Buffer.concat(body).toString("utf8"));
}
createServer(async(req,res)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  const path=new URL(req.url,"http://localhost").pathname;
  try {
    if(path==="/api/catalog" && req.method==="GET"){
      const {revision,value}=await storage.readCatalog();
      return json(res,200,{revision,catalog:value,canPublish:Boolean(configuredKey)});
    }
    if(path==="/api/catalog" && req.method==="PUT"){
      if(!canEdit(req))return json(res,403,{error:"Clave de Administración incorrecta o sin configurar."});
      const {revision,catalog}=await readJson(req);
      const {plans,...checked}=parseBackup(JSON.stringify({format:"cancionero-santa-juana",version:1,data:{...catalog,plans:{}}}));
      if(!Number.isSafeInteger(revision)||revision<0)return json(res,400,{error:"Versión del cancionero inválida."});
      if(!await storage.writeCatalog(checked,revision))return json(res,409,{error:"El cancionero cambió. Recargá antes de publicar."});
      return json(res,200,{revision:revision+1});
    }
    if(path==="/api/programs" && req.method==="POST"){
      const program=checkProgram(await readJson(req));
      const id=randomBytes(16).toString("hex");
      await storage.writeProgram(id,program);
      return json(res,201,{id});
    }
    const programId=path.match(/^\/api\/programs\/([a-f0-9]{32})$/)?.[1];
    if(programId && req.method==="GET"){
      const value=await storage.readProgram(programId);
      return value?json(res,200,value):json(res,404,{error:"No se encontró el programa."});
    }
    const file=path==="/"?"index.html":path.slice(1);
    if(!["GET","HEAD"].includes(req.method)||!publicFiles.has(file))return json(res,404,{error:"Página no encontrada."});
    const bytes=await readFile(new URL(file,import.meta.url));
    res.writeHead(200,{"Content-Type":types[file.split(".").at(-1)],"Cache-Control":"no-cache"});
    res.end(req.method==="HEAD"?undefined:bytes);
  } catch(error) {
    if(!res.headersSent)json(res,error.code==="ENOENT"?404:error.code?500:400,{error:error.code?"No se pudo completar la operación.":error instanceof SyntaxError?"JSON inválido.":error.message});
  }
}).listen(Number(process.env.PORT||4173),()=>console.log("Cancionero en el puerto "+(process.env.PORT||4173)));
