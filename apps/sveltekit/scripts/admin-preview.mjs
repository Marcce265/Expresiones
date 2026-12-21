import {createServer} from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseEnv} from 'node:util';
const {mockSupabase,demoComplaints,demoQuotes}=await import(pathToFileURL(path.resolve('tests/e2e/admin-mock.ts')));
const endpoint=new URL(parseEnv(fs.readFileSync('.env','utf8')).PUBLIC_SUPABASE_URL);
const key='sb-'+endpoint.hostname.split('.')[0]+'-auth-token';
const tables=['categories','families','variants','family_price_tiers','variant_price_tiers','family_presentations','admins','site_settings','availability','admin_audit_logs','commerce_event_counts','complaints','quotes'];
async function fake(){
 let session, routes={};
 await mockSupabase({addInitScript(fn,s){session=JSON.parse(s)},route(p,fn){routes[p.split('/')[1]]=fn}},{startAal2:true,complaints:demoComplaints(),quotes:demoQuotes()});
 let db={};
 for(const name of tables)await routes.rest({request:()=>({method:()=>'GET',url:()=>endpoint.origin+'/rest/v1/'+name}),fulfill:({body})=>db[name]=JSON.parse(body)});
 db.commerce_event_counts=demoActivity(db.families||[]);
 return {session,db,key};
}
// Actividad de ejemplo (ficticia, solo en memoria): todos los bloques de «Actividad» con datos.
function demoActivity(families){
 const slugs=families.map(f=>f.slug).filter(Boolean).slice(0,3),rows=[];
 const lima=Date.now()-5*3600e3,dayOf=n=>new Date(lima-n*864e5).toISOString().slice(0,10);
 const add=(day,event,item_key,count)=>count>0&&rows.push({day,event,item_key,count});
 for(let n=0;n<14;n++){
  const day=dayOf(n),f=1+((n*5)%4)/4;
  add(day,'visit','',Math.round(22*f));
  add(day,'quote_sent','',n%3===0?2:1);
  add(day,'cart_view','',Math.round(6*f));
  add(day,'checkout_start','',Math.round(3*f));
  add(day,'visit_source','l.instagram.com',Math.round(9*f));
  add(day,'visit_source','facebook.com',Math.round(4*f));
  add(day,'visit_source','google.com.pe',Math.round(3*f));
  add(day,'visit_source','directo',Math.round(5*f));
  add(day,'visit_source','wa.me',Math.round(2*f));
  add(day,'visit_device','celular',Math.round(17*f));
  add(day,'visit_device','tableta',Math.round(2*f));
  add(day,'visit_device','computadora',Math.round(5*f));
  add(day,'category_view','materials',Math.round(14*f));
  add(day,'category_view','korean_paper',Math.round(7*f));
  add(day,'category_view','crowns',Math.round(3*f));
  add(day,'search','cinta roja',Math.round(3*f));
  add(day,'search','limpiapipas',Math.round(5*f));
  add(day,'search','papel coreano',Math.round(2*f));
  add(day,'zero_result_search','tul dorado',n%2);
  add(day,'funnel_view','',Math.round(15*f));
  add(day,'funnel_add','',Math.round(8*f));
  slugs.forEach((slug,i)=>{add(day,'product_view',slug,Math.round((9-i*3)*f));add(day,'product_added',slug,Math.round((4-i)*f))});
 }
 return rows;
}
function demo({session,db,key}){
 localStorage.setItem(key,JSON.stringify(session));
 const store='exp-admin-demo-catalogo';
 const saved=['categories','families','variants','family_price_tiers','variant_price_tiers','family_presentations'];
 const persist=()=>{try{localStorage.setItem(store,JSON.stringify(Object.fromEntries(saved.map(k=>[k,db[k]]))))}catch{}};
 try{const kept=JSON.parse(localStorage.getItem(store)||'null');if(kept)for(const k of saved)if(Array.isArray(kept[k]))db[k]=kept[k];}catch{}
 const native=window.fetch.bind(window);
 window.fetch=async(input,init)=>{
  const req=new Request(input,init),u=new URL(req.url),p=u.pathname,m=req.method;
  const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json'}});
  if(p.startsWith('/auth/v1/')){
   if(p.endsWith('/user'))return json(session.user);
   if(p.endsWith('/token'))return json(session);
   if(p.endsWith('/logout'))return new Response(null,{status:204});
  }
  if(p.startsWith('/rest/v1/')){
   const name=p.split('/').pop();
   if(Object.hasOwn(db,name)){
    if(name==='quotes'){
     // Cotizaciones de ejemplo (ficticias): el estado se cambia solo en memoria, hasta recargar.
     const q=u.searchParams;
     if(m==='GET'){
      let list=[...db.quotes];
      for(const c of ['status','code','id']){const v=q.get(c);if(v&&v.startsWith('eq.'))list=list.filter(r=>r[c]===v.slice(3));}
      list.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
      const off=Number(q.get('offset')||0),lim=q.has('limit')?Number(q.get('limit')):list.length;
      list=list.slice(off,off+lim);
      return json(q.get('select')==='status'?list.map(r=>({status:r.status})):list);
     }
     if(m==='PATCH'){
      const id=(q.get('id')||'').replace(/^eq\./,''),row=db.quotes.find(r=>r.id===id);
      if(!row)return json([]);
      Object.assign(row,await req.json());
      return json([row]);
     }
    }
    if(name==='categories'&&m!=='GET'){
     // Categorías de ejemplo: crear, renombrar, ordenar, ocultar y borrar solo en memoria (y en este navegador).
     const id=(u.searchParams.get('id')||'').replace(/^eq\./,'');
     if(m==='POST'){
      const body=await req.json();
      if(db.categories.some(r=>r.slug===body.slug))return json({code:'23505',message:'duplicate key value violates unique constraint',details:null,hint:null},409);
      const row={id:crypto.randomUUID(),cover_path:null,updated_at:new Date().toISOString(),...body};
      db.categories.push(row);persist();return json([row],201);
     }
     const row=db.categories.find(r=>r.id===id);
     if(!row)return json([]);
     if(m==='PATCH'){Object.assign(row,await req.json(),{updated_at:new Date().toISOString()});persist();return json([row]);}
     if(m==='DELETE'){
      if(db.families.some(r=>r.category_id===id))return json({code:'23503',message:'update or delete on table "categories" violates foreign key constraint "families_category_id_fkey" on table "families"',details:null,hint:null},409);
      db.categories=db.categories.filter(r=>r!==row);persist();return json([{id}]);
     }
    }
    if(m==='GET')return json(db[name]);
    if(m==='PATCH'&&name==='complaints'){
     // Hojas de ejemplo (ficticias): la respuesta se guarda solo en memoria, hasta recargar.
     const id=(u.searchParams.get('id')||'').replace(/^eq\./,''),row=db.complaints.find(r=>r.id===id);
     if(!row)return json([]);
     Object.assign(row,await req.json());
     return json([row]);
    }
    if(m==='PATCH'&&['site_settings','availability'].includes(name)){
     db[name]=[{...db[name][0],...await req.json(),updated_at:new Date().toISOString()}];
     return json(db[name]);
    }
   }
   if(name==='admin_save_catalog_family'){
    // Vista de prueba: aplica el guardado igual que la función real de la base
    // (supabase/migrations/202612160009): crea o actualiza el producto, reemplaza sus precios
    // por cantidad y presentaciones, actualiza o crea variantes y BORRA las que ya no vienen.
    const x=(await req.json()).payload,now=new Date().toISOString(),set=(o,k,v)=>{if(v!==undefined)o[k]=v};
    const uid=()=>crypto.randomUUID();
    let f=db.families.find(r=>r.slug===x.id);
    if(!f){f={id:uid(),slug:x.id,sort_order:Math.max(0,...db.families.map(r=>r.sort_order??0))+10,created_at:now};db.families.push(f);}
    set(f,'name',x.name);set(f,'description',x.description);set(f,'sku',x.sku);set(f,'base_price',x.basePrice);
    set(f,'starting_at',x.startingAt);set(f,'price_is_reference',x.priceIsEstimate);set(f,'stock_status',x.stockStatus);
    set(f,'active',x.isActive);set(f,'featured',x.isFeatured);set(f,'sale_unit',x.unitLabel);
    if('imageUrl' in x)f.cover_path=x.imageUrl;if('coverThumbPath' in x)f.cover_thumb_path=x.coverThumbPath;if('coverDetailPath' in x)f.cover_detail_path=x.coverDetailPath;
    {const c=db.categories.find(r=>r.slug===x.category);if(c)f.category_id=c.id;}
    f.updated_at=now;
    db.family_price_tiers=db.family_price_tiers.filter(t=>t.family_id!==f.id).concat((x.priceTiers??[]).map(t=>({id:uid(),family_id:f.id,min_qty:t.minQuantity,unit_price:t.unitPrice,label:t.label??null})));
    if(Array.isArray(x.presentations))db.family_presentations=db.family_presentations.filter(r=>r.family_id!==f.id).concat(x.presentations.map((r,i)=>({id:uid(),family_id:f.id,key:r.key,label:r.label,content_quantity:r.contentQuantity??null,content_unit:r.contentUnit??null,price:r.price,active:r.isActive??true,sort_order:i,sale_unit:r.saleUnit??null})));
    const keep=new Set();
    (x.variants??[]).forEach((v,i)=>{
     let r=db.variants.find(r=>r.family_id===f.id&&r.slug===v.id);
     if(!r){r={id:uid(),family_id:f.id,slug:v.id,created_at:now};db.variants.push(r);}
     set(r,'name',v.name);set(r,'sku',v.sku);set(r,'stock_status',v.stockStatus);set(r,'active',v.isActive);r.sort_order=i;
     // Como la base: «saleUnit» ausente = no tocar; presente (null o texto vacío) = NULL; si no, el texto recortado.
     if('saleUnit' in v)r.sale_unit=String(v.saleUnit??'').trim()||null;else if(!('sale_unit' in r))r.sale_unit=null;
     if('imageUrl' in v)r.image_path=v.imageUrl;if('thumbPath' in v)r.thumb_path=v.thumbPath;if('detailPath' in v)r.detail_path=v.detailPath;
     db.variant_price_tiers=db.variant_price_tiers.filter(t=>t.variant_id!==r.id).concat((v.priceTiers??[]).map(t=>({id:uid(),variant_id:r.id,min_qty:t.minQuantity,unit_price:t.unitPrice,label:t.label??null})));
     keep.add(r.id);
    });
    const gone=new Set(db.variants.filter(r=>r.family_id===f.id&&!keep.has(r.id)).map(r=>r.id));
    db.variants=db.variants.filter(r=>!gone.has(r.id));
    db.variant_price_tiers=db.variant_price_tiers.filter(t=>!gone.has(t.variant_id));
    persist();
    return json([{id:f.id,slug:f.slug,updated_at:now}]);
   }
   if(name==='admin_delete_catalog_family'){
    const slug=(await req.json()).family_slug,f=db.families.find(r=>r.slug===slug);
    if(f){const ids=new Set(db.variants.filter(r=>r.family_id===f.id).map(r=>r.id));
     db.families=db.families.filter(r=>r!==f);db.variants=db.variants.filter(r=>r.family_id!==f.id);
     db.family_price_tiers=db.family_price_tiers.filter(t=>t.family_id!==f.id);db.family_presentations=db.family_presentations.filter(r=>r.family_id!==f.id);
     db.variant_price_tiers=db.variant_price_tiers.filter(t=>!ids.has(t.variant_id));persist();}
    return json(true);
   }
   if(name==='admin_reorder_families'){
    const slugs=(await req.json()).family_slugs;
    slugs.forEach((slug,i)=>{const f=db.families.find(r=>r.slug===slug);if(f)f.sort_order=(i+1)*10;});persist();
    return json(slugs.length);
   }
  }
  if(m==='GET' && u.origin===location.origin)return native(req);
  return json({message:'Vista de prueba local'},403);
 };
}
const mime={'.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.json':'application/json','.ico':'image/x-icon','.wasm':'application/wasm'};
async function handler(req,res){
 const reply=(type,data,code=200)=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"connect-src 'self'; form-action 'none'; frame-ancestors 'self'"});res.end(data)};
 try{
 const p=new URL(req.url,'http://localhost').pathname;
 if(req.method!=='GET'&&req.method!=='HEAD')return reply('text/plain','',405);
 if(p==='/local-demo.js')return reply('text/javascript; charset=utf-8','('+demo.toString()+')('+JSON.stringify(await fake())+');');
 if(p==='/celular')return reply('text/html; charset=utf-8','<!DOCTYPE html><meta name="viewport" content="width=device-width"><title>Admin · Celular 390 × 844</title><style>body{margin:0;background:#f0e9e7;display:grid;place-items:center;height:100dvh;overflow:hidden}iframe{border:0;width:390px;height:844px;border-radius:20px;box-shadow:0 4px 28px #32212333;position:absolute}</style><iframe src="/admin" title="Admin móvil"></iframe><script>onresize=()=>document.querySelector("iframe").style.transform="scale("+Math.min(1,innerWidth/390,(innerHeight-24)/844)+")";onresize()</script>');
 if(['/', '/admin','/admin.html'].includes(p))return reply('text/html; charset=utf-8',fs.readFileSync('build/admin.html','utf8').replace('<head>','<head><script src="/local-demo.js"></script>'));
 const type=mime[path.extname(p)];
 if(!type||!(/^\/(?:_app|images|fonts|data)\/[a-zA-Z0-9_.\/-]+$/.test(p)||/^\/(?:favicon\.(?:png|ico)|apple-touch-icon\.png|carga\.js)$/.test(p))||p.includes('..'))return reply('text/plain','',404);
 reply(type,fs.readFileSync(path.join('build',p)));
 }catch{reply('text/plain','',404)}
}
// ADMIN_PREVIEW_PORT permite a las pruebas levantar otra copia sin chocar con la de la dueña.
const port=Number(process.env.ADMIN_PREVIEW_PORT??5173);
const hosts=process.env.ADMIN_PREVIEW_PORT?['127.0.0.1']:['127.0.0.1','192.168.0.108'];
for(const host of hosts)createServer(handler).listen(port,host,()=>console.log(host+':'+port));

