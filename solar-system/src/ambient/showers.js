import { MathUtils } from 'three';

// Nominal solar longitude at the peak and stationary peak radiant from the
// IMO 2026 working list, Table 5. Activity shape, number and brightness are
// illustrative. A stream follows the Earth's season, not its parent's position.
const streams=[
  ['双子座',262.2,112,33,9,6,1],
  ['宝瓶座η',45.5,338,-1,15,21,.73],
  ['猎户座',208,95,16,18,15,.6]
];
export function showerAt(longitude){
  for(const [name,peak,ra,dec,before,after,weight] of streams){
    const days=MathUtils.euclideanModulo(longitude-peak+180,360)-180;
    const taper=1-MathUtils.smoothstep(Math.abs(days),.4,days<0?before:after);
    if(taper>0)return {name,ra,dec,strength:weight*taper*(.25+.75*Math.exp(-.19*days*days))};
  }
  return null;
}
