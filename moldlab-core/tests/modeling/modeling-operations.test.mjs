import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPrimitiveGeometry, createParametricTemplateGeometry, getParametricTemplateDefaults,
  collectWorldTriangleMesh, triangleMeshToGeometry,
  booleanMeshOperation, splitMeshByPlane, createModelingProjectSnapshot,
} from '../../src/modeling/modeling-operations.mjs';

class FakeGeometry {
  constructor(kind = 'fake', args = []) { this.kind = kind; this.args = args; this.attributes = {}; this.index = null; this.disposed = false; }
  setAttribute(key, value) { this.attributes[key] = value; return this; }
  setIndex(value) { this.index = value; return this; }
  computeVertexNormals() { this.normals = true; }
  computeBoundingBox() { this.boundingBox = {}; }
  computeBoundingSphere() { this.boundingSphere = {}; }
  scale(x, y, z) { this.scaled = [x, y, z]; return this; }
  rotateX(angle) { this.rotatedX = angle; return this; }
  dispose() { this.disposed = true; }
}
class FakeShape { constructor(){ this.holes=[]; this.commands=[]; } moveTo(...p){this.commands.push(['move',...p]);} lineTo(...p){this.commands.push(['line',...p]);} quadraticCurveTo(...p){this.commands.push(['quad',...p]);} closePath(){this.commands.push(['close']);} absarc(...p){this.commands.push(['arc',...p]);} }
class FakePath extends FakeShape {}
class FakeGroup {
  constructor(){this.children=[];this.position={x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z})}};this.rotation={x:0,y:0,z:0};this.scale={x:1,y:1,z:1};this.name='';}
  add(...items){this.children.push(...items);}
  traverse(fn){fn(this);for(const child of this.children)child.traverse?child.traverse(fn):fn(child);}
  updateMatrixWorld(){}
}
class FakeVector3 {
  constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
  fromBufferAttribute(attribute,index){this.x=attribute.getX(index);this.y=attribute.getY(index);this.z=attribute.getZ(index);return this;}
  applyMatrix4(){return this;}
}
const FakeTHREE = {
  Mesh: class { constructor(geometry){this.geometry=geometry;this.name='';this.position={x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z})}};this.rotation={x:0,y:0,z:0};} },
  BoxGeometry: class extends FakeGeometry { constructor(...a){super('box',a);} },
  SphereGeometry: class extends FakeGeometry { constructor(...a){super('sphere',a);} },
  CylinderGeometry: class extends FakeGeometry { constructor(...a){super('cylinder',a);} },
  ConeGeometry: class extends FakeGeometry { constructor(...a){super('cone',a);} },
  TorusGeometry: class extends FakeGeometry { constructor(...a){super('torus',a);} },
  ExtrudeGeometry: class extends FakeGeometry { constructor(shape, options){super('extrude',[shape,options]);} },
  Shape: FakeShape, Path: FakePath, Group: FakeGroup, Vector3: FakeVector3,
  BufferGeometry: FakeGeometry,
  Float32BufferAttribute: class { constructor(array,itemSize){this.array=array;this.itemSize=itemSize;} },
  BufferAttribute: class { constructor(array,itemSize){this.array=array;this.itemSize=itemSize;} },
};

function fakeMesh(xOffset = 0) {
  const positions = [0,0,0, 10,0,0, 0,10,0];
  const attribute = { count: 3, getX: (i) => positions[i*3], getY: (i) => positions[i*3+1], getZ: (i) => positions[i*3+2] };
  const geometry = { attributes: { position: attribute }, index: null };
  const part = { isMesh: true, geometry, matrixWorld: { xOffset }, traverse(fn){ fn(this); }, updateMatrixWorld(){} };
  const root = { isGroup: true, name:'test', traverse(fn){fn(this);fn(part);}, updateMatrixWorld(){}, children:[part] };
  return root;
}

class FakeSolid {
  constructor(mesh = null, isEmpty = false) { this.mesh = mesh || { numProp:3, vertProperties:new Float32Array([0,0,0,10,0,0,0,10,0]), triVerts:new Uint32Array([0,1,2]) }; this.empty = isEmpty; this.deleted = false; }
  status(){return 'NoError';} isEmpty(){return this.empty;} getMesh(){return this.mesh;} delete(){this.deleted=true;}
  subtract(){return new FakeSolid();} intersect(){return new FakeSolid();}
  splitByPlane(normal, offset){ this.splitArgs={normal,offset}; return [new FakeSolid(),new FakeSolid()]; }
}
function fakeRuntime() {
  const created=[];
  return { created, Manifold: {
    ofMesh(data){const solid=new FakeSolid({numProp:3,vertProperties:data.vertProperties,triVerts:data.triVerts});created.push(solid);return solid;},
    union(solids){assert.equal(solids.length,2);return new FakeSolid();},
  }};
}

