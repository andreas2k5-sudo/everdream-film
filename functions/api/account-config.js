import {json,getOnly,validPublishableKey} from '../../server/http.js';
export function onRequest({request,env}) {
 const wrong=getOnly(request);if(wrong)return wrong;
 const features={forum:env.FORUM_ENABLED==='true',members:env.MEMBERS_ENABLED==='true',funding:env.FUNDRAISER_ENABLED==='true',perks:env.SUPPORTER_PERKS_ENABLED==='true'};
 const valid=/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL||'')&&validPublishableKey(env.SUPABASE_PUBLISHABLE_KEY);
 return json(valid&&Object.values(features).some(Boolean)?{enabled:true,url:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY,features}:{enabled:false,features:{forum:false,members:false,funding:false,perks:false}});
}
