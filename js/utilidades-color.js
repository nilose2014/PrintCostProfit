(()=>{'use strict';
function parseHex(value){
 const raw=String(value??'').trim();
 const m=raw.match(/^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
 if(m){let h=m[1].toUpperCase();if(h.length===3||h.length===4)h=h.split('').map(x=>x+x).join('');const rgb='#'+h.slice(0,6),full='#'+h;return {rgb,full,alpha:h.length===8?parseInt(h.slice(6,8),16):null};}
 const rgb=raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i);
 if(rgb){const vals=rgb.slice(1,4).map(n=>Math.max(0,Math.min(255,Number(n))));const hex='#'+vals.map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();const alpha=rgb[4]===undefined?null:Math.round(Math.max(0,Math.min(1,Number(rgb[4])))*255);return {rgb:hex,full:alpha===null?hex:hex+alpha.toString(16).padStart(2,'0').toUpperCase(),alpha};}
 const named={black:'#000000',negro:'#000000',white:'#FFFFFF',blanco:'#FFFFFF',red:'#FF0000',rojo:'#FF0000',blue:'#0000FF',azul:'#0000FF',green:'#008000',verde:'#008000',yellow:'#FFFF00',amarillo:'#FFFF00',orange:'#FFA500',naranja:'#FFA500',purple:'#800080',morado:'#800080',violet:'#EE82EE',violeta:'#EE82EE',pink:'#FFC0CB',rosa:'#FFC0CB',gray:'#808080',grey:'#808080',gris:'#808080',brown:'#A52A2A',marron:'#A52A2A',marrón:'#A52A2A',cyan:'#00FFFF',cian:'#00FFFF',magenta:'#FF00FF',turquoise:'#40E0D0',turquesa:'#40E0D0',lime:'#00FF00',lima:'#00FF00',navy:'#000080',marino:'#000080',beige:'#F5F5DC',silver:'#C0C0C0',plata:'#C0C0C0',gold:'#FFD700',oro:'#FFD700'};
 const namedValue=named[raw.toLowerCase()];if(namedValue)return parseHex(namedValue);
 // Allow color tokens stored as names or CSS color strings; canvas resolves browser-supported CSS names.
 try{if(typeof document!=='undefined'){const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(ctx){ctx.fillStyle='#010203';ctx.fillStyle=raw;if(ctx.fillStyle!== '#010203'||raw.toLowerCase()==='#010203'){const css=String(ctx.fillStyle||'');const resolved=css.match(/^#([0-9a-f]{6})$/i);if(resolved)return parseHex(resolved[1]);const rgba=css.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);if(rgba)return parseHex(`rgb(${rgba[1]},${rgba[2]},${rgba[3]})`);}}}}catch(_){ }
 return null;
}
function namedColor(value){
 const parsed=parseHex(value);if(!parsed)return 'personalizado';
 const h=parsed.rgb;
 const r=parseInt(h.slice(1,3),16)/255,g=parseInt(h.slice(3,5),16)/255,b=parseInt(h.slice(5,7),16)/255;
 const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min,l=(max+min)/2;
 let hue=0,sat=0;
 if(delta){sat=delta/(1-Math.abs(2*l-1));if(max===r)hue=60*(((g-b)/delta)%6);else if(max===g)hue=60*((b-r)/delta+2);else hue=60*((r-g)/delta+4);if(hue<0)hue+=360;}
 // Colores casi acromáticos: se nombran por luminosidad, no por el vecino de una paleta fija.
 if(sat<0.13){if(l<0.09)return 'negro';if(l<0.24)return 'gris muy oscuro';if(l<0.42)return 'gris oscuro';if(l<0.68)return 'gris';if(l<0.88)return 'gris claro';return 'blanco';}
 let base;
 if(hue<12||hue>=348)base='rojo';
 else if(hue<27)base=(l>0.55&&sat<0.65)?'coral':'rojo anaranjado';
 else if(hue<42)base=(l>0.68&&sat<0.62)?'beige':'naranja';
 else if(hue<58)base='amarillo anaranjado';
 else if(hue<72)base='amarillo';
 else if(hue<92)base='verde lima';
 else if(hue<155)base='verde';
 else if(hue<170)base='verde azulado';
 else if(hue<190)base='turquesa';
 else if(hue<205)base='cian';
 else if(hue<250)base='azul';
 else if(hue<275)base='índigo';
 else if(hue<295)base='violeta';
 else if(hue<320)base='morado';
 else if(hue<340)base='magenta';
 else base='rosa';
 // Tonos tierra y beige se distinguen del naranja por su menor saturación y luminosidad.
 if(hue>=18&&hue<48&&l<0.58&&sat<0.78)base=l<0.34?'marrón oscuro':'marrón';
 else if(hue>=18&&hue<52&&l>=0.68&&sat<0.58)base='beige';
 if(base==='rojo'&&hue>=350&&l<0.34)base='rojo oscuro';
 if(base==='verde'&&l<0.28)base='verde oscuro';
 if(base==='azul'&&l<0.25)base='azul oscuro';
 if(base==='rosa'||base==='magenta'||base==='violeta'||base==='morado'){
   if(l>=0.72) return 'rosa claro';
   if(l<0.30)return base+' oscuro';
 }
 if(base.endsWith('oscuro'))return base;
 if(l>=0.78)return base+' claro';
 if(l<=0.25)return base+' muy oscuro';
 if(l<=0.38)return base+' oscuro';
 if(sat>=0.82&&l>=0.42&&l<=0.62)return base+' intenso';
 if(sat<0.28)return base+' apagado';
 return base;
}
function guessedColor(name){
 const n=String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const shades=[
  [/\b(gris|gray|grey)\b.*\b(oscuro|dark)\b|\b(dark)\s+(gray|grey)\b/,'#404040'],
  [/\b(gris|gray|grey)\b.*\b(claro|light)\b|\b(light)\s+(gray|grey)\b/,'#D3D3D3'],
  [/\b(azul|blue)\b.*\b(oscuro|dark)\b|\b(dark|deep)\s+(blue)\b/,'#00008B'],
  [/\b(verde|green)\b.*\b(oscuro|dark)\b|\b(dark|deep)\s+(green)\b/,'#006400'],
  [/\b(rojo|red)\b.*\b(oscuro|dark)\b|\b(dark|deep)\s+(red)\b/,'#8B0000'],
  [/\b(morado|purple|violeta|violet)\b.*\b(oscuro|dark)\b/,'#4B0082'],
  [/\b(azul|blue)\b.*\b(claro|light)\b|\b(light)\s+(blue)\b/,'#ADD8E6'],
  [/\b(verde|green)\b.*\b(claro|light)\b|\b(light)\s+(green)\b/,'#90EE90'],
  [/\b(rojo|red)\b.*\b(claro|light)\b|\b(light)\s+(red)\b/,'#FF6666'],
  [/\b(azul|blue)\b.*\b(intenso|vivo|intense|vivid)\b/,'#0000CD'],
  [/\b(verde|green)\b.*\b(intenso|vivo|intense|vivid)\b/,'#008000'],
  [/\b(rojo|red)\b.*\b(intenso|vivo|intense|vivid)\b/,'#E60026']
 ];
 for(const [pattern,hex] of shades)if(pattern.test(n))return hex;
 for(const [word,hex] of [['negro','#000000'],['black','#000000'],['blanco','#ffffff'],['white','#ffffff'],['rojo','#ff0000'],['red','#ff0000'],['azul','#0000ff'],['blue','#0000ff'],['verde','#008000'],['green','#008000'],['amarillo','#ffff00'],['yellow','#ffff00'],['naranja','#ff8000'],['orange','#ff8000'],['rosa','#ff69b4'],['pink','#ff69b4'],['morado','#800080'],['purple','#800080'],['gris','#808080'],['gray','#808080'],['grey','#808080'],['marron','#8b4513'],['marrón','#8b4513']])if(n.includes(word))return hex;
 return '#808080'
}
function colorStats(value){const p=parseHex(value);if(!p)return null;const r=parseInt(p.rgb.slice(1,3),16)/255,g=parseInt(p.rgb.slice(3,5),16)/255,b=parseInt(p.rgb.slice(5,7),16)/255,max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;let hue=0;if(delta){if(max===r)hue=60*(((g-b)/delta)%6);else if(max===g)hue=60*((b-r)/delta+2);else hue=60*((r-g)/delta+4);if(hue<0)hue+=360;}return {hue,saturation:max===0?0:delta/max,value:max};}
function resolveSpoolColor(spool){
 if(!spool||typeof spool!=='object')return parseHex(spool)?.rgb||guessedColor(spool);
 const labels=[spool.colorName,spool.colorLabel,spool.displayColor,spool.color_name,spool.shade,spool.variant,spool.color,spool.name,spool.filamentName,spool.material].map(v=>String(v||'').trim()).filter(Boolean);
 const label=labels.find(value=>{const guess=guessedColor(value);return guess&&guess!=='#808080';})||labels[0]||'';
 const guessed=label?guessedColor(label):'';
 const explicitValues=[spool.hex,spool.colorHex,spool.rgb,spool.color].filter(v=>v!==undefined&&v!==null&&String(v).trim()!=='');
 let explicit=null;for(const value of explicitValues){const parsed=parseHex(value);if(parsed){explicit=parsed.rgb;break;}}
 if(explicit&&label&&guessed&&guessed!=='#808080'){
  const actualStats=colorStats(explicit),labelStats=colorStats(guessed);
  if(actualStats&&labelStats){
   const actualNeutral=actualStats.saturation<0.13,labelNeutral=labelStats.saturation<0.13;
   let hueDelta=Math.abs(actualStats.hue-labelStats.hue);hueDelta=Math.min(hueDelta,360-hueDelta);
   const labelSaysDark=/negro|black|oscuro|muy oscuro|dark|deep/.test(label.toLowerCase());
   const labelSaysLight=/blanco|white|claro|light/.test(label.toLowerCase());
   if((actualNeutral&&!labelNeutral)||(!actualNeutral&&labelNeutral)||(!actualNeutral&&!labelNeutral&&hueDelta>70)||(labelSaysDark&&actualStats.value>0.82)||(labelSaysLight&&actualStats.value<0.32))return guessed;
  }
 }
 return explicit||parseHex(label)?.rgb||(label?guessedColor(label):'')||'#808080';
}
window.PCPColorUtils=Object.freeze({namedColor,guessedColor,parseHex,resolveSpoolColor});
})();