test('creates printable primitive geometries with the requested physical dimensions', () => {
  assert.deepEqual(createPrimitiveGeometry(FakeTHREE,'box',{width:20,depth:30,height:4}).args,[20,30,4,1,1,1]);
  const sphere = createPrimitiveGeometry(FakeTHREE,'sphere',{width:20,depth:10,height:6});
  assert.deepEqual(sphere.scaled, [10, 5, 3]);
  const cylinder = createPrimitiveGeometry(FakeTHREE,'cylinder',{width:14,depth:10,height:22});
  assert.deepEqual(cylinder.args, [1, 1, 22, 48, 1, false]);
  assert.deepEqual(cylinder.scaled, [7, 5, 1]);
  const cone = createPrimitiveGeometry(FakeTHREE,'cone',{width:16,depth:12,height:8});
  assert.deepEqual(cone.scaled, [8, 6, 1]);
  const torus = createPrimitiveGeometry(FakeTHREE,'torus',{width:30,depth:20,height:4});
  assert.deepEqual(torus.scaled, [12, 8, 8]);
  assert.throws(()=>createPrimitiveGeometry(FakeTHREE,'unknown'),/Unsupported primitive/);
  assert.throws(()=>createPrimitiveGeometry(FakeTHREE,'box',{width:0}),/between/);
});

