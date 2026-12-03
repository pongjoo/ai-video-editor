import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);

// Only inspect files supplied by the validated archive extractor. Never trust
// imported hasAudio flags (silent streams must not produce a missing [n:a]).
export async function probeRenderMedia(media, extractedFiles) {
  const cache=new Map();
  const visuals=[];
  for (const entry of media?.visuals||[]) {
    const path=extractedFiles.get(entry.path);
    if(!path) {visuals.push(entry);continue;}
    if(!cache.has(path)) {
      try {
        const {stdout}=await execute('ffprobe',['-v','error','-protocol_whitelist','file,pipe',
          '-format_whitelist','mov,matroska,webm,image2,png_pipe,jpeg_pipe,webp_pipe',
          '-show_entries','stream=codec_type,width,height:format=duration','-of','json',path],
        {timeout:10000,maxBuffer:1024*1024,windowsHide:true});
        const info=JSON.parse(stdout),video=info.streams?.find(stream=>stream.codec_type==='video');
        if(!video) throw new Error('No video stream');
        cache.set(path,{width:video.width,height:video.height,hasAudio:info.streams.some(stream=>stream.codec_type==='audio'),mediaDuration:Number(info.format?.duration)||undefined});
      } catch(error) {
        throw Object.assign(new Error(`无法核实片段 ${entry.id} 的媒体信息：${error.message}`),{code:'MEDIA_PROBE_FAILED'});
      }
    }
    visuals.push({...entry,...cache.get(path)});
  }
  return {...media,visuals};
}
