import { MathUtils, Vector3 } from 'three';

// Coordinates in the instantaneous ring plane, in displayed Daphnis radii.
// OrbitControls owns distance. Only bend the bearing over the last stretch
// of a zoom so a wheel reversal retraces the same path in the moving frame.
export function createKeelerApproach() {
  const radial=new Vector3(), along=new Vector3(), pole=new Vector3();
  const offset=new Vector3(), entry=new Vector3(), grazing=new Vector3();
  const previous=new Vector3();
  let start=0, previousDistance=0, free=false, strength=0;
  function reset(){
    start=previousDistance=strength=0;
    free=false;
  }
  function update(camera,moon,saturn,enabled,zooming,portrait){
    if(!enabled){reset();return;}
    offset.subVectors(camera.position,moon.root.position);
    const distance=offset.length()/moon.radius;
    offset.normalize();
    const limit=portrait?32:19;
    if(previousDistance && !zooming && offset.dot(previous)<.9999995){
      // Keep a user's chosen orbit bearing, including after releasing a drag.
      start=strength=0;
      free=distance<limit;
    }
    if(distance>=limit) free=false;
    if(start || (!free && distance<limit)){
      pole.set(0,1,0).applyQuaternion(saturn.tilted.quaternion);
      radial.subVectors(moon.root.position,saturn.root.position).projectOnPlane(pole).normalize();
      along.crossVectors(pole,radial);
    }
    if(!start && !free && distance<limit && previousDistance>distance+1e-6 && previousDistance>5){
      start=Math.min(limit,previousDistance);
      entry.set(offset.dot(radial),offset.dot(along),offset.dot(pole));
    }
    if(start){
      const side=Math.sign(entry.x)||1;
      const sign=Math.sign(entry.y)||-side;
      const hemisphere=Math.sign(entry.z)||1;
      const low=Math.min(start*.97,portrait?16:11);
      strength=1-MathUtils.smoothstep(distance,low,start);
      // At ten radii the curvature of the band already matters. Compensate
      // for the tangent's outward displacement, then descend into the gap.
      const radius=moon.root.position.distanceTo(saturn.root.position)/moon.radius;
      const across=Math.min(distance*.91,4.98);
      const rise=hemisphere*Math.min(distance*.17,.335+.007*distance);
      const tangent2=Math.max(0,distance*distance-across*across-rise*rise);
      const x=side*across-tangent2/(2*radius);
      const y=sign*Math.sqrt(Math.max(0,distance*distance-x*x-rise*rise));
      grazing.set(x,y,rise).normalize().lerp(entry,1-strength).normalize();
      offset.copy(radial).multiplyScalar(grazing.x).addScaledVector(along,grazing.y).addScaledVector(pole,grazing.z);
      camera.position.copy(moon.root.position).addScaledVector(offset,distance*moon.radius);
      camera.lookAt(moon.root.position);
      if(distance>=start)start=0;
    }
    previousDistance=distance;
    previous.copy(offset);
  }
  return {update,reset,get active(){return start>0;},get strength(){return strength;}};
}