test('creates printable templates with separate snap-fit and sliding-lid assemblies', () => {
  const keychain = createParametricTemplateGeometry(FakeTHREE,'keychain',{width:60,depth:25,height:3,holeDiameter:5});
  assert.equal(keychain.kind,'extrude');
  assert.equal(keychain.args[0].holes.length,1);
  assert.equal(keychain.args[1].depth,3);
  const gear = createParametricTemplateGeometry(FakeTHREE,'gear',{teeth:12,moduleMm:2,height:4});
  assert.equal(gear.kind,'extrude');
  assert.equal(gear.args[0].holes.length,1);
  const tray = createParametricTemplateGeometry(FakeTHREE,'tray',{width:80,depth:60,height:20,wall:2,floor:2});
  assert.equal(tray.children.length,5);

  const compartments = createParametricTemplateGeometry(FakeTHREE,'compartment-box',{width:100,depth:80,height:30,wall:2.4,floor:2.4,dividersX:2,dividersY:1});
  assert.equal(compartments.children.length,2, 'snap-fit tray must export a body and a separate lid');
  const snapBody = compartments.children.find((part) => part.name === 'Bandeja · cuerpo');
  const snapLid = compartments.children.find((part) => part.name === 'Bandeja · Tapa con pestañas');
  assert.ok(snapBody && snapLid);
  assert.equal(snapBody.children.filter((part) => part.name.startsWith('Divisor')).length,3);
  assert.equal(snapLid.children.filter((part) => part.name.startsWith('Pestaña flexible')).length,8, 'four edge clips are split into two fingers to clear the compartment cross dividers');
  assert.equal(snapLid.children.filter((part) => part.name.startsWith('Uña de encaje')).length,8);
  assert.equal(compartments.userData.closure,'snap-fit');
  assert.ok(Math.abs(compartments.userData.slotBottom - 27.7296) < 0.001);
  assert.ok(Math.abs(compartments.userData.slotTop - 29.28) < 0.001);
  assert.ok(Math.abs(compartments.userData.latchHeight - 1.116288) < 0.001);
  assert.ok(Math.abs(compartments.userData.fingerWidth - 2.832) < 0.001);
  assert.ok(snapLid.children.some((part) => part.name === 'Pestaña flexible frontal izquierda'));
  assert.ok(snapLid.children.some((part) => part.name === 'Pestaña flexible frontal derecha'));
  const compartmentsWithoutExplicitDividers = createParametricTemplateGeometry(FakeTHREE,'compartment-box',{width:100,depth:80,height:30,wall:2.4,floor:2.4,teeth:16});
  const defaultSnapBody = compartmentsWithoutExplicitDividers.children.find((part) => part.name === 'Bandeja · cuerpo');
  assert.equal(defaultSnapBody.children.filter((part) => part.name.startsWith('Divisor')).length,2, 'gear teeth must not be interpreted as compartment dividers');
  assert.throws(() => createParametricTemplateGeometry(FakeTHREE,'compartment-box',{width:100,depth:80,height:30,wall:2.4,floor:2.4,dividersX:13}), /between 0 and 12/);

  const stackable = createParametricTemplateGeometry(FakeTHREE,'stackable-tray',{width:80,depth:60,height:20,wall:2,floor:2});
  assert.equal(stackable.children.length,9);
  assert.equal(stackable.children.filter((part) => part.name === 'Stacking foot').length,4);
  const sliding = createParametricTemplateGeometry(FakeTHREE,'lidded-box',{width:100,depth:65,height:30,wall:3.2,floor:2.8,clearance:0.3,lidThickness:3});
  assert.equal(sliding.children.length,2, 'sliding box must export a body and a separate sliding cover');
  const slidingBody = sliding.children.find((part) => part.name === 'Caja de molde · cuerpo');
  const slidingLid = sliding.children.find((part) => part.name === 'Caja de molde · Tapa deslizante');
  assert.ok(slidingBody && slidingLid);
  assert.equal(slidingLid.children.length,3, 'sliding cover requires a panel and two guide flanges');
  assert.equal(sliding.userData.closure,'sliding-lid');
  assert.ok(Math.abs(sliding.userData.trackBottom - 27.4) < 0.001);
  assert.ok(Math.abs(sliding.userData.trackTop - 29.6) < 0.001);
  assert.ok(Math.abs(sliding.userData.grooveDepth - 1.6) < 0.001);
  assert.ok(Math.abs(sliding.userData.railHeight - 1.6) < 0.001);
  assert.ok(Math.abs(sliding.userData.railThickness - 1.95) < 0.001);
  assert.ok(Math.abs(sliding.userData.frontEntryHeight - 26.7) < 0.001);
  assert.ok(Math.abs(sliding.userData.panelWidth - 92.9) < 0.001);
  assert.ok(Math.abs(sliding.userData.panelDepth - 65) < 0.001, 'sliding lid panel must match the full outside length of the box');
  assert.ok(Math.abs(sliding.userData.panelCenterY) < 1e-8, 'full-length lid must be centered on the box');
  assert.ok(Math.abs(sliding.userData.railDepth - 57.8) < 0.001, 'guide rails must remain within the shorter internal track');
  const rearSupport = slidingBody.children.find((part) => part.name === 'Apoyo posterior bajo tapa deslizante');
  assert.ok(rearSupport, 'rear wall must retain a lower structural support below the full-length lid');
  assert.ok(Math.abs(rearSupport.geometry.args[2] - sliding.userData.frontEntryHeight) < 0.001);
  assert.equal(sliding.userData.slideAxis, 'y');
  assert.equal(sliding.userData.lidInsertionEnd, 'front');
  assert.ok(slidingBody.children.some((part) => part.name === 'Guía inferior izquierda'));
  assert.ok(slidingBody.children.some((part) => part.name === 'Labio superior derecha'));
  assert.ok(slidingLid.children.some((part) => part.name.includes('Carril lateral')));

  const giftPlaque = createParametricTemplateGeometry(FakeTHREE,'desk-gift-plaque',{width:110,depth:32,height:82,wall:3,baseHeight:7,leanDeg:7});
  assert.equal(giftPlaque.name,'Placa de sobremesa para regalo');
  assert.equal(giftPlaque.children.length,4, 'base, sign panel and two rear braces must be created');
  assert.deepEqual(giftPlaque.userData, {template:'desk-gift-plaque',units:'mm',panelWidth:110,panelHeight:82,panelThickness:3,baseDepth:32,baseHeight:7,panelAngle:Math.PI/2-7*Math.PI/180});
  assert.ok(giftPlaque.children.every((part) => part.geometry), 'all assembly parts must contain printable geometry');
  assert.throws(()=>createParametricTemplateGeometry(FakeTHREE,'desk-gift-plaque',{width:110,depth:32,height:10}),/between/);
  assert.throws(()=>createParametricTemplateGeometry(FakeTHREE,'bad'),/Unsupported parametric template/);
});


