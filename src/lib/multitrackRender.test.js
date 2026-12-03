import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {buildFfmpegRenderPlan} from './projectRenderPlan.js';

function input() {
  return {project: {visualSegments: [{id:'base',type:'video',duration:1,sourceDuration:1}],
    visualOverlaySegments: [{id:'upper',type:'video',start:.5,duration:1.5,sourceDuration:1.5,
      width:64,height:64,lane:0,layer:1,muted:true,baseTransform:{x:25,y:0,scale:.5,rotation:0,opacity:1}}]},
  media:{visuals:[{id:'base',path:'base.mp4'},{id:'upper',path:'upper.mp4'}]},
  extractedFiles:new Map([['base.mp4','/fixture/base.mp4'],['upper.mp4','/fixture/upper.mp4']]),
  settings:{width:64,height:64,frameRate:24,preset:'ultrafast'}};
}
test('video tracks have independent timing and accept static transforms', () => {
  const plan=buildFfmpegRenderPlan(input());
  assert.equal(plan.duration,2);
  assert.equal(plan.hasAudio,false);
});
test('overlay-only timelines render; hidden unsupported tracks do not affect visible output', () => {
  const data=input(); data.project.visualSegments=[];
  assert.equal(buildFfmpegRenderPlan(data).duration,2);
  data.project.visualOverlaySegments[0].hidden=true;
  data.project.visualOverlaySegments[0].filterId='warm';
  assert.doesNotThrow(()=>buildFfmpegRenderPlan(data));
  data.project.visualOverlaySegments[0].hidden=false;
  assert.throws(()=>buildFfmpegRenderPlan(data),{code:'UNSUPPORTED_RENDER_FEATURE'});
});
test('invalid transform data cannot inject a filter or silently coerce to defaults', () => {
  for (const change of [{x:'10;movie=bad'},{scale:Infinity},{rotation:NaN},{opacity:2}]) {
    const data=input();Object.assign(data.project.visualOverlaySegments[0].baseTransform,change);
    assert.throws(()=>buildFfmpegRenderPlan(data),{code:'INVALID_VISUAL_TRANSFORM'});
  }
});
test('real preview and final exports agree on track timing, layering, placement and duration', () => {
  const dir=mkdtempSync(join(tmpdir(),'jijiang-multitrack-'));
  const run=(program,args,encoding='utf8')=>{
    const result=spawnSync(program,args,{encoding,timeout:30000,maxBuffer:4*1024*1024});
    assert.equal(result.status,0,result.error?.message||String(result.stderr));return result.stdout;
  };
  try {
    const data=input();
    for (const [id,color] of [['base','red'],['upper','blue']]) {
      const path=join(dir,`${id}.mp4`);
      run('ffmpeg',['-v','error','-f','lavfi','-i',`color=c=${color}:s=64x64:r=24:d=2`,'-c:v','libx264','-pix_fmt','yuv420p',path]);
      data.extractedFiles.set(`${id}.mp4`,path);
    }
    const pixel=(file,time,x,y)=>{
      const frame=run('ffmpeg',['-v','error','-ss',String(time),'-i',file,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','pipe:1'],null);
      return [...frame.subarray((y*64+x)*3,(y*64+x)*3+3)];
    };
    const frames=[];
    for (const crf of [24,18]) {
      const plan=buildFfmpegRenderPlan({...data,settings:{...data.settings,crf}});
      const file=join(dir,`result-${crf}.mp4`);run('ffmpeg',[...plan.args,file]);
      const probe=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_entries','stream=nb_read_frames:format=duration','-of','json',file]));
      assert.equal(Number(probe.streams[0].nb_read_frames),48);
      assert.equal(Number(probe.format.duration),2);
      const before=pixel(file,.25,48,32), upper=pixel(file,.75,48,32), base=pixel(file,.75,8,32), afterBase=pixel(file,1.5,8,32);
      assert.ok(before[0]>200 && before[2]<30,'upper absent before start');
      assert.ok(upper[2]>200 && upper[0]<30,'upper blue at translated scaled location');
      assert.ok(base[0]>200 && base[2]<30,'base red remains outside upper');
      assert.ok(afterBase.every(n=>n<20),'main track does not repeat its last frame after its end');
      frames.push([before,upper,base,afterBase].flat());
    }
    assert.ok(frames[0].every((value,index)=>Math.abs(value-frames[1][index])<10),'preview/final pixel colors agree within encoding tolerance');
  } finally {rmSync(dir,{recursive:true,force:true});}
});
