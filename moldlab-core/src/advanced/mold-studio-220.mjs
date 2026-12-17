/** MoldLab 2.2.0 consolidated geometry intelligence: sections, depth/risk map, undercut proxy and vent candidates. */
import { analyzePullCandidates, surfaceZones } from './mold-studio-210.mjs';
const norm=v=>{const n=Math.hypot(...v);if(!n)throw new RangeError('Direction cannot be zero');return v.map(x=>x/n)};
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
function meshData(solid){const m=solid.getMesh(),verts=Array.from({length:m.vertProperties.length/3},(_,i)=>[m.vertProperties[i*3],m.vertProperties[i*3+1],m.vertProperties[i*3+2]]),faces=[];for(let i=0;i<m.triVerts.length;i+=3){const ids=[m.triVerts[i],m.triVerts[i+1],m.triVerts[i+2]],p=ids.map(id=>verts[id]),u=p[1].map((x,j)=>x-p[0][j]),v=p[2].map((x,j)=>x-p[0][j]),c=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...c)||1;faces.push({ids,p,normal:c.map(x=>x/len),area:len/2});}return{verts,faces};}
function bounds(verts){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const p of verts)for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}return{min,max,size:max.map((x,i)=>x-min[i])};}
function projectionRange(vertices, direction) {
  let min = Infinity, max = -Infinity;
  for (const vertex of vertices) {
    const value = dot(vertex, direction);
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return [min, max];
}

export function analyzeCrossSections(solid, { direction = [0, 0, 1], count = 12 } = {}) {
  const d = norm(direction), { verts, faces } = meshData(solid), b = bounds(verts);
  const [lo, hi] = projectionRange(verts, d);
  const n = Math.max(2, Math.min(128, Math.floor(count))), sections = [];
  for (let k = 1; k <= n; k++) {
    const t = k / (n + 1), plane = lo + (hi - lo) * t, segments = [];
    for (const f of faces) {
      const hits = [];
      for (let e = 0; e < 3; e++) {
        const a = f.p[e], c = f.p[(e + 1) % 3], da = dot(a, d) - plane, dc = dot(c, d) - plane;
        if ((da <= 0 && dc > 0) || (da > 0 && dc <= 0)) {
          const q = da / (da - dc);
          hits.push(a.map((x, j) => x + q * (c[j] - x)));
        }
      }
      if (hits.length >= 2) segments.push(hits.slice(0, 2));
    }
    sections.push({ index: k, ratio: +t.toFixed(4), position: +plane.toFixed(4), segmentCount: segments.length, segments, complexity: segments.length > 8 ? 'high' : segments.length > 3 ? 'medium' : 'low' });
  }
  let maxSegments = 0;
  for (const section of sections) maxSegments = Math.max(maxSegments, section.segmentCount);
  return { method: 'Triangle-plane intersection cross-section sampling', direction: d, projectionRange: [lo, hi], sectionCount: n, sections, overallComplexity: maxSegments > 8 ? 'high' : 'moderate', bounds: b };
}

export function analyzeDepthAndRisk(solid, { direction = [0, 0, 1], deepThresholdRatio = .65, undercutThreshold = -.05 } = {}) {
  const d = norm(direction), { verts, faces } = meshData(solid);
  const [min, max] = projectionRange(verts, d), span = max - min || 1;
  const deep = [], risk = [];
  for (const f of faces) {
    const centroid = f.p[0].map((x, j) => (x + f.p[1][j] + f.p[2][j]) / 3);
    const depth = (dot(centroid, d) - min) / span, alignment = dot(f.normal, d);
    if (depth >= deepThresholdRatio) deep.push({ triangle: f.ids, depthRatio: +depth.toFixed(4), areaMm2: +f.area.toFixed(3) });
    if (alignment < undercutThreshold) risk.push({ triangle: f.ids, depthRatio: +depth.toFixed(4), normalPullDot: +alignment.toFixed(4), areaMm2: +f.area.toFixed(3), risk: alignment < -.35 ? 'high' : 'possible' });
  }
  return { method: 'Facet-centroid depth and normal-direction undercut proxy; not a true undercut solver', direction: d, projectionRange: [min, max], deepThresholdRatio, deepFacetCount: deep.length, deepAreaMm2: +deep.reduce((sum, item) => sum + item.areaMm2, 0).toFixed(3), deepFacets: deep, undercutProxyCount: risk.length, undercutProxyAreaMm2: +risk.reduce((sum, item) => sum + item.areaMm2, 0).toFixed(3), riskFacets: risk };
}

export function recommendVentZones(solid, { direction = [0, 0, 1], count = 12, edgeBias = 1.15 } = {}) {
  const d = norm(direction), { verts, faces } = meshData(solid), b = bounds(verts);
  const [minProjection, maxProjection] = projectionRange(verts, d);
  const span = maxProjection - minProjection || 1;
  const center = b.min.map((x, i) => (x + b.max[i]) / 2), diagonal = Math.hypot(...b.size) || 1;
  const rank = [];
  for (const f of faces) {
    const centroid = f.p[0].map((x, j) => (x + f.p[1][j] + f.p[2][j]) / 3);
    const align = dot(f.normal, d), height = (dot(centroid, d) - minProjection) / span;
    const radial = Math.hypot(...centroid.map((x, j) => x - center[j]));
    const score = (1 - Math.max(-1, Math.min(1, align))) * .55 + height * .25 + radial / diagonal * .2;
    rank.push({ triangle: f.ids, position: centroid.map(x => +x.toFixed(3)), normal: f.normal.map(x => +x.toFixed(4)), score: +score.toFixed(4), areaMm2: +f.area.toFixed(3), reason: align < .15 ? 'facet near side/transition' : height > .7 ? 'upper/deep transition' : 'surface transition' });
  }
  rank.sort((a, b) => b.score - a.score);
  const chosen = [];
  const minSpacing = Math.max(...b.size) * .12;
  for (const item of rank) {
    if (chosen.length >= count) break;
    let separated = true;
    for (const existing of chosen) {
      const dx = existing.position[0] - item.position[0], dy = existing.position[1] - item.position[1], dz = existing.position[2] - item.position[2];
      if (Math.hypot(dx, dy, dz) <= minSpacing) { separated = false; break; }
    }
    if (separated) chosen.push(item);
  }
  return { method: 'Heuristic vent candidate ranking; requires manual sealing/flow validation', requestedCount: count, candidates: chosen, availableFacetCount: faces.length };
}
export function buildMoldLab220Analysis(solid,options={}){const pull=options.direction??[0,0,1],pullRank=analyzePullCandidates(solid),sections=analyzeCrossSections(solid,{direction:pull,count:options.sectionCount??12}),depthRisk=analyzeDepthAndRisk(solid,{direction:pull}),zones=surfaceZones(solid,{pullDirection:pull}),vents=recommendVentZones(solid,{direction:pull,count:options.ventCandidateCount??12});const warnings=[];if(depthRisk.undercutProxyCount)warnings.push({code:'UNDERCUT_PROXY',level:'warning',count:depthRisk.undercutProxyCount,message:'Potential reverse-facing facets found; inspect geometry and consider split or secondary tooling.'});if(sections.overallComplexity==='high')warnings.push({code:'SECTION_COMPLEXITY',level:'warning',message:'Many cross-section segments suggest complex contouring or possible split-line challenges.'});if(pullRank.confidence==='ambiguous')warnings.push({code:'PULL_AMBIGUOUS',level:'warning',message:'Pull-axis ranking is ambiguous; manually compare candidate orientations.'});return{schema:'pcp-moldlab-analysis-2.2.0',version:'2.2.0',direction:pull,pullDirectionRanking:pullRank,crossSections:sections,depthAndUndercutRisk:depthRisk,surfaceZones:zones,ventRecommendations:vents,warnings,summary:{sections:sections.sectionCount,maxSectionSegments:Math.max(...sections.sections.map(s=>s.segmentCount)),deepFacets:depthRisk.deepFacetCount,undercutProxyFacets:depthRisk.undercutProxyCount,ventCandidates:vents.candidates.length,warnings:warnings.length}};}
