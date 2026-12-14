import { PASS, passTime, locationName } from './orbit.js';
import { parts, clamp } from './director.js';
import { icon } from './ui.js';

export const interval=dawn=>dawn?[PASS.dawnStart,PASS.dawnEnd]:[PASS.start,PASS.end];

function syncButton(button,label,symbol){
  button.title=label;button.setAttribute('aria-label',label);
  button.innerHTML=icon(symbol);
}

export function stationControls(ui){
  const {dialog,viewport,timeline}=ui;
  let fine=false,shownSecond=null,hovering=false;
  function range(dawn){
    fine=dawn;
    const [start,end]=interval(fine);
    timeline.min='0';timeline.max=String(end-start);
    dialog.toggleAttribute('data-dawn',fine);
    timeline.setAttribute('aria-label',fine?'调整日出前后一分钟':'拖动查看一圈轨道');
    shownSecond=null;
  }
  function playback(time,playing,speed){
    const end=time>=interval(fine)[1];
    const label=end?(fine?'重新播放日出':'重新播放这一圈'):playing?'暂停':'播放';
    syncButton(ui.play,label,end?'reset':playing?'pause':'play');
    ui.speed.textContent=fine?'整圈':speed+'×';
    ui.speed.title=fine?'展开整圈轨道':'切换速度，当前 '+speed+' 倍';
    ui.speed.setAttribute('aria-label',ui.speed.title);
  }
  function clock(frame){
    const time=frame.time;
    timeline.value=String(time-interval(fine)[0]);
    const sec=Math.floor(time/1000);
    if(shownSecond===sec)return;
    shownSecond=sec;
    const local=passTime(time),region=locationName(frame);
    ui.clock.textContent=local;
    ui.clock.dateTime='2026-12-14T'+local+'+08:00';
    ui.location.textContent=region;
    ui.height.textContent=Math.round(frame.height)+' km';
    timeline.setAttribute('aria-valuetext',local+' 北京时间，'+region);
  }
  function view(port,id){
    const label=port?'看舱外':'进舷窗';
    ui.title.textContent=port?'天和舷窗':id?parts[id].title:'天宫空间站';
    ui.caption.textContent=id?'2026.12.14 · 构型与动作示意':'2026.12.14 · 预报轨道演示';
    ui.reset.setAttribute('aria-label',id?'返回整座天宫':'回到白昼全景');
    ui.reset.title=ui.reset.getAttribute('aria-label');
    syncButton(ui.view,label,port?'station':'window');
    const caption=document.createElement('span');caption.textContent=label;ui.view.append(caption);
    viewport.setAttribute('aria-label',fine?'左右拖动日出，或用时间轴查看日出前后一分钟。':
      port?'天和舷窗视图。拖动视线或缩放地球。':'天宫三维视图。拖动旋转，滚轮或双指缩放，点舷窗进入，点实验舱查看设备。');
  }
  function subject(frame,id,pose,route){
    let text='';
    if(id){
      const wing=id.startsWith('wing-');
      if(id==='wentian')text=pose.arm?'小臂能抓取设备 · 再点收起':'再点问天，抬起小机械臂';
      else if(id==='mengtian')text=pose.cargo?'实验设备出舱 · 再点收回':'再点梦天，送出实验设备';
      else if(wing&&frame.visible<.01)text='飞入地影，暂时照不到太阳';
      else if(wing&&Number(id.slice(5))<2)text='拖动时间轴，看太阳翼转向阳光';
      else text=parts[id].caption;
    }else if(route==='ocean'&&!pose.port){
      text='点两侧的实验舱，看看舱外设备';
    }else if(fine){
      const phase=frame.time<PASS.firstLight?'日出前':frame.time<PASS.fullLight?'太阳正露出来':'太阳升起来了';
      text=phase+' · 左右拖动日出';
    }else if(route==='city'&&Math.abs(frame.time-PASS.city)<90000&&frame.visible>.99&&frame.sun.y<-.05){
      text=pose.port?'长三角入夜了，看看舱外':'地面已入夜，天宫仍有阳光';
    }
    if(ui.subject.textContent!==text)ui.subject.textContent=text;
    ui.subject.hidden=!text;
  }
  function hover(id,x,y){
    if(!id&&!hovering)return;
    hovering=!!id;
    ui.hover.hidden=!id;
    viewport.style.cursor=id?'pointer':'';
    if(!id)return;
    ui.hover.textContent=id==='window'?'进入天和舷窗':parts[id].title;
    ui.hover.style.left=clamp(x+15,5,innerWidth-ui.hover.offsetWidth-8)+'px';
    ui.hover.style.top=clamp(y-46,6,innerHeight-54)+'px';
  }
  return {range,playback,clock,view,subject,hover};
}
