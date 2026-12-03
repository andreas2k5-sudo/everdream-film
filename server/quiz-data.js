// Server-only answer key. Public endpoints return questions without answers.
export const quiz = {
 id: 'draconia-beginnings', title: 'Behind the name', description: 'Five questions to find your way into Draconia. No major plot spoilers.', version: 1,
 questions: [
  {id:'name',prompt:'Which family name does Draconia carry?',options:['Malfoy','Weasley','Granger','Lovegood'],answer:0,explanation:'Her family name is Malfoy. Expectations surrounding that name are central to her story.'},
  {id:'beginning',prompt:'Which film begins Malfoy Origins?',options:['Welcome to Hogwarts','She Was Taught to Hate','The Common Room','Beyond the Castle'],answer:1,explanation:'She Was Taught to Hate is episode one of Malfoy Origins.'},
  {id:'arrival',prompt:'Where does the second Malfoy Origins episode take Draconia?',options:['The Ministry','Diagon Alley','Hogwarts','A different school'],answer:2,explanation:'Episode two is titled Welcome to Hogwarts.'},
  {id:'creator',prompt:'Which channel creates the Draconia films?',options:['The Daily Prophet','Beyond Hogwarts','The Silver Archive','Castle Stories'],answer:1,explanation:'Draconia is a cinematic fan project by Beyond Hogwarts, created by Andy.'},
  {id:'theme',prompt:'Which tension sits at the heart of Draconia’s story?',options:['Fame versus fortune','A race against time','Family expectations versus her own identity','Two competing careers'],answer:2,explanation:'Her story explores family expectations, belonging and finding a life of her own.'}
 ]
};
export const publicQuiz = q => ({id:q.id,title:q.title,description:q.description,version:q.version,questions:q.questions.map(({answer,explanation,...question})=>question)});
export function gradeQuiz(q, answers) {
 if (!Array.isArray(answers) || answers.length!==q.questions.length || answers.some((a,i)=>!Number.isInteger(a)||a<0||a>=q.questions[i].options.length)) throw Error('Answer every question before finishing.');
 const results=q.questions.map((question,i)=>({id:question.id,correct:answers[i]===question.answer,answer:question.answer,explanation:question.explanation}));
 const score=results.filter(r=>r.correct).length;
 return {score,total:results.length,percent:Math.round(score/results.length*100),results};
}
