// The Pages project serves prebuilt files from its repository root. Keep internal
// sources and the quiz answer key out of the website's static asset surface.
export async function onRequest({request,next}) {
 const path=new URL(request.url).pathname;
 if(/^\/(?:server|supabase|src|tests|scripts)(?:\/|$)/.test(path))return new Response('Not found',{status:404,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
 return next();
}
