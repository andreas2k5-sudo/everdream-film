// Explicit foreign keys are required: portal_follows also links topics to profiles.
export const TOPIC_SELECT = 'id,author_id,title,category,spoiler,hidden,locked,created_at,activity_at,author:forum_profiles!forum_topics_author_id_fkey(display_name),replies:forum_replies!forum_replies_topic_id_fkey(count)';
export const THREAD_SELECT = '*,author:forum_profiles!forum_topics_author_id_fkey(display_name),images:forum_images!forum_images_topic_id_fkey(id,object_path,alt_text,width,height,position)';
export const REPLY_SELECT = '*,author:forum_profiles!forum_replies_author_id_fkey(display_name),images:forum_images!forum_images_reply_id_fkey(id,object_path,alt_text,width,height,position)';
export const boards = [
  {id:'episodes',name:'Episode discussions',description:'Revisit a scene. Discuss the latest chapter. Share the moments that stayed with you.',icon:'◈'},
  {id:'theories',name:'Theories & lore',description:'Hidden details, unanswered questions and your predictions for the story ahead.',icon:'✧'},
  {id:'characters',name:'Characters & connections',description:'Draconia, her choices, and the relationships at the heart of the story.',icon:'♧'},
  {id:'fan-art',name:'Fan creations',description:'A place for your artwork, edits and stories. Give credit to the original creators.',icon:'✎'},
];
export const boardName = id => boards.find(b=>b.id===id)?.name || 'All categories';
export function topicQuery(db,{category='all',film=null,search='',author=null,sort='active',page=0,size=20}={}) {
  let q=db.from('forum_topics').select(TOPIC_SELECT,{count:'exact'});
  if(category!=='all')q=q.eq('category',category);
  if(film)q=q.eq('film_id',film);
  if(author)q=q.eq('author_id',author);
  const term=search.trim().replace(/[%_]/g,'').slice(0,100);
  if(term)q=q.ilike('title',`%${term}%`);
  return q.order(sort==='newest'?'created_at':'activity_at',{ascending:false}).order('id').range(page*size,(page+1)*size-1);
}
export function forumError(error) {
  const message=error?.message||'';
  if(/image|Image/.test(message)&&!/JWT|token/.test(message))return message.length<200?message:'Images could not be uploaded. Please try again.';
  if(/already in use/.test(message))return 'That display name is already in use. Try another name.';
  if(/wait 30 seconds/.test(message))return 'Please wait 30 seconds between posts. Your text is still here.';
  if(/cannot post|restricted/.test(message))return 'This account is restricted from posting. Please contact the moderator.';
  if(/not open for replies/.test(message))return 'This thread is closed or no longer available for replies.';
  if(/Choose a display name/.test(message))return 'Choose your display name before posting.';
  if(/Sign in|JWT|expired/.test(message))return 'Your session has expired. Sign in again to continue.';
  if(/check constraint/.test(message))return 'Check the title and post length, then try again.';
  return 'We could not save this change. Your text is still here. Please try again.';
}
