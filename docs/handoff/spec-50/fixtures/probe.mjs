const A=process.env.NEXT_PUBLIC_API_URL;const r=await fetch(A+'/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:process.env.SEED_ADMIN_EMAIL,password:process.env.SEED_ADMIN_PASSWORD})});
const t=(await r.json()).data.accessToken;
for(const p of process.argv.slice(2)){const x=await fetch(A+p,{headers:{authorization:'Bearer '+t}});const j=await x.json();console.log(p,x.status,j.error?.message??`total ${j.data.total}`)}
