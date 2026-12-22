const A=process.env.NEXT_PUBLIC_API_URL,h={'content-type':'application/json'};
const r=await(await fetch(A+'/auth/login',{method:'POST',headers:h,body:JSON.stringify({email:process.env.SEED_ADMIN_EMAIL,password:process.env.SEED_ADMIN_PASSWORD})})).json();
console.log((await fetch(A+'/modo-uso',{method:'PATCH',headers:{...h,authorization:'Bearer '+r.data.accessToken},body:JSON.stringify({modoUso:process.argv[2]})})).status);
