import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileJobs,mergeJobs,filterTree,flattenNodes,liveJob,type NoteNode} from '../src/model.ts';
const page:NoteNode={id:'p',kind:'page',name:'Euler Method',path:'',children:[]};
const section:NoteNode={id:'s',kind:'section',name:'Numerical Methods',path:'',children:[page]};
const book:NoteNode={id:'n',kind:'notebook',name:'University',path:'',children:[section]};
test('drop keeps complete paths and spaces',()=>{const p='C:\\Users\\Student\\My Notes.one'; const jobs=fileJobs([p,'bad.pdf'],true); assert.equal(jobs.length,1);assert.deepEqual(jobs[0].source,{type:'file',path:p});assert.equal(jobs[0].name,'My Notes.one');});
test('deduplicate Windows paths and preserve job state',()=>{let a=fileJobs(['C:\\Notes.one'],true)[0];a.status='done';assert.equal(mergeJobs([a],fileJobs(['c:/notes.one'],true)).length,1);assert.equal(mergeJobs([a],fileJobs(['c:/notes.one'],true))[0].status,'done');});
test('filter preserves ancestors and children',()=>{assert.equal(filterTree([book],'euler')[0].children[0].children[0].id,'p');assert.equal(filterTree([book],'university')[0].children[0].id,'s');assert.equal(filterTree([book],'missing').length,0);});
test('select page, notebook, section by ID with breadcrumbs',()=>{const flat=flattenNodes([book]);assert.equal(flat[2].breadcrumb,'University / Numerical Methods / Euler Method');const jobs=flat.map(x=>liveJob(x.node,x.breadcrumb)!);assert.equal(jobs[2].source.type,'onenote');assert.equal(mergeJobs(jobs,jobs).length,3);});
test('section groups are navigation-only',()=>{assert.equal(liveJob({...section,kind:'group'},'group'),null);});

test('live page job keeps the original section path and COM id',()=>{const p={...page,path:"C:/Notes/Math.one"};const job=liveJob(p,"Math / Euler")!;assert.deepEqual(job.source,{type:"onenote",id:"p",kind:"page",name:"Euler Method",path:"C:/Notes/Math.one"});});
