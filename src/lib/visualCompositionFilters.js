import {getVisualLayerGeometry} from './visualComposition.js';

export function validatedVisualTransform(segment) {
  const transform = {x:0,y:0,scale:1,rotation:0,opacity:1,...segment.baseTransform};
  for (const [key,min,max] of [['x',-1000,1000],['y',-1000,1000],['scale',.1,4],['rotation',-36000,36000],['opacity',0,1]]) {
    if (typeof transform[key] !== 'number' || !Number.isFinite(transform[key]) || transform[key]<min || transform[key]>max) {
      throw Object.assign(new Error(`片段 ${segment.id} 的 ${key} 无效`),{code:'INVALID_VISUAL_TRANSFORM'});
    }
  }
  return transform;
}

// Returns an RGBA layer centered on the same output-frame coordinate as the DOM.
export function visualLayerFilter(segment, frame, {fullFrame=false}={}) {
  const transform=validatedVisualTransform(segment);
  const geometry=getVisualLayerGeometry(segment,frame,transform,fullFrame);
  const width=Math.max(1,Math.round(geometry.width)),height=Math.max(1,Math.round(geometry.height));
  const filters=[`scale=${width}:${height}`, 'setsar=1','format=rgba'];
  if (segment.mask?.type === 'rectangle') {
    const mask={centerX:50,centerY:50,width:80,height:80,...segment.mask};
    if (['centerX','centerY','width','height'].some(key=>!Number.isFinite(mask[key])) || mask.width<=0 || mask.height<=0 || mask.width>100 || mask.height>100) {
      throw Object.assign(new Error(`片段 ${segment.id} 的裁剪范围无效`),{code:'INVALID_VISUAL_TRANSFORM'});
    }
    const left=Math.max(0,Math.round((mask.centerX-mask.width/2)/100*width));
    const top=Math.max(0,Math.round((mask.centerY-mask.height/2)/100*height));
    const right=Math.min(width,Math.round((mask.centerX+mask.width/2)/100*width));
    const bottom=Math.min(height,Math.round((mask.centerY+mask.height/2)/100*height));
    if (right<=left || bottom<=top) throw Object.assign(new Error(`片段 ${segment.id} 裁剪区域超出画面`),{code:'INVALID_VISUAL_TRANSFORM'});
    filters.push(`crop=${right-left}:${bottom-top}:${left}:${top}:exact=1`,`pad=${width}:${height}:${left}:${top}:color=black@0`);
  }
  if (geometry.opacity!==1) filters.push(`colorchannelmixer=aa=${geometry.opacity}`);
  if (geometry.rotation % 360) {
    const radians=geometry.rotation*Math.PI/180;
    filters.push(`rotate=${radians}:ow=rotw(${radians}):oh=roth(${radians}):c=black@0`);
  }
  return {filter:filters.join(','),x:`${geometry.centerX}-overlay_w/2`,y:`${geometry.centerY}-overlay_h/2`};
}
