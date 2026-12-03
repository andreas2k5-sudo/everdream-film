import {json} from '../../server/http.js';
import {quiz,publicQuiz,gradeQuiz} from '../../server/quiz-data.js';
export async function onRequest({request}) {
 if(request.method==='GET') return json(publicQuiz(quiz),200,'public, max-age=300');
 if(request.method!=='POST')return new Response('Method not allowed',{status:405,headers:{allow:'GET, POST'}});
 if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'Send JSON.'},415);
 try {
  const reader=request.body?.getReader();if(!reader)return json({error:'Missing answers.'},400);
  let body='',size=0;const decoder=new TextDecoder();
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return json({error:'Request too large.'},413);}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();
  const input=JSON.parse(body);
  if(input.version!==quiz.version)return json({error:'This quiz has changed. Reload and try again.'},409);
  return json({...gradeQuiz(quiz,input.answers),mode:'practice',awarded:false});
 } catch {return json({error:'Answer every question before finishing.'},400);}
}
