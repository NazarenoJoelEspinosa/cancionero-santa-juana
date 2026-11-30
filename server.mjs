import {createServer} from "node:http";
import {isDeepStrictEqual} from "node:util";
import {DatabaseSync} from "node:sqlite";
import {randomBytes,timingSafeEqual,createHash,createHmac} from "node:crypto";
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
const adminEmail=process.env.CANCIONERO_ADMIN_EMAIL?.trim().toLowerCase();
const adminKey=process.env.CANCIONERO_ADMIN_KEY;
const authEnabled=Boolean(adminEmail && adminKey);
const sessionCookie="cancionero_admin";
const sessionSeconds=8*60*60;
const secureCookie=process.env.RENDER==="true"?"; Secure":"";
const signature=value=>createHmac("sha256",adminKey).update(value).digest("base64url");
const equals=(left,right)=>timingSafeEqual(hash(left),hash(right));
const loginWindow=15*60*1000;
const invalidLogins=new Map();

function canEdit(req) {
  if(!authEnabled)return false;
  const session=req.headers.cookie?.split(";").map(part=>part.trim()).find(part=>part.startsWith(sessionCookie+"="));
  const token=session?.slice(sessionCookie.length+1);
  const match=token?.match(/^(\d{1,13})\.([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/);
  return Boolean(match && Number(match[1])>Date.now() && equals(match[3],signature(match[1]+"."+match[2])));
}

function setSession(res,token,maxAge) {
  res.setHeader("Set-Cookie",sessionCookie+"="+token+"; Max-Age="+maxAge+"; Path=/api; HttpOnly; SameSite=Strict"+secureCookie);
}

async function adminLogin(req,res) {
  if(!authEnabled)return json(res,503,{error:"El acceso de Administración está pendiente de configuración."});
  const now=Date.now();
  for(const [id,attempt] of invalidLogins)if(attempt.until<=now)invalidLogins.delete(id);
  const forwarded=process.env.RENDER==="true"?req.headers["x-forwarded-for"]?.split(",").at(-1)?.trim():"";
  const address=forwarded||req.socket.remoteAddress||"unknown";
  const attempt=invalidLogins.get(address);
  if(attempt?.count>=10||(!attempt&&invalidLogins.size>=1024))return json(res,429,{error:"Hubo demasiados intentos. Probá de nuevo más tarde."});
  const {email,password}=await readJson(req)??{};
  const validEmail=typeof email==="string" && email.length<=254 && equals(email.trim().toLowerCase(),adminEmail);
  const validPassword=typeof password==="string" && password.length<=256 && equals(password,adminKey);
  if(!validEmail||!validPassword){
    const current=invalidLogins.get(address);
    invalidLogins.set(address,{count:(current?.count??0)+1,until:current?.until??now+loginWindow});
    return json(res,401,{error:"El correo o la contraseña son incorrectos."});
  }
  invalidLogins.delete(address);
  const value=(now+sessionSeconds*1000)+"."+randomBytes(16).toString("hex");
  setSession(res,value+"."+signature(value),sessionSeconds);
  return json(res,200,{signedIn:true});
}

const catalogFields=({songEdits,versions,toneEdits})=>({songEdits,versions,toneEdits});
const historyLimit=15;
const historyByteLimit=3_000_000;

function advanceCatalog(catalog,current) {
  const prior=[{revision:current.revision,publishedAt:current.value.publishedAt??null,catalog:catalogFields(current.value)},
    ...(current.value.history??[])].slice(0,historyLimit);
  const history=[];
  let bytes=0;
  for(const entry of prior){
    bytes+=Buffer.byteLength(JSON.stringify(entry));
    if(bytes>historyByteLimit)break;
    history.push(entry);
  }
  return {...catalog,publishedAt:new Date().toISOString(),history};
}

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
    if(path==="/api/admin/session"){
      if(req.method==="GET")return json(res,200,{configured:authEnabled,signedIn:canEdit(req)});
      if(req.headers["sec-fetch-site"]==="cross-site")return json(res,403,{error:"Solicitud de otro sitio."});
      if(req.method==="POST")return await adminLogin(req,res);
      if(req.method==="DELETE"){
        setSession(res,"",0);
        return json(res,200,{signedIn:false});
      }
    }
    const historyRoute=path.match(/^\/api\/admin\/history(?:\/(\d{1,15}))?$/);
    if(historyRoute&&req.method==="GET"){
      if(!canEdit(req))return json(res,401,{error:"Iniciá sesión en Administración para consultar el historial."});
      const {revision,value}=await storage.readCatalog();
      const history=value.history??[];
      const requested=historyRoute[1];
      if(requested===undefined){
        const entries=history.map(({revision,publishedAt})=>({revision,publishedAt}));
        return json(res,200,{entries});
      }
      const entry=history.find(item=>item.revision===Number(requested));
      return entry?json(res,200,{catalog:entry.catalog,currentRevision:revision,currentCatalog:catalogFields(value)})
        :json(res,404,{error:"Esta versión ya no está disponible."});
    }
    if(path==="/api/catalog" && req.method==="GET"){
      const {revision,value}=await storage.readCatalog();
      return json(res,200,{revision,catalog:catalogFields(value),canPublish:authEnabled});
    }
    if(path==="/api/catalog" && req.method==="PUT"){
      if(!canEdit(req))return json(res,401,{error:"Iniciá sesión en Administración para publicar."});
      const {revision,catalog}=await readJson(req);
      const {plans,...checked}=parseBackup(JSON.stringify({format:"cancionero-santa-juana",version:1,data:{...catalog,plans:{}}}));
      if(!Number.isSafeInteger(revision)||revision<0)return json(res,400,{error:"Versión del cancionero inválida."});
      const current=await storage.readCatalog();
      if(current.revision!==revision)return json(res,409,{error:"El cancionero cambió. Recargá antes de publicar."});
      if(isDeepStrictEqual(catalogFields(current.value),checked))return json(res,200,{revision});
      if(!await storage.writeCatalog(advanceCatalog(checked,current),revision))return json(res,409,{error:"El cancionero cambió. Recargá antes de publicar."});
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