test('last four parametric templates use practical defaults and closure-specific geometry', () => {
  const rackDefaults = getParametricTemplateDefaults('gear-rack');
  assert.deepEqual(rackDefaults, { width: 90, depth: 14, height: 4, wall: 3, teeth: 18 });
  const rack = createParametricTemplateGeometry(FakeTHREE, 'gear-rack', {
    ...rackDefaults, baseHeight: rackDefaults.height, toothHeight: rackDefaults.wall,
  });
  assert.equal(rack.kind, 'extrude');
  assert.ok(rack.args[0].commands.length >= 4 + rackDefaults.teeth * 3, 'rack profile must contain the requested teeth');
  assert.equal(rack.args[1].depth, rackDefaults.height);

  const compartmentDefaults = getParametricTemplateDefaults('compartment-box');
  assert.deepEqual(compartmentDefaults, { width: 100, depth: 80, height: 30, wall: 2.4, dividersX: 1, dividersY: 1, clearance: 0.3, lidThickness: 2.4 });
  const compartments = createParametricTemplateGeometry(FakeTHREE, 'compartment-box', {
    ...compartmentDefaults, floor: compartmentDefaults.wall,
  });
  assert.equal(compartments.children.length, 2);
  assert.equal(compartments.children[0].name, 'Bandeja · cuerpo');
  assert.equal(compartments.children[1].name, 'Bandeja · Tapa con pestañas');
  assert.equal(compartments.children[0].children.filter((part) => part.name.startsWith('Divisor')).length, 2);
  assert.equal(compartments.children[1].children.filter((part) => part.name.startsWith('Uña de encaje')).length, 8);

  const stackDefaults = getParametricTemplateDefaults('stackable-tray');
  assert.deepEqual(stackDefaults, { width: 110, depth: 80, height: 28, wall: 2.4 });
  const stackable = createParametricTemplateGeometry(FakeTHREE, 'stackable-tray', {
    ...stackDefaults, floor: stackDefaults.wall,
  });
  assert.equal(stackable.children.length, 9);
  assert.equal(stackable.children.filter((part) => part.name === 'Stacking foot').length, 4);
  assert.ok(stackable.children.some((part) => part.geometry.args[2] === stackDefaults.height), 'tray walls must use the full practical height');

  const lidDefaults = getParametricTemplateDefaults('lidded-box');
  assert.deepEqual(lidDefaults, { width: 100, depth: 65, height: 30, wall: 3.2, floor: 2.8, clearance: 0.3, lidThickness: 3 });
  const sliding = createParametricTemplateGeometry(FakeTHREE, 'lidded-box', {
    ...lidDefaults,
  });
  assert.equal(sliding.children.length, 2);
  assert.equal(sliding.children[0].name, 'Caja de molde · cuerpo');
  assert.equal(sliding.children[1].name, 'Caja de molde · Tapa deslizante');
  assert.equal(sliding.children[1].children.length, 3);
  assert.equal(sliding.userData.closure, 'sliding-lid');

  const returnedDefaults = getParametricTemplateDefaults('compartment-box');
  returnedDefaults.width = 5;
  assert.equal(getParametricTemplateDefaults('compartment-box').width, 100, 'preset results must be detached copies');
  assert.equal(getParametricTemplateDefaults('unknown'), null);
});

test('collects transformed triangle geometry from a mesh group', () => {
  const mesh = collectWorldTriangleMesh(FakeTHREE,fakeMesh());
  assert.deepEqual([...mesh.vert],[0,0,0,10,0,0,0,10,0]);
  assert.deepEqual([...mesh.tri],[0,1,2]);
});

test('converts Manifold boolean results back to indexed Three.js geometry', () => {
  const runtime = fakeRuntime();
  const geometry = booleanMeshOperation(runtime,FakeTHREE,[fakeMesh(),fakeMesh()],'union');
  assert.equal(geometry.index.itemSize,1);
  assert.equal(geometry.attributes.position.itemSize,3);
  assert.equal(geometry.normals,true);
  assert.equal(runtime.created.every((solid)=>solid.deleted),true);
});

test('rejects invalid/open boolean inputs and unsupported operations', () => {
  assert.throws(()=>booleanMeshOperation(fakeRuntime(),FakeTHREE,[fakeMesh()],'union'),/At least two/);
  assert.throws(()=>booleanMeshOperation(fakeRuntime(),FakeTHREE,[fakeMesh(),fakeMesh()],'xor'),/Unsupported boolean/);
});

test('splits a solid by a finite three-dimensional plane and returns two geometries', () => {
  const runtime = fakeRuntime();
  const geometries = splitMeshByPlane(runtime,FakeTHREE,fakeMesh(),{normal:[0,0,2],offset:12});
  assert.equal(geometries.length,2);
  assert.equal(geometries[0].normals,true);
  assert.throws(()=>splitMeshByPlane(runtime,FakeTHREE,fakeMesh(),{normal:[0,0,0],offset:0}),/cannot be zero/);
});

test('project snapshot records millimetre transforms without pretending to embed mesh data', () => {
  const object = {name:'Keychain',position:{x:1,y:2,z:3},rotation:{x:0,y:90,z:0},scale:{x:1,y:2,z:1}};
  const snapshot = createModelingProjectSnapshot([object]);
  assert.equal(snapshot.units,'mm');
  assert.deepEqual(snapshot.objects[0].transform.position,{x:1,y:2,z:3});
  assert.equal(snapshot.objects[0].name,'Keychain');
});
