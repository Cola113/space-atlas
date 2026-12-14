// Educational motion studies, not downloaded CAD, measured joint angles or
// a replay of a particular EVA. Keep all parts in the station's metre frame.
import * as T from 'three';

const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const white=0xe8e9e7,rail=0xb3bbc5,grey=0x7a8796,black=0x242b34,gold=0xba8546;
const angle=(a)=>new T.Quaternion().setFromAxisAngle(vec(0,0,1),a);
const still=new T.Quaternion();
const smooth=T.MathUtils.smoothstep;

export function installApparatus(model,mats,batch){
  function group(parent,name,position,paint){
    const root=new T.Group();
    root.name=name;root.position.copy(position);parent.add(root);
    const b=batch(root,mats);
    paint(b);b.finish();return root;
  }
  function pivot({tube,box},x,r){
    tube(vec(x,0,-r),vec(x,0,r),r,rail,'alloy',20);
    for(const s of [-1,1]){
      tube(vec(x,0,s*r),vec(x,0,s*r*1.13),r*.93,black,'alloy',20);
      tube(vec(x,0,s*r*1.13),vec(x,0,s*r*1.16),r*.7,white,'alloy',20);
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3;
        box(vec(x+Math.cos(a)*r*.49,Math.sin(a)*r*.49,s*r*1.18),.024,.024,.017,grey);
      }
    }
  }
  function link(b,length,r){
    const {tube,box}=b;
    tube(vec(.01,0,0),vec(length-.035,0,0),r,white,'alloy',16);
    for(const s of [-1,1]){
      tube(vec(.16,r*.55,s*r*.91),vec(length-.16,r*.55,s*r*.91),.012,grey,'alloy',6);
      box(vec(length*.5,r*.82,s*r*.61),length*.29,.029,.054,0xe0dfd9);
    }
    for(const dx of [.23,.3,length-.28]){
      tube(vec(dx,0,0),vec(dx+.035,0,0),r*1.06,dx===.3?gold:black,'alloy',16);
    }
    pivot(b,0,r*1.52);
  }
  // The short arm sits on Wentian. Two independently moving links show
  // the difference between rotating a shoulder and folding an elbow.
  group(model,'Wentian / mount',vec(3.45,2.13,-.95),({box,tube})=>{
    box(vec(0,-.24,0),.64,.18,.51,grey);
    tube(vec(0,-.31,0),vec(0,.12,0),.22,rail,'alloy',20);
    tube(vec(0,-.10,0),vec(0,-.05,0),.235,black,'alloy',20);
  });
  const upper=group(model,'Wentian / shoulder',vec(3.45,2.33,-.95),b=>link(b,2.13,.144));
  const fore=group(upper,'Wentian / elbow',vec(2.13,0,0),b=>link(b,2.09,.129));
  const tool=group(fore,'Wentian / end effector',vec(2.09,0,0),b=>{
    pivot(b,0,.158);
    const {tube,box}=b;
    tube(vec(.06,0,0),vec(.34,0,0),.12,white,'alloy',16);
    tube(vec(.25,0,0),vec(.46,0,0),.18,grey,'alloy',16);
    tube(vec(.46,0,0),vec(.50,0,0),.20,gold,'alloy',20);
    tube(vec(.5,0,0),vec(.51,0,0),.141,black,'alloy',20);
    for(const s of [-1,1]){
      box(vec(.57,.148*s,0),.16,.046,.068,rail,angle(s*.16));
      box(vec(.638,.13*s,0),.043,.078,.068,black);
    }
    box(vec(.28,.19,0),.19,.105,.163,white);
    tube(vec(.31,.19,0),vec(.425,.19,0),.061,0x243b59,'alloy',12);
  });

  // A square exterior cover and a deployable tray with a foil-wrapped
  // experiment. Relative motions clarify the payload transfer, not telemetry.
  const bay=vec(-11.95,1.785,0);
  group(model,'Mengtian / platform',bay,({box,tube})=>{
    box(vec(0,-.096,0),2.32,.246,2.11,grey);
    box(vec(0,.05,0),1.96,.065,1.84,black);
    for(const s of [-1,1]){
      box(vec(0,.082,s*.99),2.24,.11,.11,white);
      box(vec(s*1.07,.099,0),.119,.134,1.98,white);
      for(let i=0;i<6;i++){
        const x=-.9+i*.36;
        tube(vec(x,.14,s*.984),vec(x,.176,s*.984),.024,grey,'alloy',6);
        box(vec(s*1.07,.174,x),.073,.022,.095,i%2?black:0xedbb43);
      }
    }
    tube(vec(-1.06,.21,.947),vec(1.06,.21,.947),.085,rail,'alloy',12);
  });
  const lid=group(model,'Mengtian / hatch',bay.clone().add(vec(0,.206,.94)),({box})=>{
    box(vec(0,0,-.935),1.993,.13,1.85,white);
    box(vec(0,-.071,-.94),1.76,.032,1.52,0x646d76);
    for(const s of [-1,1]){
      box(vec(s*.86,-.093,-.94),.056,.061,1.57,white);
      box(vec(0,-.093,-.94+s*.73),1.76,.061,.073,white);
      box(vec(s*.73,.094,-.928),.144,.1,1.73,rail);
      box(vec(s*.92,.089,-.93),.05,.077,1.78,grey);
      box(vec(s*.7,0,-.034),.315,.208,.15,grey);
    }
    box(vec(0,-.1,-.94),1.92,.04,.065,rail);
    for(let j=-1;j<=1;j++)box(vec(j*.34,.094,-.925),.063,.096,1.71,white);
  });
  const tray=group(model,'Mengtian / experiment',bay.clone(),({box,tube})=>{
    box(vec(0,0,0),1.35,.125,1.105,rail);
    box(vec(0,.082,0),1.19,.074,.91,black);
    for(const s of [-1,1]){
      box(vec(s*.499,-.433,0),.124,.865,.19,grey);
      box(vec(s*.503,-.475,.014),.061,.9,.23,rail);
      box(vec(s*.607,.072,0),.036,.06,.96,0xe1ab46);
    }
    box(vec(0,.412,0),.973,.626,.785,gold,still,'film');
    for(const s of [-1,1]){
      box(vec(s*.452,.416,0),.047,.656,.82,rail);
      box(vec(0,.4,s*.385),.99,.047,.039,0x714527);
      box(vec(0,.72,s*.38),1.012,.063,.075,grey);
      box(vec(s*.19,.412,0),.04,.62,.81,0xd8aa60);
    }
    box(vec(0,.788,0),.75,.089,.56,0xdbdbd4);
    tube(vec(0,.83,0),vec(0,.959,0),.18,rail,'alloy',20);
    tube(vec(0,.959,0),vec(0,.98,0),.144,0x182838,'alloy',20);
  });
  function set(arm,cargo){
    upper.rotation.z=.086+arm*.966;
    fore.rotation.z=-.156-arm*1.23;
    tool.rotation.z=.041-arm*.391;
    lid.rotation.x=smooth(cargo,0,.56)*1.87;
    const lift=smooth(cargo,.49,1);
    tray.position.y=bay.y-1.015+lift*1.97;
    tray.visible=lift>.025;
  }
  set(0,0);
  return set;
}
