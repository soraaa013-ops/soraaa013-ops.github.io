// Timings in seconds. The wrist accelerates into a gesture and settles at contact.
export const duration = {guard:2.0, reach:1.46, smile:1.85, beat:1.65};
const tracks = {
  guard:{
    Lift:[[0,0],[.07,.055],[.27,.38],[.66,.94],[.80,1],[1.08,.965],[1.30,.97],[1.76,.12],[1.94,0]],
    Brows:[[0,0],[.16,.14],[.54,.85],[1.18,.74],[1.74,0]],
    Chin:[[0,0],[.16,.23],[.51,-.42],[.91,.20],[1.5,.08],[1.91,0]],
    Blink:[[0,0],[.45,.05],[.62,.55],[.84,.21],[1.37,.12],[1.56,0]]
  },
  reach:{
    Extend:[[0,0],[.09,.09],[.24,.56],[.40,1],[.49,1],[.65,.83],[.96,.40],[1.28,.025],[1.42,0]],
    Chin:[[0,0],[.13,-.47],[.35,.83],[.55,.54],[1.00,.13],[1.35,0]],
    Smile:[[0,0],[.30,.15],[.50,.37],[.87,.23],[1.31,0]]
  },
  smile:{Smile:[[0,0],[.22,.73],[.41,.96],[1.23,.9],[1.82,0]], Blink:[[0,0],[.27,.30],[1.3,.18],[1.75,0]]}
};

// Same-direction keys share a tangent. Only an actual hold or reversal comes to rest.
function tangent(keys,i) {
  if (i===0 || i===keys.length-1) return 0;
  const [time,value]=keys[i], [prev,a]=keys[i-1], [next,b]=keys[i+1];
  const left=(value-a)/(time-prev), right=(b-value)/(next-time);
  return left*right>0 ? 2*left*right/(left+right) : 0;
}

function sample(keys,t) {
  for(let i=1;i<keys.length;i++){
    const [end,b]=keys[i];
    if(t<=end){
      const [start,a]=keys[i-1], span=end-start;
      const u=Math.max(0,(t-start)/span), v=1-u;
      return a+(b-a)*u*u*(3-2*u)
        +span*u*v*(v*tangent(keys,i-1)-u*tangent(keys,i));
    }
  }
  return keys[keys.length-1][1];
}

export function motionPlayer() {
  const state={AimX:0,AimY:0,Lift:0,Extend:0,Chin:0,Brows:0,HairFollow:0,Smile:0,Blink:0,Gaze:0,Breath:0};
  const velocity={...state};
  const speed={AimX:31,AimY:29,Lift:32,Extend:48,Chin:24,Brows:32,HairFollow:10,Smile:25,Blink:65,Gaze:28,Breath:18};
  let carry=0;
  return {
    start(){carry=state.Lift;},
    step(name,age,clock,gaze,blink,dt,still,contact={x:.5,y:.45}){
      const goals={Brows:0,Lift:0,Extend:0,Chin:0,Smile:0,Blink:blink,Gaze:gaze,Breath:Math.sin(clock*1.8)*.65};
      const time=still && tracks[name] ? {guard:.80,reach:.44,smile:.41}[name] : age;
      for(const [axis,keys] of Object.entries(tracks[name]||{})){
        const value=sample(keys,time);
        goals[axis]=axis==='Blink'?Math.max(goals.Blink,value):value;
      }
      goals.AimX=goals.Extend*Math.max(-1,Math.min(1,(contact.x-.50)*2.6));
      goals.AimY=goals.Extend*Math.max(-1,Math.min(1,(contact.y-.43)*2.8));
      if(name==='notice') goals.Blink=0;
      if(name==='reach') goals.Lift=carry*Math.max(0,1-time/.38);
      if(name==='beat') goals.Lift=.17*Math.sin(Math.PI*Math.min(1,age/duration.beat))**2*(1+Math.sin(age*2*Math.PI/.42));
      // The ponytail settles after the chin stops.
      goals.HairFollow=goals.Chin*.74-Math.tanh(velocity.Chin*.26)*.42;
      if(still){
        Object.assign(state,goals);
        for(const key in velocity) velocity[key]=0;
      }else{
        // A critically damped response preserves joint position and speed when interrupted.
        const t=Math.max(0,Math.min(.1,dt));
        for(const key in state){
          const w=speed[key], delta=state[key]-goals[key], impulse=velocity[key]+w*delta;
          const decay=Math.exp(-w*t);
          state[key]=goals[key]+(delta+impulse*t)*decay;
          velocity[key]=(velocity[key]-w*impulse*t)*decay;
        }
      }
      // The continuous arm phase survives reversals and interruptions.
      const position=Math.max(0,Math.min(6,4-4*state.Lift*(1-state.Extend)+2*state.Extend));
      const drawing=Math.round(position);
      return {...state, Drawing:drawing, Position:position};
    }
  };
}
