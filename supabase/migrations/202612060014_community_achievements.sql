begin;
alter function public.portal_achievement_metrics(uuid) rename to portal_core_achievement_metrics;
create function public.portal_achievement_metrics(p_member uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select public.portal_core_achievement_metrics(p_member) || public.gallery_metrics(p_member) || public.daily_quiz_metrics(p_member);
$$;
revoke all on function public.portal_achievement_metrics(uuid) from public,anon,authenticated;
insert into public.portal_achievements (id,name,title,description,category,points,metric,target,art,secret,position) values
('first-frame','First Exhibition','Exhibitor','Publish your first captioned image in the gallery.','gallery',10,'gallery_posts',1,'artists-mark',false,29),
('gallery-audience','A Crowd at the Frame','Crowd Favourite','Receive 10 contest likes across your gallery entries.','gallery',25,'gallery_likes_received',10,'artists-mark',false,30),
('private-curator','A Wall of Your Own','Gallery Curator','Keep five gallery pictures in your personal collage.','gallery',20,'gallery_saved',5,'archivist',false,31),
('weekly-laureate','The Silver Laurel','Gallery Laureate','Take first place, including a tie, in a completed gallery week.','gallery',60,'gallery_wins',1,'founding-member',false,32),
('daily-debut','The First Five','Quiz Apprentice','Finish your first daily quiz.','dailyquiz',10,'daily_quizzes',1,'first-chapter',false,33),
('daily-seven','Seven Pages Turned','Castle Scholar','Finish the daily quiz on seven different days.','dailyquiz',30,'daily_quizzes',7,'archivist',false,34),
('daily-perfect','Five for Five','Perfect Recall','Answer all five questions correctly in a daily quiz.','dailyquiz',35,'daily_perfect',1,'lorekeeper',false,35),
('daily-complete','The Living Encyclopaedia','Keeper of Five Hundred','Answer all 500 different questions in the daily quiz.','dailyquiz',100,'daily_distinct',500,'lorekeeper',false,36);
commit;
