import {Track} from '../client/src/game/Track.js';
import {PhysicsEngine} from '../client/src/game/Physics.js';
import {Scene} from 'three';
import assert from 'node:assert/strict';
class Circuit extends Track {
  buildRoadMesh(){} buildCurbsAndBoundaries(){} buildStartAndFinishLines(){} buildOverheadGantries(){}
}
const silent=new Proxy({},{get:()=>()=>{}});
for(const id of ['GRAND_PRIX','COASTAL','ALPHA_RACING']){
 const track=new Circuit(new Scene(),id);
 const physics=new PhysicsEngine(track,silent,silent);
 physics.guided=true;
 const cars=Array.from({length:8},(_,i)=>physics.registerCar('c'+i,i));
 physics.setRaceAllowed(true);
 for(const c of cars)c.throttle=1;
 let min=Infinity;
 for(let i=0;i<5400 && !cars.every(c=>c.finished);i++){
   physics.step(1/90);
   for(const a of cars)for(const b of cars)if(a!==b)min=Math.min(min,a.position.distanceTo(b.position));
 }
 console.log(id,cars.map(c=>c.finished?'OK':c.checkpoint),min);
 assert.ok(cars.every(c=>c.finished));
 assert.ok(min>=2.09);
}
